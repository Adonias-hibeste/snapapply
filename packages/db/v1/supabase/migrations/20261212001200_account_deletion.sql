-- M6 step 5: account deletion (D81). The user types their email and proves it is them again
-- (a code from their authenticator app, or one sent to their email if they have none); the
-- server cancels any subscription, deletes their files through Storage, then this deletes their
-- workspaces (every row cascades) and their sign-in in one transaction. Only a count-only record
-- stays, with nothing that identifies them.

-- A 6-digit code for users without an authenticator app. Keyed with the server's secret.
create table public.account_deletion_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash bytea not null check (length(code_hash) = 32),
  expires_at timestamptz not null,
  tries smallint not null default 0,
  sent_in_window smallint not null default 1,
  window_started_at timestamptz not null default now()
);
alter table public.account_deletion_codes enable row level security;
revoke all on public.account_deletion_codes from anon, authenticated;

-- That a deletion happened, and how much went. No ids, names or emails.
create table public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  deleted_at timestamptz not null default now(),
  workspaces integer not null,
  files integer not null,
  had_subscription boolean not null
);
alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated;

-- Stores a new code for the signed-in user. Five an hour; each lasts ten minutes.
create function public.request_deletion_code(p_code_hash bytea) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cur public.account_deletion_codes;
begin
  if me is null then
    raise exception 'sign in again' using errcode = '42501';
  end if;
  select * into cur from public.account_deletion_codes c where c.user_id = me for update;
  if cur.user_id is not null and cur.window_started_at > now() - interval '1 hour'
     and cur.sent_in_window >= 5 then
    raise exception 'too many codes' using errcode = '54000';
  end if;
  insert into public.account_deletion_codes (user_id, code_hash, expires_at)
    values (me, p_code_hash, now() + interval '10 minutes')
  on conflict (user_id) do update set
    code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0,
    sent_in_window = case when account_deletion_codes.window_started_at > now() - interval '1 hour'
      then account_deletion_codes.sent_in_window + 1 else 1 end,
    window_started_at = case when account_deletion_codes.window_started_at > now() - interval '1 hour'
      then account_deletion_codes.window_started_at else now() end;
end;
$$;
revoke all on function public.request_deletion_code(bytea) from public, anon;
grant execute on function public.request_deletion_code(bytea) to authenticated;

-- 'ok' (and the code is used up), 'wrong' (a try is counted) or 'none' (no code, expired, or
-- five wrong tries). Returned, not raised, so a wrong try is kept.
create function public.check_deletion_code(p_code_hash bytea) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cur public.account_deletion_codes;
begin
  select * into cur from public.account_deletion_codes c where c.user_id = me for update;
  if cur.user_id is null or cur.expires_at < now() or cur.tries >= 5 then
    return 'none';
  end if;
  if cur.code_hash <> p_code_hash then
    update public.account_deletion_codes set tries = tries + 1 where user_id = me;
    return 'wrong';
  end if;
  update public.account_deletion_codes set expires_at = now() - interval '1 second' where user_id = me;
  return 'ok';
end;
$$;
revoke all on function public.check_deletion_code(bytea) from public, anon;
grant execute on function public.check_deletion_code(bytea) to authenticated;

-- Server only: what deleting this user removes. Workspaces where they are the only member go
-- with them; a workspace shared with others blocks deletion (teams come later).
create function public.account_deletion_plan(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select m.workspace_id,
      (select count(*) from public.members o where o.workspace_id = m.workspace_id) as members
    from public.members m where m.user_id = p_user_id
  )
  select jsonb_build_object(
    'workspaces', coalesce((select jsonb_agg(workspace_id) from mine where members = 1), '[]'),
    'shared', coalesce((select jsonb_agg(workspace_id) from mine where members > 1), '[]'),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name))
      from storage.objects o
      join mine on mine.members = 1 and o.name like mine.workspace_id::text || '/%'
      where o.bucket_id in ('captures', 'knowledge', 'portfolio', 'exports')), '[]'),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.paddle_subscription_id, 'status', s.status))
      from public.subscriptions s join mine on mine.workspace_id = s.workspace_id
      where s.paddle_subscription_id is not null and s.status <> 'canceled'), '[]'));
$$;
revoke all on function public.account_deletion_plan(uuid) from public, anon, authenticated;
grant execute on function public.account_deletion_plan(uuid) to service_role;

-- Server only, after the files are gone and billing is cancelled: deletes the user's own
-- workspaces (every table cascades from workspaces) and their sign-in (members, sessions and
-- identities cascade from auth.users), and records the count. Returns workspaces deleted.
create function public.finish_account_deletion(p_user_id uuid, p_files integer, p_had_subscription boolean)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  gone integer;
begin
  if exists (select 1 from public.members m where m.user_id = p_user_id
             and (select count(*) from public.members o where o.workspace_id = m.workspace_id) > 1) then
    raise exception 'a workspace is shared with others' using errcode = '55000';
  end if;
  with del as (
    delete from public.workspaces w
    where w.id in (select m.workspace_id from public.members m where m.user_id = p_user_id)
    returning 1)
  select count(*) into gone from del;
  delete from auth.users where id = p_user_id;
  insert into public.account_deletions (workspaces, files, had_subscription)
    values (gone, greatest(p_files, 0), p_had_subscription);
  return gone;
end;
$$;
revoke all on function public.finish_account_deletion(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.finish_account_deletion(uuid, integer, boolean) to service_role;
