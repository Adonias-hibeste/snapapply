-- Signing a shared deal (M5 step 9). Both parties sign the same version: the client on the deal
-- link after confirming a 6-digit code sent to their email, the freelancer from the app while
-- signed in. The first signature freezes the version: the exact HTML of its documents is stored
-- with its SHA-256, and add-ons can no longer change. Signing is recorded with time, IP and
-- browser, here and in audit_events. A change after signing is a new version, signed again.
-- The PDF of the frozen HTML comes in step 11.

create type public.signer_party as enum ('client', 'freelancer');

alter table public.deal_sends
  add column signed_html text check (octet_length(signed_html) <= 1000000),
  add column signed_hash bytea check (length(signed_hash) = 32),
  add column frozen_at timestamptz,
  add column completed_at timestamptz,
  add constraint deal_sends_frozen_check
    check ((frozen_at is null) = (signed_html is null) and (signed_html is null) = (signed_hash is null));

create table public.deal_signatures (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  deal_send_id uuid not null,
  party public.signer_party not null,
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  method text not null check (method in ('typed', 'drawn')),
  -- A drawn signature as an SVG path of straight segments on a 600 by 200 box.
  drawing text check (char_length(drawing) <= 20000 and drawing ~ '^M[ML0-9 ]+$'),
  consent text not null check (char_length(consent) between 1 and 600),
  user_id uuid references auth.users (id) on delete set null,
  ip inet,
  user_agent text check (char_length(user_agent) <= 400),
  code_verified_at timestamptz,
  signed_at timestamptz not null default now(),
  unique (deal_send_id, party),
  foreign key (workspace_id, deal_send_id) references public.deal_sends (workspace_id, id) on delete cascade,
  check ((method = 'drawn') = (drawing is not null)),
  check ((party = 'client') = (code_verified_at is not null))
);

-- Codes are kept as a keyed hash made by the web server; nobody reads this table but functions.
create table public.deal_sign_codes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  deal_send_id uuid not null,
  email text not null,
  code_hash bytea not null check (length(code_hash) = 32),
  attempts integer not null default 0 check (attempts >= 0),
  ip inet,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  foreign key (workspace_id, deal_send_id) references public.deal_sends (workspace_id, id) on delete cascade
);
create index deal_sign_codes_send_idx on public.deal_sign_codes (deal_send_id, created_at desc);

alter table public.deal_signatures enable row level security;
alter table public.deal_sign_codes enable row level security;
create policy "members read" on public.deal_signatures
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.deal_signatures, public.deal_sign_codes from anon, authenticated;
grant select on public.deal_signatures to authenticated;

-- The add-ons a version shows before the client picks any: the optional items marked selected.
create function app.deal_default_addons(p_data jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(i->>'id'), '{}')
  from jsonb_array_elements(p_data->'items') i
  where coalesce((i->>'optional')::boolean, false) and coalesce((i->>'selected')::boolean, true);
$$;

