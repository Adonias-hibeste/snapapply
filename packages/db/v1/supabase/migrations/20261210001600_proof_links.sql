-- Proof pages (M3 step 5): a public link per application showing chosen Ready projects, and who
-- looked at it. Only the SHA-256 of a link's token is stored, so the database alone cannot open
-- a page. Users read their links and views; every write goes through the functions below.

create type public.share_scope as enum ('view', 'comment', 'sign');

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  kind text not null default 'proof' check (kind in ('proof', 'deal')),
  scope public.share_scope not null default 'view',
  token_hash bytea not null unique check (length(token_hash) = 32),
  -- In the order shown on the page.
  project_ids uuid[] not null default '{}' check (cardinality(project_ids) <= 6),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, application_id)
    references public.applications (workspace_id, id) on delete cascade
);
-- One live link of each kind per application; turning a link off and making a new one gives a
-- new address.
create unique index share_links_live_idx on public.share_links (application_id, kind)
  where revoked_at is null;

-- One row per visitor and link. A visitor is a keyed hash of IP and browser made by the web
-- server, never the address itself, and there are no cookies.
create table public.views (
  share_link_id uuid not null references public.share_links (id) on delete cascade,
  visitor text not null check (visitor ~ '^[0-9a-f]{32}$'),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  visits integer not null default 1 check (visits >= 1),
  seconds integer not null default 0 check (seconds >= 0),
  primary key (share_link_id, visitor)
);
create index views_workspace_idx on public.views (workspace_id);

alter table public.share_links enable row level security;
alter table public.views enable row level security;
create policy "members read" on public.share_links
  for select to authenticated using (app.is_member(workspace_id));
create policy "members read" on public.views
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.share_links, public.views from anon, authenticated;
grant select on public.share_links, public.views to authenticated;

-- Checks the projects for a proof page: this workspace's, Ready, no repeats, at most six.
create function app.check_proof_projects(ws uuid, ids uuid[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if cardinality(ids) > 6 then
    raise exception 'at most six projects' using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(ids) x) <> cardinality(ids) then
    raise exception 'a project is listed twice' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(ids) x
    where not exists (
      select 1 from public.portfolio_items p
      where p.id = x and p.workspace_id = ws and p.status = 'ready'
    )
  ) then
    raise exception 'only Ready projects from your library' using errcode = '22023';
  end if;
end;
$$;
revoke all on function app.check_proof_projects(uuid, uuid[]) from public, anon, authenticated;

