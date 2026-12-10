-- Proof library: the facts and projects drafts may use, and the sources (CV, website, pasted text)
-- that suggest them. The truth rule lives here: drafts read only rows with status 'ready' that
-- are not private. Imports never write facts or projects directly; they write suggestions, and
-- the user accepts or dismisses each one.

create type public.proof_status as enum ('draft', 'ready');

-- Facts about the person ---------------------------------------------------------------------

create table public.profile_facts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Stable id drafts cite, like "skills.ai.rag". Unique per workspace.
  key text not null check (key ~ '^[a-z0-9][a-z0-9._-]{0,119}$'),
  section text not null check (section in
    ('identity', 'skills', 'experience', 'education', 'links', 'rates', 'other')),
  -- Sub-heading inside the section, like "AI" under skills or "Dopebase" under experience.
  grouping text not null default '' check (char_length(grouping) <= 80),
  label text not null default '' check (char_length(label) <= 80),
  value text not null check (char_length(value) between 1 and 1000),
  status public.proof_status not null default 'draft',
  -- Private facts (phone, address, ID numbers) never go into drafts.
  is_private boolean not null default false,
  position integer not null default 0,
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, key)
);
create index profile_facts_workspace_idx on public.profile_facts (workspace_id, section, position);
create trigger profile_facts_touch before update on public.profile_facts
  for each row execute function app.touch_updated_at();

-- Projects get what a draft needs to cite them ---------------------------------------------------

alter table public.portfolio_items
  add column key text check (key ~ '^[a-z0-9][a-z0-9._-]{0,119}$'),
  add column status public.proof_status not null default 'draft',
  add column built text not null default '' check (char_length(built) <= 2000),
  add column role text not null default '' check (char_length(role) <= 120),
  add column client text not null default '' check (char_length(client) <= 120),
  add column period text not null default '' check (char_length(period) <= 60),
  add column tags text[] not null default '{}',
  add column source_id uuid,
  add constraint portfolio_items_text_limits
    check (char_length(problem) <= 2000 and char_length(result) <= 2000),
  -- A project is only usable in drafts once it says what was built.
  add constraint portfolio_items_ready_needs_built
    check (status = 'draft' or char_length(built) > 0),
  add constraint portfolio_items_key_unique unique (workspace_id, key);

-- Where knowledge comes from ---------------------------------------------------------------------

create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('cv', 'website', 'text', 'telegram')),
  label text not null default '' check (char_length(label) <= 120),
  url text check (url ~ '^https?://' and char_length(url) <= 2000),
  -- CV file in the private "knowledge" bucket: {workspace_id}/{source_id}/{file name}.
  storage_path text,
  -- Pasted or extracted text, kept so "Check again" can tell what changed.
  body text check (char_length(body) <= 200000),
  content_hash text,
  status text not null default 'pending'
    check (status in ('pending', 'reading', 'done', 'failed')),
  error text check (char_length(error) <= 500),
  -- Telegram chat to tell when reading is done (sources added from the bot).
  reply_chat_id bigint,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  check (
    (kind = 'website' and url is not null)
    or (kind = 'cv' and storage_path is not null)
    or (kind in ('text', 'telegram') and body is not null)
  )
);
create index knowledge_sources_workspace_idx on public.knowledge_sources (workspace_id, created_at desc);
create index knowledge_sources_pending_idx on public.knowledge_sources (created_at)
  where status = 'pending';
create trigger knowledge_sources_touch before update on public.knowledge_sources
  for each row execute function app.touch_updated_at();

alter table public.profile_facts
  add foreign key (workspace_id, source_id)
    references public.knowledge_sources (workspace_id, id) on delete set null (source_id);
alter table public.portfolio_items
  add foreign key (workspace_id, source_id)
    references public.knowledge_sources (workspace_id, id) on delete set null (source_id);

-- What an import proposes. Accepting one writes the fact or project; nothing else does.
create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id uuid not null,
  kind text not null check (kind in ('fact', 'project')),
  -- Set when the suggestion fills in a project or fact that already exists.
  target_project_id uuid,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  -- The sentence in the source this came from, so the user can check it.
  evidence text not null default '' check (char_length(evidence) <= 1000),
  status text not null default 'open' check (status in ('open', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, source_id)
    references public.knowledge_sources (workspace_id, id) on delete cascade,
  foreign key (workspace_id, target_project_id)
    references public.portfolio_items (workspace_id, id) on delete cascade
);
create index suggestions_open_idx on public.suggestions (workspace_id, created_at desc)
  where status = 'open';

-- Row-level security -----------------------------------------------------------------------------

alter table public.profile_facts enable row level security;
create policy "members read" on public.profile_facts
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.profile_facts
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.profile_facts
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.profile_facts
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.knowledge_sources enable row level security;
create policy "members read" on public.knowledge_sources
  for select to authenticated using (app.is_member(workspace_id));
-- Users add sources as pending; only the worker moves them on.
create policy "members add" on public.knowledge_sources
  for insert to authenticated
  with check (app.is_member(workspace_id) and status = 'pending' and reply_chat_id is null);
create policy "members remove" on public.knowledge_sources
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.suggestions enable row level security;
create policy "members read" on public.suggestions
  for select to authenticated using (app.is_member(workspace_id));
create policy "members decide" on public.suggestions
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));

-- Supabase grants every table privilege to signed-in users by default. Sources and suggestions are
-- narrowed to the columns users may touch; the worker writes the rest.
revoke all on public.knowledge_sources, public.suggestions from authenticated, anon;
grant select, insert, update, delete on public.profile_facts to authenticated;
grant select, delete on public.knowledge_sources to authenticated;
grant insert (id, workspace_id, kind, label, url, storage_path, body) on public.knowledge_sources
  to authenticated;
-- "Check again" sets a finished source back to pending; nothing else about a source is editable.
grant update (status) on public.knowledge_sources to authenticated;
create policy "members re-read" on public.knowledge_sources
  for update to authenticated
  using (app.is_member(workspace_id) and status in ('done', 'failed'))
  with check (app.is_member(workspace_id) and status = 'pending');
grant select, update (status, decided_at) on public.suggestions to authenticated;
grant all on public.profile_facts, public.knowledge_sources, public.suggestions to service_role;

-- Tell the worker straight away when a source needs reading (it also scans every minute).
create function app.notify_source_pending() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'pending' then
    perform pg_notify('knowledge_source_pending', new.id::text);
  end if;
  return new;
end;
$$;
create trigger knowledge_sources_notify after insert or update of status on public.knowledge_sources
  for each row execute function app.notify_source_pending();

-- Private bucket for CVs. Files live under the workspace id, and only members reach them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('knowledge', 'knowledge', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy "members read knowledge files" on storage.objects
  for select to authenticated
  using (bucket_id = 'knowledge' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members add knowledge files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'knowledge' and app.is_member(((storage.foldername(name))[1])::uuid));
create policy "members remove knowledge files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'knowledge' and app.is_member(((storage.foldername(name))[1])::uuid));
