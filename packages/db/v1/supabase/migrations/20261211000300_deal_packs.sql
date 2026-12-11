-- Deal packs (M5 step 2). One per application. The structured data (client, items, add-ons,
-- discount, tax, deposit, schedule, milestones) is one JSON object checked by Zod in
-- packages/core/src/deal/deal.ts before every save, and by the consistency checker before
-- sending (D65). Documents (budget, timeline; the contract in step 4) are rows in `documents`
-- whose text holds variables that are filled from this data when shown, so a changed price or
-- date changes every document at once. Users read these tables and write only through the
-- functions below, like documents.
alter type public.document_kind add value 'budget';
alter type public.document_kind add value 'timeline';
-- A document started from a built-in template rather than an AI draft.
alter type public.document_version_source add value 'template';

create type public.deal_theme as enum ('plain', 'studio', 'ledger', 'coast', 'slate', 'warm');
create type public.deal_version_source as enum ('start', 'autosave', 'restore');

-- An object of at most about 100 KB; the shape is checked in core.
create function app.is_deal_data(data jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(data) = 'object' and pg_column_size(data) <= 100000;
$$;

create table public.deal_packs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null unique,
  -- Reserved for v2 clients (ARCHITECTURE "v2"); no table yet.
  client_id uuid,
  theme public.deal_theme not null default 'plain',
  data jsonb not null check (app.is_deal_data(data)),
  -- Goes up on every save; a save must name the version it started from.
  version integer not null default 1 check (version >= 1),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, application_id)
    references public.applications (workspace_id, id) on delete cascade
);
create trigger deal_packs_touch before update on public.deal_packs
  for each row execute function app.touch_updated_at();

create table public.deal_pack_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  deal_pack_id uuid not null,
  version integer not null,
  source public.deal_version_source not null,
  theme public.deal_theme not null,
  data jsonb not null check (app.is_deal_data(data)),
  restored_from integer,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  saved_at timestamptz not null default now(),
  foreign key (workspace_id, deal_pack_id)
    references public.deal_packs (workspace_id, id) on delete cascade
);
create index deal_pack_versions_pack_idx on public.deal_pack_versions (deal_pack_id, created_at desc);

alter table public.deal_packs enable row level security;
create policy "members read" on public.deal_packs
  for select to authenticated using (app.is_member(workspace_id));
alter table public.deal_pack_versions enable row level security;
create policy "members read" on public.deal_pack_versions
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.deal_packs, public.deal_pack_versions from anon, authenticated;
grant select on public.deal_packs, public.deal_pack_versions to authenticated;

-- Starts the deal pack with its first data and documents. Calling it again returns the pack
-- that is there and changes nothing, so a double click is harmless.
create function public.start_deal_pack(
  p_application_id uuid,
  p_data jsonb,
  p_budget jsonb,
  p_timeline jsonb
) returns public.deal_packs
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  pack public.deal_packs;
  doc_id uuid;
  doc_kind text;
  content jsonb;
begin
  select a.workspace_id into ws from public.applications a where a.id = p_application_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'application not found' using errcode = '42501';
  end if;
  select * into pack from public.deal_packs d where d.application_id = p_application_id;
  if pack.id is not null then
    return pack;
  end if;
  insert into public.deal_packs (workspace_id, application_id, data, updated_by)
    values (ws, p_application_id, p_data, auth.uid())
    returning * into pack;
  insert into public.deal_pack_versions
    (workspace_id, deal_pack_id, version, source, theme, data, created_by)
  values (ws, pack.id, 1, 'start', pack.theme, pack.data, auth.uid());

  foreach doc_kind in array array['budget', 'timeline'] loop
    content := case doc_kind when 'budget' then p_budget else p_timeline end;
    insert into public.documents (workspace_id, application_id, kind, content, updated_by)
      values (ws, p_application_id, doc_kind::public.document_kind, content, auth.uid())
      on conflict (application_id, kind) do nothing
      returning id into doc_id;
    if doc_id is not null then
      insert into public.document_versions
        (workspace_id, document_id, version, source, content, created_by)
      values (ws, doc_id, 1, 'template', content, auth.uid());
    end if;
  end loop;
  return pack;
end;
$$;

-- Saves the data and theme. Refuses when someone saved since base_version. Autosaves by the
-- same person within ten minutes share one history entry, as documents do.
create function public.save_deal_pack(
  p_deal_pack_id uuid,
  p_base_version integer,
  p_theme public.deal_theme,
  p_data jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  pack public.deal_packs;
  latest public.deal_pack_versions;
begin
  select * into pack from public.deal_packs d where d.id = p_deal_pack_id for update;
  if pack.id is null or not app.is_member(pack.workspace_id) then
    raise exception 'deal pack not found' using errcode = '42501';
  end if;
  if pack.version <> p_base_version then
    raise exception 'changed since version %', p_base_version using errcode = '40001';
  end if;
  update public.deal_packs d
    set data = p_data, theme = p_theme, version = d.version + 1, updated_by = auth.uid()
    where d.id = pack.id
    returning * into pack;
  select * into latest from public.deal_pack_versions v
    where v.deal_pack_id = pack.id order by v.version desc limit 1;
  if latest.source = 'autosave' and latest.created_by = auth.uid()
     and latest.created_at > now() - interval '10 minutes' then
    update public.deal_pack_versions v
      set version = pack.version, theme = pack.theme, data = pack.data, saved_at = now()
      where v.id = latest.id;
  else
    insert into public.deal_pack_versions
      (workspace_id, deal_pack_id, version, source, theme, data, created_by)
    values (pack.workspace_id, pack.id, pack.version, 'autosave', pack.theme, pack.data, auth.uid());
  end if;
  return pack.version;
end;
$$;

-- Puts earlier data back as a new version; the history before it stays.
create function public.restore_deal_pack_version(p_version_id uuid, p_base_version integer)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  old public.deal_pack_versions;
  pack public.deal_packs;
begin
  select * into old from public.deal_pack_versions v where v.id = p_version_id;
  if old.id is null or not app.is_member(old.workspace_id) then
    raise exception 'version not found' using errcode = '42501';
  end if;
  select * into pack from public.deal_packs d where d.id = old.deal_pack_id for update;
  if pack.version <> p_base_version then
    raise exception 'changed since version %', p_base_version using errcode = '40001';
  end if;
  update public.deal_packs d
    set data = old.data, theme = old.theme, version = d.version + 1, updated_by = auth.uid()
    where d.id = pack.id
    returning * into pack;
  insert into public.deal_pack_versions
    (workspace_id, deal_pack_id, version, source, theme, data, restored_from, created_by)
  values (pack.workspace_id, pack.id, pack.version, 'restore', pack.theme, pack.data, old.version,
          auth.uid());
  return pack.version;
end;
$$;

revoke all on function public.start_deal_pack(uuid, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.save_deal_pack(uuid, integer, public.deal_theme, jsonb) from public, anon;
revoke all on function public.restore_deal_pack_version(uuid, integer) from public, anon;
grant execute on function public.start_deal_pack(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.save_deal_pack(uuid, integer, public.deal_theme, jsonb) to authenticated;
grant execute on function public.restore_deal_pack_version(uuid, integer) to authenticated;
