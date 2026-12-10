-- Job capture on the web (M2 step 1): the user pastes a post, gives a link or uploads
-- screenshots; the worker reads it into the job's extraction; the user checks the fields and
-- saves it to the tracker, which creates the application.

create type public.capture_status as enum ('pending', 'reading', 'done', 'failed');

-- Null for jobs that arrived already read (the bot, imports).
alter table public.jobs
  add column capture_status public.capture_status,
  add column capture_error text check (char_length(capture_error) <= 300);

create index jobs_capture_pending_idx on public.jobs (created_at) where capture_status = 'pending';

-- What the user gave. Text up to 30k characters, http(s) links, screenshots in the private
-- "captures" bucket under the workspace's folder.
alter table public.job_inputs
  add column position smallint not null default 0 check (position between 0 and 7),
  add constraint job_inputs_text_size check (text is null or char_length(text) between 1 and 30000),
  add constraint job_inputs_url_shape check (url is null or (url ~ '^https?://' and char_length(url) <= 2000)),
  add constraint job_inputs_path_in_workspace
    check (storage_path is null or storage_path like workspace_id::text || '/%'),
  add constraint job_inputs_kind_fields check (
    (kind = 'text' and text is not null and url is null and storage_path is null)
    or (kind = 'url' and url is not null and text is null and storage_path is null)
    or (kind = 'image' and storage_path is not null and text is null and url is null)
  );

-- A new capture can only start as pending: the worker alone marks it read.
create policy "new captures start pending" on public.jobs
  as restrictive for insert to authenticated
  with check (capture_status is null or capture_status = 'pending');
-- Users may ask for a read again or fix fields after a read, but not claim one is being read.
create policy "users cannot mark a capture as reading" on public.jobs
  as restrictive for update to authenticated
  with check (capture_status is null or capture_status in ('pending', 'done', 'failed'));

-- The database announces captures waiting to be read, so the worker starts within seconds.
create function app.notify_capture_pending() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.capture_status = 'pending' then
    perform pg_notify('job_capture_pending', new.id::text);
  end if;
  return new;
end;
$$;
revoke all on function app.notify_capture_pending() from public;

-- Notifications are delivered at commit, and create_job_capture() writes the job and its inputs
-- in one transaction, so the worker always finds the inputs.
create trigger jobs_capture_pending
  after insert or update of capture_status on public.jobs
  for each row execute function app.notify_capture_pending();

-- Screenshots: private, images only, 8 MB each, one folder per workspace.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "members read capture files" on storage.objects
  for select to authenticated
  using (bucket_id = 'captures' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members add capture files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'captures' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members remove capture files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'captures' and app.is_member(((storage.foldername(name))[1])::uuid));

-- Creates a capture: the job (pending) and what the user gave, together. Runs as the caller, so
-- row-level security applies to both inserts. inputs: [{"kind","text"|"url"|"storage_path"}].
create function public.create_job_capture(
  workspace_id uuid,
  source public.job_source,
  inputs jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  job_id uuid;
  item jsonb;
  n smallint := 0;
begin
  if source = 'telegram' then
    raise exception 'captures come from the web' using errcode = '22023';
  end if;
  if jsonb_typeof(inputs) <> 'array' or jsonb_array_length(inputs) not between 1 and 8 then
    raise exception 'between 1 and 8 inputs' using errcode = '22023';
  end if;
  insert into public.jobs (workspace_id, source, capture_status, created_by)
    values (create_job_capture.workspace_id, source, 'pending', (select auth.uid()))
    returning id into job_id;
  for item in select * from jsonb_array_elements(inputs) loop
    insert into public.job_inputs (workspace_id, job_id, kind, text, url, storage_path, position)
      values (create_job_capture.workspace_id, job_id, item ->> 'kind', item ->> 'text',
              item ->> 'url', item ->> 'storage_path', n);
    n := n + 1;
  end loop;
  return job_id;
end;
$$;
revoke all on function public.create_job_capture(uuid, public.job_source, jsonb) from public, anon;
grant execute on function public.create_job_capture(uuid, public.job_source, jsonb) to authenticated;
