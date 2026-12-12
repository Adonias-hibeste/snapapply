-- M6 step 4: data export (D80). A member asks for an archive of everything in the workspace;
-- the worker builds a zip (data as JSON, uploaded files, signed PDFs) into the private "exports"
-- bucket, the bell says when it is ready, and the file is deleted after seven days.

create table public.data_exports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  requested_by uuid references auth.users (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'making', 'ready', 'failed', 'expired')),
  storage_path text check (storage_path like workspace_id::text || '/%'),
  size_bytes bigint check (size_bytes >= 0),
  error text check (char_length(error) <= 300),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  expires_at timestamptz
);
create index data_exports_ws_idx on public.data_exports (workspace_id, created_at desc);
create index data_exports_pending_idx on public.data_exports (created_at) where status = 'pending';
alter table public.data_exports enable row level security;
revoke all on public.data_exports from anon, authenticated;
grant select on public.data_exports to authenticated;
create policy "members see their exports" on public.data_exports
  for select to authenticated using (app.is_member(workspace_id));

-- Private, one folder per workspace; members may read (download) only. The worker writes and
-- deletes with the service key. 50 MB is the storage limit on the free plan.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exports', 'exports', false, 52428800, array['application/zip'])
on conflict (id) do nothing;
create policy "members read export files" on storage.objects
  for select to authenticated
  using (bucket_id = 'exports' and app.is_member(((storage.foldername(name))[1])::uuid));

-- Asks for an export. One at a time (an export already waiting is returned) and three a day.
create function public.request_data_export(p_workspace_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  waiting uuid;
  new_id uuid;
begin
  if not app.is_member(p_workspace_id) then
    raise exception 'workspace not found' using errcode = '42501';
  end if;
  -- One request at a time per workspace, even from two tabs.
  perform pg_advisory_xact_lock(hashtextextended('data_export:' || p_workspace_id::text, 0));
  select e.id into waiting from public.data_exports e
    where e.workspace_id = p_workspace_id and e.status in ('pending', 'making');
  if waiting is not null then
    return waiting;
  end if;
  if (select count(*) from public.data_exports e
      where e.workspace_id = p_workspace_id and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'three exports a day' using errcode = '54000';
  end if;
  insert into public.data_exports (workspace_id, requested_by)
    values (p_workspace_id, auth.uid()) returning id into new_id;
  insert into public.audit_events (workspace_id, actor_user_id, action, target_type, target_id)
    values (p_workspace_id, auth.uid(), 'data.export_requested', 'data_export', new_id::text);
  perform pg_notify('data_export_pending', new_id::text);
  return new_id;
end;
$$;
revoke all on function public.request_data_export(uuid) from public, anon;
grant execute on function public.request_data_export(uuid) to authenticated;
