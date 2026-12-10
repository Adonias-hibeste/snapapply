-- Sending a proposal by email (M3 step 6, ADR 0009): only after the user clicks Send, and every
-- send is logged here. A send names the document version the user saw, so the text that goes out
-- is exactly what was previewed, and the same version cannot go out twice by a double click.

create table public.email_sends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  document_id uuid not null references public.documents (id) on delete cascade,
  document_version integer not null,
  to_email text not null check (char_length(to_email) between 3 and 320),
  subject text not null check (char_length(subject) between 1 and 300),
  provider text not null check (provider in ('resend', 'mailpit')),
  provider_id text check (char_length(provider_id) <= 200),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error text check (char_length(error) <= 300),
  sent_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (document_id, document_version),
  foreign key (workspace_id, application_id)
    references public.applications (workspace_id, id) on delete cascade
);
create index email_sends_workspace_idx on public.email_sends (workspace_id, created_at desc);

alter table public.email_sends enable row level security;
create policy "members read" on public.email_sends
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.email_sends from anon, authenticated;
grant select on public.email_sends to authenticated;

-- Claims a send before the provider is called. Refuses a version that is not the current one, a
-- version already sent or being sent, and more than 30 sends a day per workspace (free tier).
-- A failed send of a version can be tried again.
create function public.start_email_send(
  p_document_id uuid,
  p_version integer,
  p_to text,
  p_subject text,
  p_provider text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  doc public.documents;
  claimed uuid;
begin
  select * into doc from public.documents d where d.id = p_document_id for update;
  if doc.id is null or not app.is_member(doc.workspace_id) then
    raise exception 'document not found' using errcode = 'P0002';
  end if;
  if doc.version <> p_version then
    raise exception 'the proposal changed; check it again before sending' using errcode = '40001';
  end if;
  if (select count(*) from public.email_sends e
      where e.workspace_id = doc.workspace_id and e.status <> 'failed'
        and e.created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily email limit reached' using errcode = '54000';
  end if;
  delete from public.email_sends e
    where e.document_id = doc.id and e.document_version = p_version and e.status = 'failed';
  insert into public.email_sends
    (workspace_id, application_id, document_id, document_version, to_email, subject, provider, sent_by)
    values (doc.workspace_id, doc.application_id, doc.id, p_version, p_to, p_subject, p_provider, auth.uid())
    on conflict (document_id, document_version) do nothing
    returning id into claimed;
  if claimed is null then
    raise exception 'this version was already sent' using errcode = '23505';
  end if;
  return claimed;
end;
$$;

-- Records the provider's answer. A sent proposal moves a drafted application to Sent, with its
-- follow-ups, through the same stage change as the button.
create function public.finish_email_send(
  p_send_id uuid,
  p_provider_id text,
  p_error text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  send public.email_sends;
  stage public.application_stage;
begin
  select * into send from public.email_sends e where e.id = p_send_id for update;
  if send.id is null or not app.is_member(send.workspace_id) or send.status <> 'sending' then
    raise exception 'send not found' using errcode = 'P0002';
  end if;
  update public.email_sends set
    status = case when p_error is null then 'sent' else 'failed' end,
    provider_id = p_provider_id,
    error = left(p_error, 300),
    finished_at = now()
  where id = send.id;
  if p_error is null then
    select a.stage into stage from public.applications a where a.id = send.application_id;
    if stage = 'drafted' then
      perform public.set_application_stage(send.application_id, 'sent');
    end if;
  end if;
end;
$$;

revoke all on function public.start_email_send(uuid, integer, text, text, text) from public, anon;
revoke all on function public.finish_email_send(uuid, text, text) from public, anon;
grant execute on function public.start_email_send(uuid, integer, text, text, text) to authenticated;
grant execute on function public.finish_email_send(uuid, text, text) to authenticated;
