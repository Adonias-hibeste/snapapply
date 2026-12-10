-- Proposal documents (M3 step 3). The proposal is ProseMirror JSON with stable block IDs, edited
-- in the browser and autosaved. Every save keeps the history: autosaves by the same person within
-- ten minutes share one history entry, so history stays readable. Restoring adds a new entry and
-- never rewrites old ones. Users read both tables but write only through the functions below.
create type public.document_kind as enum ('proposal');
create type public.document_version_source as enum ('draft', 'autosave', 'restore');

-- A ProseMirror document: an object of type "doc", at most about 200 KB.
create function app.is_doc(content jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(content) = 'object'
     and content ->> 'type' = 'doc'
     and jsonb_typeof(content -> 'content') = 'array'
     and pg_column_size(content) <= 200000;
$$;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  kind public.document_kind not null default 'proposal',
  subject text check (char_length(subject) <= 300),
  content jsonb not null check (app.is_doc(content)),
  -- Goes up on every save; a save must name the version it started from.
  version integer not null default 1 check (version >= 1),
  -- The AI draft this document was last started from.
  draft_version integer,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, kind),
  unique (workspace_id, id),
  foreign key (workspace_id, application_id)
    references public.applications (workspace_id, id) on delete cascade
);
create trigger documents_touch before update on public.documents
  for each row execute function app.touch_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  document_id uuid not null,
  -- The document version this entry holds; an autosave entry moves up as editing goes on.
  version integer not null check (version >= 1),
  source public.document_version_source not null,
  subject text check (char_length(subject) <= 300),
  content jsonb not null check (app.is_doc(content)),
  draft_version integer,
  restored_from integer,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  saved_at timestamptz not null default now(),
  unique (document_id, version),
  foreign key (workspace_id, document_id)
    references public.documents (workspace_id, id) on delete cascade
);
create index document_versions_document_idx on public.document_versions (document_id, created_at desc);

alter table public.documents enable row level security;
create policy "members read" on public.documents
  for select to authenticated using (app.is_member(workspace_id));
alter table public.document_versions enable row level security;
create policy "members read" on public.document_versions
  for select to authenticated using (app.is_member(workspace_id));
-- New tables get every privilege by default; take them back so writes fail outright.
revoke all on public.documents, public.document_versions from anon, authenticated;
grant select on public.documents, public.document_versions to authenticated;

-- Starts the proposal from an AI draft, or replaces its text with one. The text before it is
-- already in the history, because every save keeps the latest entry equal to the document.
create function public.start_proposal(
  p_application_id uuid,
  p_draft_version integer,
  p_subject text,
  p_content jsonb
) returns public.documents
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  doc public.documents;
begin
  select a.workspace_id into ws from public.applications a where a.id = p_application_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'application not found' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.drafts d
    where d.application_id = p_application_id and d.version = p_draft_version
  ) then
    raise exception 'draft version not found' using errcode = '22023';
  end if;

  insert into public.documents as d
    (workspace_id, application_id, subject, content, draft_version, updated_by)
  values (ws, p_application_id, nullif(btrim(p_subject), ''), p_content, p_draft_version, auth.uid())
  on conflict (application_id, kind) do update
    set subject = excluded.subject, content = excluded.content,
        draft_version = excluded.draft_version, updated_by = excluded.updated_by,
        version = d.version + 1
  returning * into doc;

  insert into public.document_versions
    (workspace_id, document_id, version, source, subject, content, draft_version, created_by)
  values (ws, doc.id, doc.version, 'draft', doc.subject, doc.content, p_draft_version, auth.uid());
  return doc;
end;
$$;

-- An empty subject is stored as none.
-- Saves the editor's text. Refuses when someone saved since base_version (another tab), so
-- nothing is overwritten unseen. Returns the new version.
create function public.save_document(
  p_document_id uuid,
  p_base_version integer,
  p_subject text,
  p_content jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  doc public.documents;
  latest public.document_versions;
begin
  select * into doc from public.documents d where d.id = p_document_id for update;
  if doc.id is null or not app.is_member(doc.workspace_id) then
    raise exception 'document not found' using errcode = '42501';
  end if;
  if doc.version <> p_base_version then
    raise exception 'changed since version %', p_base_version using errcode = '40001';
  end if;

  update public.documents d
    set subject = nullif(btrim(p_subject), ''), content = p_content, version = d.version + 1,
        updated_by = auth.uid()
    where d.id = doc.id
    returning * into doc;

  select * into latest from public.document_versions v
    where v.document_id = doc.id order by v.version desc limit 1;
  if latest.source = 'autosave' and latest.created_by = auth.uid()
     and latest.created_at > now() - interval '10 minutes' then
    update public.document_versions v
      set version = doc.version, subject = doc.subject, content = doc.content, saved_at = now()
      where v.id = latest.id;
  else
    insert into public.document_versions
      (workspace_id, document_id, version, source, subject, content, created_by)
    values (doc.workspace_id, doc.id, doc.version, 'autosave', doc.subject, doc.content, auth.uid());
  end if;
  return doc.version;
end;
$$;

-- Puts an earlier entry back as a new version; the history before it stays.
create function public.restore_document_version(p_version_id uuid, p_base_version integer)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  old public.document_versions;
  doc public.documents;
begin
  select * into old from public.document_versions v where v.id = p_version_id;
  if old.id is null or not app.is_member(old.workspace_id) then
    raise exception 'version not found' using errcode = '42501';
  end if;
  select * into doc from public.documents d where d.id = old.document_id for update;
  if doc.version <> p_base_version then
    raise exception 'changed since version %', p_base_version using errcode = '40001';
  end if;
  update public.documents d
    set subject = old.subject, content = old.content, version = d.version + 1,
        updated_by = auth.uid()
    where d.id = doc.id
    returning * into doc;
  insert into public.document_versions
    (workspace_id, document_id, version, source, subject, content, restored_from, created_by)
  values (doc.workspace_id, doc.id, doc.version, 'restore', doc.subject, doc.content, old.version,
          auth.uid());
  return doc.version;
end;
$$;

revoke all on function public.start_proposal(uuid, integer, text, jsonb) from public, anon;
revoke all on function public.save_document(uuid, integer, text, jsonb) from public, anon;
revoke all on function public.restore_document_version(uuid, integer) from public, anon;
grant execute on function public.start_proposal(uuid, integer, text, jsonb) to authenticated;
grant execute on function public.save_document(uuid, integer, text, jsonb) to authenticated;
grant execute on function public.restore_document_version(uuid, integer) to authenticated;
