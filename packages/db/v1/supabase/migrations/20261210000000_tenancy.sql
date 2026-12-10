-- Tenancy: every row in the product belongs to a workspace, and access is decided by membership.
-- v1 has one member per workspace; teams (v3) add members without a schema change.

create schema if not exists app;
grant usage on schema app to authenticated;

-- Nothing is readable without signing in. Public pages (/p, /d) are served by the server with
-- the secret key after checking a share token, never through anon access.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

create type public.member_role as enum ('owner', 'admin', 'member');

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index members_user_idx on public.members (user_id);

-- security definer so policies can read members without recursing into members' own policy.
create function app.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create function app.has_role(ws uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  );
$$;

revoke all on function app.is_member(uuid) from public;
revoke all on function app.has_role(uuid, public.member_role[]) from public;
grant execute on function app.is_member(uuid) to authenticated;
grant execute on function app.has_role(uuid, public.member_role[]) to authenticated;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger workspaces_touch before update on public.workspaces
  for each row execute function app.touch_updated_at();

alter table public.workspaces enable row level security;
alter table public.members enable row level security;

create policy "members read their workspaces" on public.workspaces
  for select to authenticated using (app.is_member(id));
create policy "owners rename their workspace" on public.workspaces
  for update to authenticated
  using (app.has_role(id, array['owner', 'admin']::public.member_role[]))
  with check (app.has_role(id, array['owner', 'admin']::public.member_role[]));

create policy "members see who is in their workspace" on public.members
  for select to authenticated using (app.is_member(workspace_id));

revoke all on public.workspaces, public.members from anon;