-- Makes the application's proof link, turning off the one before. The web server picks the id
-- and derives the token from it with its own secret, so it can show the link again later.
create function public.create_proof_link(
  p_application_id uuid,
  p_link_id uuid,
  p_token_hash bytea,
  p_project_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select a.workspace_id into ws from public.applications a where a.id = p_application_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  perform app.check_proof_projects(ws, coalesce(p_project_ids, '{}'));
  update public.share_links set revoked_at = now()
    where application_id = p_application_id and kind = 'proof' and revoked_at is null;
  insert into public.share_links (id, workspace_id, application_id, kind, token_hash, project_ids, created_by)
    values (p_link_id, ws, p_application_id, 'proof', p_token_hash, coalesce(p_project_ids, '{}'), auth.uid());
  return p_link_id;
end;
$$;

-- Changes which projects a live link shows; the address stays the same.
create function public.set_proof_projects(p_link_id uuid, p_project_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
begin
  select * into link from public.share_links s where s.id = p_link_id and s.revoked_at is null;
  if link.id is null or not app.is_member(link.workspace_id) then
    raise exception 'link not found' using errcode = 'P0002';
  end if;
  perform app.check_proof_projects(link.workspace_id, coalesce(p_project_ids, '{}'));
  update public.share_links set project_ids = coalesce(p_project_ids, '{}') where id = link.id;
end;
$$;

create function public.revoke_share_link(p_link_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  select s.workspace_id into ws from public.share_links s where s.id = p_link_id;
  if ws is null or not app.is_member(ws) then
    raise exception 'link not found' using errcode = 'P0002';
  end if;
  update public.share_links set revoked_at = coalesce(revoked_at, now()) where id = p_link_id;
end;
$$;

revoke all on function public.create_proof_link(uuid, uuid, bytea, uuid[]) from public, anon;
revoke all on function public.set_proof_projects(uuid, uuid[]) from public, anon;
revoke all on function public.revoke_share_link(uuid) from public, anon;
grant execute on function public.create_proof_link(uuid, uuid, bytea, uuid[]) to authenticated;
grant execute on function public.set_proof_projects(uuid, uuid[]) to authenticated;
grant execute on function public.revoke_share_link(uuid) to authenticated;

-- Server only (secret key): what a live link shows, or null for a link that is unknown, off or
-- expired. Only Ready projects, so a project moved back to draft drops off the page.
create function public.proof_page(p_token_hash bytea) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'link_id', s.id,
    'workspace_id', s.workspace_id,
    'job_title', j.title,
    'company', j.company,
    'name', pr.display_name,
    'headline', pr.headline,
    'skills', to_jsonb(coalesce(pr.skills, '{}')),
    'accent', coalesce(b.accent, '#F5A524'),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'title', p.title, 'built', p.built, 'problem', p.problem,
          'result', p.result, 'role', p.role, 'client', p.client, 'period', p.period,
          'stack', to_jsonb(p.stack), 'links', p.links, 'image_paths', to_jsonb(p.image_paths),
          'reviews', coalesce((
            select jsonb_agg(jsonb_build_object(
                'author', r.author_name, 'title', r.author_title, 'body', r.body,
                'source', r.source_url) order by r.created_at)
            from public.reviews r where r.portfolio_item_id = p.id), '[]'))
        order by x.n)
      from unnest(s.project_ids) with ordinality as x(id, n)
      join public.portfolio_items p
        on p.id = x.id and p.workspace_id = s.workspace_id and p.status = 'ready'), '[]')
  )
  from public.share_links s
  join public.applications a on a.id = s.application_id
  join public.jobs j on j.id = a.job_id
  left join lateral (
    select m.user_id from public.members m
    where m.workspace_id = s.workspace_id order by (m.role = 'owner') desc, m.created_at limit 1
  ) owner on true
  left join public.profiles pr on pr.workspace_id = s.workspace_id and pr.user_id = owner.user_id
  left join public.brand_kits b on b.workspace_id = s.workspace_id
  where s.token_hash = p_token_hash and s.kind = 'proof' and s.revoked_at is null
    and (s.expires_at is null or s.expires_at > now());
$$;

-- Server only: records a view from the page's script (link previews in chat apps run no script,
-- so they never count). A new visit counts after 30 quiet minutes. Time on page grows by at most
-- the time since the visitor was last seen, so replayed pings cannot inflate it. The first view
-- of a sent application moves it to Viewed.
create function public.record_proof_view(
  p_token_hash bytea,
  p_visitor text,
  p_seconds integer default 0
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
  seen public.views;
  app_row public.applications;
begin
  select * into link from public.share_links s
    where s.token_hash = p_token_hash and s.kind = 'proof' and s.revoked_at is null
      and (s.expires_at is null or s.expires_at > now());
  if link.id is null then
    return;
  end if;

  select * into seen from public.views v
    where v.share_link_id = link.id and v.visitor = p_visitor for update;
  if seen.share_link_id is null then
    insert into public.views (share_link_id, visitor, workspace_id)
      values (link.id, p_visitor, link.workspace_id)
      on conflict (share_link_id, visitor) do nothing;
  else
    update public.views v set
      visits = v.visits + case when v.last_at < now() - interval '30 minutes' then 1 else 0 end,
      seconds = v.seconds + least(
        greatest(coalesce(p_seconds, 0), 0),
        greatest(extract(epoch from now() - v.last_at)::integer, 0) + 5,
        1800),
      last_at = now()
    where v.share_link_id = link.id and v.visitor = p_visitor;
  end if;

  select * into app_row from public.applications a where a.id = link.application_id for update;
  if app_row.stage = 'sent' then
    update public.applications set stage = 'viewed' where id = app_row.id;
    insert into public.stage_events (workspace_id, application_id, from_stage, to_stage, source)
      values (app_row.workspace_id, app_row.id, 'sent', 'viewed', 'client');
  end if;
end;
$$;

revoke all on function public.proof_page(bytea) from public, anon, authenticated;
revoke all on function public.record_proof_view(bytea, text, integer) from public, anon, authenticated;
grant execute on function public.proof_page(bytea) to service_role;
grant execute on function public.record_proof_view(bytea, text, integer) to service_role;