-- Freezes a version at its first signature: the documents' exact HTML and its SHA-256.
create function app.freeze_send(p_send_id uuid, p_html text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_html is null or p_html = '' then
    raise exception 'nothing to sign' using errcode = '22023';
  end if;
  update public.deal_sends set
    signed_html = p_html,
    signed_hash = sha256(convert_to(p_html, 'UTF8')),
    frozen_at = now()
  where id = p_send_id and frozen_at is null;
end;
$$;

-- Marks the version signed by both, once the second signature is in.
create function app.finish_signing(p_send_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  if (select count(*) from public.deal_signatures s where s.deal_send_id = p_send_id) < 2 then
    return;
  end if;
  update public.deal_sends set completed_at = now()
    where id = p_send_id and completed_at is null
    returning * into ds;
  if ds.id is not null then
    insert into public.audit_events (workspace_id, action, target_type, target_id, data)
      values (ds.workspace_id, 'deal.signed_by_both', 'deal_send', ds.id::text,
              jsonb_build_object('version', ds.n, 'sha256', encode(ds.signed_hash, 'hex')));
  end if;
end;
$$;

revoke all on function app.deal_default_addons(jsonb) from public, anon, authenticated;
revoke all on function app.freeze_send(uuid, text) from public, anon, authenticated;
revoke all on function app.finish_signing(uuid) from public, anon, authenticated;

-- Server only: a code for the client's email. Five an hour per link; each lasts ten minutes.
create function public.client_request_sign_code(
  p_token_hash bytea,
  p_send_id uuid,
  p_email text,
  p_code_hash bytea,
  p_ip inet
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  ds := app.deal_send_for(p_token_hash);
  if ds.id is null or ds.id <> p_send_id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if not ds.documents ? 'contract' then
    raise exception 'nothing to sign' using errcode = '22023';
  end if;
  if exists (select 1 from public.deal_signatures s where s.deal_send_id = ds.id and s.party = 'client') then
    raise exception 'already signed' using errcode = '55000';
  end if;
  if (select count(*) from public.deal_sign_codes c
      join public.deal_sends s on s.id = c.deal_send_id
      where s.share_link_id = ds.share_link_id and c.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too many codes' using errcode = '54000';
  end if;
  insert into public.deal_sign_codes (workspace_id, deal_send_id, email, code_hash, ip, expires_at)
    values (ds.workspace_id, ds.id, lower(btrim(p_email)), p_code_hash, p_ip, now() + interval '10 minutes');
  insert into public.audit_events (workspace_id, action, target_type, target_id, ip, data)
    values (ds.workspace_id, 'deal.sign_code_sent', 'deal_send', ds.id::text, p_ip,
            jsonb_build_object('version', ds.n, 'email', lower(btrim(p_email))));
end;
$$;

-- Server only: the client signs with the code from their email. Returns 'ok', 'wrong_code' or
-- 'no_code' (none sent, expired, used, or five wrong tries); a wrong try is counted, so it is
-- returned rather than raised. The first signature freezes the version with p_html, which the
-- server renders from the version and the add-ons given here.
create function public.client_sign_deal(
  p_token_hash bytea,
  p_send_id uuid,
  p_email text,
  p_code_hash bytea,
  p_name text,
  p_method text,
  p_drawing text,
  p_consent text,
  p_addons text[],
  p_html text,
  p_ip inet,
  p_user_agent text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
  code public.deal_sign_codes;
  mail text := lower(btrim(p_email));
  picks text[];
begin
  ds := app.deal_send_for(p_token_hash);
  if ds.id is null or ds.id <> p_send_id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if not ds.documents ? 'contract' then
    raise exception 'nothing to sign' using errcode = '22023';
  end if;
  if exists (select 1 from public.deal_signatures s where s.deal_send_id = ds.id and s.party = 'client') then
    raise exception 'already signed' using errcode = '55000';
  end if;

  select * into code from public.deal_sign_codes c
    where c.deal_send_id = ds.id and c.email = mail and c.used_at is null
    order by c.created_at desc limit 1 for update;
  if code.id is null or code.expires_at < now() or code.attempts >= 5 then
    return 'no_code';
  end if;
  if code.code_hash <> p_code_hash then
    update public.deal_sign_codes set attempts = attempts + 1 where id = code.id;
    return 'wrong_code';
  end if;
  update public.deal_sign_codes set used_at = now() where id = code.id;

  -- Once frozen, the add-ons are the ones signed; before that, the client's choice now.
  if ds.frozen_at is null then
    if not (coalesce(p_addons, '{}') <@ app.deal_addon_ids(ds.data)) then
      raise exception 'unknown add-on' using errcode = '22023';
    end if;
    picks := coalesce(p_addons, '{}');
    update public.deal_sends set client_addons = picks where id = ds.id;
    perform app.freeze_send(ds.id, p_html);
  else
    picks := coalesce(ds.client_addons, app.deal_default_addons(ds.data));
  end if;

  insert into public.deal_signatures
    (workspace_id, deal_send_id, party, name, email, method, drawing, consent, ip, user_agent, code_verified_at)
  values (ds.workspace_id, ds.id, 'client', btrim(p_name), mail, p_method, p_drawing, p_consent,
          p_ip, left(p_user_agent, 400), now());
  -- Signing also accepts, with the same name and add-ons.
  update public.deal_sends set
    accepted_at = coalesce(accepted_at, now()),
    accepted_name = coalesce(accepted_name, btrim(p_name)),
    accepted_addons = coalesce(accepted_addons, picks)
  where id = ds.id;
  insert into public.audit_events (workspace_id, action, target_type, target_id, ip, user_agent, data)
    values (ds.workspace_id, 'deal.signed', 'deal_send', ds.id::text, p_ip, left(p_user_agent, 400),
            jsonb_build_object('version', ds.n, 'party', 'client', 'email', mail, 'method', p_method));
  perform app.finish_signing(ds.id);
  return 'ok';
end;
$$;

-- The freelancer signs the newest version on the live link, from the app.
create function public.freelancer_sign_deal(
  p_send_id uuid,
  p_name text,
  p_method text,
  p_drawing text,
  p_consent text,
  p_html text,
  p_ip inet,
  p_user_agent text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
  newest uuid;
  mail text;
begin
  select * into ds from public.deal_sends s where s.id = p_send_id for update;
  if ds.id is null or not app.is_member(ds.workspace_id) then
    raise exception 'version not found' using errcode = 'P0002';
  end if;
  select s2.id into newest from public.deal_sends s2
    join public.share_links l on l.id = s2.share_link_id
    where s2.share_link_id = ds.share_link_id and l.revoked_at is null
    order by s2.n desc limit 1;
  if newest is distinct from ds.id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if not ds.documents ? 'contract' then
    raise exception 'nothing to sign' using errcode = '22023';
  end if;
  if exists (select 1 from public.deal_signatures s where s.deal_send_id = ds.id and s.party = 'freelancer') then
    raise exception 'already signed' using errcode = '55000';
  end if;
  select u.email into mail from auth.users u where u.id = auth.uid();

  perform app.freeze_send(ds.id, p_html);
  insert into public.deal_signatures
    (workspace_id, deal_send_id, party, name, email, method, drawing, consent, user_id, ip, user_agent)
  values (ds.workspace_id, ds.id, 'freelancer', btrim(p_name), lower(mail), p_method, p_drawing,
          p_consent, auth.uid(), p_ip, left(p_user_agent, 400));
  insert into public.audit_events (workspace_id, actor_user_id, action, target_type, target_id, ip, user_agent, data)
    values (ds.workspace_id, auth.uid(), 'deal.signed', 'deal_send', ds.id::text, p_ip, left(p_user_agent, 400),
            jsonb_build_object('version', ds.n, 'party', 'freelancer', 'email', lower(mail), 'method', p_method));
  perform app.finish_signing(ds.id);
end;
$$;

revoke all on function public.client_request_sign_code(bytea, uuid, text, bytea, inet) from public, anon, authenticated;
revoke all on function public.client_sign_deal(bytea, uuid, text, bytea, text, text, text, text, text[], text, inet, text) from public, anon, authenticated;
revoke all on function public.freelancer_sign_deal(uuid, text, text, text, text, text, inet, text) from public, anon;
grant execute on function public.client_request_sign_code(bytea, uuid, text, bytea, inet) to service_role;
grant execute on function public.client_sign_deal(bytea, uuid, text, bytea, text, text, text, text, text[], text, inet, text) to service_role;
grant execute on function public.freelancer_sign_deal(uuid, text, text, text, text, text, inet, text) to authenticated;

-- Add-ons are fixed once a version is signed by anyone.
create or replace function public.client_set_addons(p_token_hash bytea, p_send_id uuid, p_addons text[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  ds := app.deal_send_for(p_token_hash);
  if ds.id is null or ds.id <> p_send_id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if ds.accepted_at is not null or ds.frozen_at is not null then
    raise exception 'already accepted or signed' using errcode = '55000';
  end if;
  if not (coalesce(p_addons, '{}') <@ app.deal_addon_ids(ds.data)) then
    raise exception 'unknown add-on' using errcode = '22023';
  end if;
  update public.deal_sends set client_addons = coalesce(p_addons, '{}') where id = ds.id;
end;
$$;

-- A version with a contract is accepted by signing it.
create or replace function public.client_accept_deal(
  p_token_hash bytea,
  p_send_id uuid,
  p_name text,
  p_addons text[],
  p_visitor text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
begin
  ds := app.deal_send_for(p_token_hash);
  if ds.id is null or ds.id <> p_send_id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if ds.accepted_at is not null then
    raise exception 'already accepted' using errcode = '55000';
  end if;
  if ds.documents ? 'contract' then
    raise exception 'a contract is accepted by signing it' using errcode = '22023';
  end if;
  if not (coalesce(p_addons, '{}') <@ app.deal_addon_ids(ds.data)) then
    raise exception 'unknown add-on' using errcode = '22023';
  end if;
  update public.deal_sends set
    accepted_at = now(),
    accepted_name = btrim(p_name),
    accepted_addons = coalesce(p_addons, '{}'),
    client_addons = coalesce(p_addons, '{}'),
    accepted_visitor = p_visitor
  where id = ds.id;
end;
$$;

-- Server only: the signed record of the newest version on a link (frozen HTML, hash, signatures
-- with time, IP and browser, and when codes were sent), or null if it isn't frozen.
create function app.signed_record(p_send_id uuid) returns jsonb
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
create function public.deal_signed_record(p_token_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.signed_record(ds.id) from app.deal_send_for(p_token_hash) ds where ds.frozen_at is not null;
$$;

revoke all on function app.signed_record(uuid) from public, anon, authenticated;
revoke all on function public.deal_signed_record(bytea) from public, anon, authenticated;
grant execute on function public.deal_signed_record(bytea) to service_role;

-- The freelancer's copy of a signed record, from the app (links can be turned off later).
create function public.my_signed_record(p_send_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select s.workspace_id into ws from public.deal_sends s where s.id = p_send_id and s.frozen_at is not null;
  if ws is null or not app.is_member(ws) then
    return null;
  end if;
  return app.signed_record(p_send_id);
end;
$$;
revoke all on function public.my_signed_record(uuid) from public, anon;
grant execute on function public.my_signed_record(uuid) to authenticated;

-- The client's view, now with what signing needs: whether there is a contract, the signatures
-- so far (no emails or IPs on the page) and the hash once frozen.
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
  left join lateral (
    select m.user_id from public.members m
    where m.workspace_id = ds.workspace_id order by (m.role = 'owner') desc, m.created_at limit 1
  ) owner on true
  left join public.profiles pr on pr.workspace_id = ds.workspace_id and pr.user_id = owner.user_id
  where ds.id is not null;
$$;
