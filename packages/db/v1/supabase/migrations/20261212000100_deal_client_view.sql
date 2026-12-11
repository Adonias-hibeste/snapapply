-- The client's view of a deal pack (M5 step 7). Sharing saves a copy of the deal and its
-- documents as a numbered version ("send"); the client's link always shows the newest one, so
-- edits in progress never reach the client and what they accepted stays on record. The client
-- may pick add-ons, comment and accept. The client never signs in: every client action goes
-- through the web server, which checks the link's token and calls the functions below with the
-- secret key. Members read everything; nobody writes these tables directly.

create table public.deal_sends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  deal_pack_id uuid not null,
  share_link_id uuid not null references public.share_links (id) on delete cascade,
  n integer not null check (n >= 1),
  theme public.deal_theme not null,
  data jsonb not null check (app.is_deal_data(data)),
  -- {"budget": doc, "timeline": doc, "contract": doc}, the ones that exist.
  documents jsonb not null check (jsonb_typeof(documents) = 'object'),
  -- The add-ons the client has ticked; null until they change one.
  client_addons text[] check (cardinality(client_addons) <= 100),
  accepted_at timestamptz,
  accepted_name text check (char_length(accepted_name) between 1 and 120),
  accepted_addons text[],
  accepted_visitor text check (accepted_visitor ~ '^[0-9a-f]{32}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (deal_pack_id, n),
  unique (workspace_id, id),
  foreign key (workspace_id, deal_pack_id) references public.deal_packs (workspace_id, id) on delete cascade,
  check ((accepted_at is null) = (accepted_name is null))
);
create index deal_sends_link_idx on public.deal_sends (share_link_id, n desc);

create table public.deal_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  deal_send_id uuid not null,
  doc_kind public.document_kind check (doc_kind in ('budget', 'timeline', 'contract')),
  author_name text not null check (char_length(author_name) between 1 and 120),
  body text not null check (char_length(body) between 1 and 2000),
  visitor text check (visitor ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (workspace_id, deal_send_id) references public.deal_sends (workspace_id, id) on delete cascade
);
create index deal_comments_send_idx on public.deal_comments (deal_send_id, created_at);

alter table public.deal_sends enable row level security;
alter table public.deal_comments enable row level security;
create policy "members read" on public.deal_sends
  for select to authenticated using (app.is_member(workspace_id));
create policy "members read" on public.deal_comments
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.deal_sends, public.deal_comments from anon, authenticated;
grant select on public.deal_sends, public.deal_comments to authenticated;

-- Saves the deal and its documents as the client's newest version, making the deal link first
-- if there is none. The web server checks the deal (totals, dates, no missing values) before
-- calling this, and picks the link id so it can derive the token with its own secret. Returns
-- the live link's id and the version number.
create function public.publish_deal(
  p_application_id uuid,
  p_link_id uuid,
  p_token_hash bytea,
  p_theme public.deal_theme,
  p_data jsonb,
  p_documents jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pack public.deal_packs;
  link_id uuid;
  next_n integer;
begin
  select * into pack from public.deal_packs d where d.application_id = p_application_id for update;
  if pack.id is null or not app.is_member(pack.workspace_id) then
    raise exception 'deal pack not found' using errcode = '42501';
  end if;
  if jsonb_typeof(p_documents) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_documents) k
                where k not in ('budget', 'timeline', 'contract')) then
    raise exception 'documents must be budget, timeline or contract' using errcode = '22023';
  end if;

  select s.id into link_id from public.share_links s
    where s.application_id = p_application_id and s.kind = 'deal' and s.revoked_at is null;
  if link_id is null then
    insert into public.share_links (id, workspace_id, application_id, kind, scope, token_hash, created_by)
      values (p_link_id, pack.workspace_id, p_application_id, 'deal', 'comment', p_token_hash, auth.uid());
    link_id := p_link_id;
  end if;

  select coalesce(max(n), 0) + 1 into next_n from public.deal_sends where deal_pack_id = pack.id;
  insert into public.deal_sends
    (workspace_id, application_id, deal_pack_id, share_link_id, n, theme, data, documents, created_by)
  values (pack.workspace_id, p_application_id, pack.id, link_id, next_n, p_theme, p_data,
          p_documents, auth.uid());
  return jsonb_build_object('link_id', link_id, 'n', next_n);
end;
$$;
revoke all on function public.publish_deal(uuid, uuid, bytea, public.deal_theme, jsonb, jsonb) from public, anon;
grant execute on function public.publish_deal(uuid, uuid, bytea, public.deal_theme, jsonb, jsonb) to authenticated;

