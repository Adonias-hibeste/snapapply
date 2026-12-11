-- M5 step 11: the signed PDF (D74). Once both have signed, the worker prints the frozen HTML
-- and the signature certificate into one PDF with headless Chromium, stores it here with its
-- SHA-256 (worked out by Postgres), then emails the signed copies. Without Chromium the copies go
-- as HTML and the PDF can be made later. PDFs are small, so they live in the database for now;
-- they move to Storage if the database nears its free limit.

alter table public.deal_sends
  add column pdf_status text check (pdf_status in ('pending', 'rendering', 'ready', 'failed')),
  add column pdf_updated_at timestamptz,
  add column copies_sent_at timestamptz;

create table public.deal_signed_pdfs (
  deal_send_id uuid primary key references public.deal_sends (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  pdf bytea not null check (octet_length(pdf) between 1 and 10485760),
  sha256 bytea generated always as (sha256(pdf)) stored,
  created_at timestamptz not null default now()
);
alter table public.deal_signed_pdfs enable row level security;
revoke all on public.deal_signed_pdfs from anon, authenticated;
-- No grants: read through the functions below; only the worker (owner role) writes.

-- Signed by both: the PDF is queued and the worker is told at once.
create or replace function app.finish_signing(p_send_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  if (select count(*) from public.deal_signatures s where s.deal_send_id = p_send_id) < 2 then
    return;
  end if;
  update public.deal_sends set completed_at = now(), pdf_status = 'pending', pdf_updated_at = now()
    where id = p_send_id and completed_at is null
    returning * into ds;
  if ds.id is not null then
    insert into public.audit_events (workspace_id, action, target_type, target_id, data)
      values (ds.workspace_id, 'deal.signed_by_both', 'deal_send', ds.id::text,
              jsonb_build_object('version', ds.n, 'sha256', encode(ds.signed_hash, 'hex')));
    perform pg_notify('deal_signed', ds.id::text);
  end if;
end;
$$;

-- Versions signed before this step: their copies went out as HTML; make their PDFs only.
update public.deal_sends set pdf_status = 'pending', pdf_updated_at = now(), copies_sent_at = completed_at
  where completed_at is not null;

-- A PDF that failed can be tried again by the workspace; the copies are not emailed twice.
create function public.retry_signed_pdf(p_send_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  select * into ds from public.deal_sends s where s.id = p_send_id;
  if ds.id is null or not app.is_member(ds.workspace_id) then
    raise exception 'version not found' using errcode = '42501';
  end if;
  if ds.pdf_status is distinct from 'failed' then
    return;
  end if;
  update public.deal_sends set pdf_status = 'pending', pdf_updated_at = now() where id = ds.id;
  perform pg_notify('deal_signed', ds.id::text);
end;
$$;
revoke all on function public.retry_signed_pdf(uuid) from public, anon;
grant execute on function public.retry_signed_pdf(uuid) to authenticated;

-- The PDF for the freelancer (members) and for the client (by link, secret key only).
create function public.my_signed_pdf(p_send_id uuid) returns bytea
language plpgsql stable security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select s.workspace_id into ws from public.deal_sends s where s.id = p_send_id;
  if ws is null or not app.is_member(ws) then
    return null;
  end if;
  return (select p.pdf from public.deal_signed_pdfs p where p.deal_send_id = p_send_id);
end;
$$;
revoke all on function public.my_signed_pdf(uuid) from public, anon;
grant execute on function public.my_signed_pdf(uuid) to authenticated;

create function public.deal_signed_pdf(p_token_hash bytea) returns bytea
language sql stable security definer set search_path = '' as $$
  select p.pdf from app.deal_send_for(p_token_hash) ds
  join public.deal_signed_pdfs p on p.deal_send_id = ds.id;
$$;
revoke all on function public.deal_signed_pdf(bytea) from public, anon, authenticated;
grant execute on function public.deal_signed_pdf(bytea) to service_role;

create or replace function app.signed_record(p_send_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'send_id', ds.id,
    'n', ds.n,
    'job_title', j.title,
    'company', j.company,
    'html', ds.signed_html,
    'sha256', encode(ds.signed_hash, 'hex'),
    'frozen_at', ds.frozen_at,
    'completed_at', ds.completed_at,
    'pdf_status', ds.pdf_status,
    'pdf_sha256', (select encode(p.sha256, 'hex') from public.deal_signed_pdfs p where p.deal_send_id = ds.id),
    'signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'party', s.party, 'name', s.name, 'email', s.email, 'method', s.method,
          'drawing', s.drawing, 'consent', s.consent, 'signed_at', s.signed_at,
          'ip', host(s.ip), 'user_agent', s.user_agent, 'code_verified_at', s.code_verified_at)
        order by s.signed_at)
      from public.deal_signatures s where s.deal_send_id = ds.id), '[]'),
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object('email', c.email, 'sent_at', c.created_at, 'used_at', c.used_at)
        order by c.created_at)
      from public.deal_sign_codes c where c.deal_send_id = ds.id), '[]')
  )
  from public.deal_sends ds
  join public.applications a on a.id = ds.application_id
  join public.jobs j on j.id = a.job_id
  where ds.id = p_send_id;
$$;
revoke all on function app.signed_record(uuid) from public, anon, authenticated;

create or replace function public.deal_view(p_token_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'link_id', ds.share_link_id,
    'send_id', ds.id,
    'n', ds.n,
    'theme', ds.theme,
    'data', ds.data,
    'documents', ds.documents,
    'client_addons', to_jsonb(ds.client_addons),
    'accepted_at', ds.accepted_at,
    'accepted_name', ds.accepted_name,
    'accepted_addons', to_jsonb(ds.accepted_addons),
    'frozen', ds.frozen_at is not null,
    'sha256', encode(ds.signed_hash, 'hex'),
    'completed_at', ds.completed_at,
    'deposit_received_at', ds.deposit_received_at,
    'pdf_ready', ds.pdf_status = 'ready',
    -- From the live deal pack, not the version: how to pay is not part of what is signed, so a
    -- corrected bank detail needs no new signature.
    'payment_instructions', coalesce(dp.data #>> '{payment,instructions}', ''),
    'signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'party', s.party, 'name', s.name, 'method', s.method, 'drawing', s.drawing,
          'signed_at', s.signed_at) order by s.signed_at)
      from public.deal_signatures s where s.deal_send_id = ds.id), '[]'),
    'job_title', j.title,
    'company', j.company,
    'name', pr.display_name,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'doc_kind', c.doc_kind, 'author_name', c.author_name, 'body', c.body,
          'created_at', c.created_at, 'resolved', c.resolved_at is not null) order by c.created_at, c.id)
      from public.deal_comments c
      join public.deal_sends cs on cs.id = c.deal_send_id
      -- Every version on this link; a link turned off takes its comments with it.
      where cs.share_link_id = ds.share_link_id), '[]')
  )
  from app.deal_send_for(p_token_hash) ds
  join public.applications a on a.id = ds.application_id
  join public.jobs j on j.id = a.job_id
  left join public.deal_packs dp on dp.application_id = ds.application_id
  left join lateral (
    select m.user_id from public.members m
    where m.workspace_id = ds.workspace_id order by (m.role = 'owner') desc, m.created_at limit 1
  ) owner on true
  left join public.profiles pr on pr.workspace_id = ds.workspace_id and pr.user_id = owner.user_id
  where ds.id is not null;
$$;