-- The live deal link and its newest version for a token, or null.
create function app.deal_send_for(p_token_hash bytea) returns public.deal_sends
language sql stable security definer set search_path = '' as $$
  select ds.* from public.share_links s
  join public.deal_sends ds on ds.share_link_id = s.id
  where s.token_hash = p_token_hash and s.kind = 'deal' and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now())
  order by ds.n desc limit 1;
$$;
revoke all on function app.deal_send_for(bytea) from public, anon, authenticated;

-- Server only: what the client's page shows.
create function public.deal_view(p_token_hash bytea) returns jsonb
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
    'job_title', j.title,
    'company', j.company,
    'name', pr.display_name,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'doc_kind', c.doc_kind, 'author_name', c.author_name, 'body', c.body,
          'created_at', c.created_at) order by c.created_at)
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

-- The optional item ids in a version's data, so client choices name only real add-ons.
create function app.deal_addon_ids(p_data jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(i->>'id'), '{}')
  from jsonb_array_elements(p_data->'items') i
  where coalesce((i->>'optional')::boolean, false);
$$;

-- Server only: the client ticks or unticks add-ons on the newest version, until they accept.
create function public.client_set_addons(p_token_hash bytea, p_send_id uuid, p_addons text[])
returns void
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
  if not (coalesce(p_addons, '{}') <@ app.deal_addon_ids(ds.data)) then
    raise exception 'unknown add-on' using errcode = '22023';
  end if;
  update public.deal_sends set client_addons = coalesce(p_addons, '{}') where id = ds.id;
end;
$$;

-- Server only: a client comment on the newest version. At most 30 an hour per link.
create function public.client_add_comment(
  p_token_hash bytea,
  p_send_id uuid,
  p_doc_kind public.document_kind,
  p_author_name text,
  p_body text,
  p_visitor text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ds public.deal_sends;
  new_id uuid;
begin
  ds := app.deal_send_for(p_token_hash);
  if ds.id is null or ds.id <> p_send_id then
    raise exception 'this version is no longer current' using errcode = '40001';
  end if;
  if (select count(*) from public.deal_comments c
      join public.deal_sends s on s.id = c.deal_send_id
      where s.share_link_id = ds.share_link_id and c.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many comments' using errcode = '54000';
  end if;
  insert into public.deal_comments (workspace_id, deal_send_id, doc_kind, author_name, body, visitor)
    values (ds.workspace_id, ds.id, p_doc_kind, btrim(p_author_name), btrim(p_body), p_visitor)
    returning id into new_id;
  return new_id;
end;
$$;

-- Server only: the client accepts the newest version with their name and the add-ons they chose.
create function public.client_accept_deal(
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

-- Server only: a view of the deal link, like proof pages (same views table and rules).
create function public.record_deal_view(p_token_hash bytea, p_visitor text, p_seconds integer default 0)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
  app_row public.applications;
begin
  select * into link from public.share_links s
    where s.token_hash = p_token_hash and s.kind = 'deal' and s.revoked_at is null
      and (s.expires_at is null or s.expires_at > now());
  if link.id is null then
    return;
  end if;
  insert into public.views (share_link_id, visitor, workspace_id)
    values (link.id, p_visitor, link.workspace_id)
  on conflict (share_link_id, visitor) do update set
    visits = public.views.visits
      + case when public.views.last_at < now() - interval '30 minutes' then 1 else 0 end,
    seconds = public.views.seconds + least(
      greatest(coalesce(p_seconds, 0), 0),
      greatest(extract(epoch from now() - public.views.last_at)::integer, 0) + 5,
      1800),
    last_at = now();

  select * into app_row from public.applications a where a.id = link.application_id for update;
  if app_row.stage = 'sent' then
    update public.applications set stage = 'viewed' where id = app_row.id;
    insert into public.stage_events (workspace_id, application_id, from_stage, to_stage, source)
      values (app_row.workspace_id, app_row.id, 'sent', 'viewed', 'client');
  end if;
end;
$$;

revoke all on function public.deal_view(bytea) from public, anon, authenticated;
revoke all on function app.deal_addon_ids(jsonb) from public, anon, authenticated;
revoke all on function public.client_set_addons(bytea, uuid, text[]) from public, anon, authenticated;
revoke all on function public.client_add_comment(bytea, uuid, public.document_kind, text, text, text) from public, anon, authenticated;
revoke all on function public.client_accept_deal(bytea, uuid, text, text[], text) from public, anon, authenticated;
revoke all on function public.record_deal_view(bytea, text, integer) from public, anon, authenticated;
grant execute on function public.deal_view(bytea) to service_role;
grant execute on function public.client_set_addons(bytea, uuid, text[]) to service_role;
grant execute on function public.client_add_comment(bytea, uuid, public.document_kind, text, text, text) to service_role;
grant execute on function public.client_accept_deal(bytea, uuid, text, text[], text) to service_role;
grant execute on function public.record_deal_view(bytea, text, integer) to service_role;
