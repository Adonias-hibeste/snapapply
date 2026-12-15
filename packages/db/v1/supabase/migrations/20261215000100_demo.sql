-- M7 step 5: the public demo (D88). One shared demo account, marked in its app metadata (which
-- only the server can set) and in its workspace's is_demo flag. The worker rebuilds the
-- workspace every hour; while it is a demo, AI uses the free stand-in and no email leaves.

alter table public.workspaces add column is_demo boolean not null default false;
-- Members can only read workspaces (no update grant), so the flag is set by the server alone.

-- True when the caller is signed in to the demo account.
create function app.is_demo_user() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'demo')::boolean, false);
$$;
revoke all on function app.is_demo_user() from public;
grant execute on function app.is_demo_user() to authenticated;

-- A visitor who turns on an authenticator app in the demo must not lock the next visitor out:
-- the demo account never needs the second step (the /demo route also removes any factor).
create or replace function app.session_meets_mfa() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or app.is_demo_user()
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

-- The demo account's email and phone never change: a change would send a confirmation email
-- to an address a visitor typed. Auth updates the row before it sends, so refusing here stops it.
create function app.keep_demo_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.email is distinct from old.email
       or coalesce(new.email_change, '') <> coalesce(old.email_change, '')
       or new.phone is distinct from old.phone
       or coalesce(new.phone_change, '') <> coalesce(old.phone_change, '')) then
    raise exception 'the demo account cannot change its email or phone' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger keep_demo_identity before update on auth.users
  for each row execute function app.keep_demo_identity();

-- Server only: drops the demo account's workspace (everything in it goes with it) and makes a
-- fresh one: a finished profile, Pro, so contracts and e-signatures can be tried. The content
-- itself is written by packages/db/src/v1/demo.ts. Returns the new workspace id.
create function public.reset_demo_workspace(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
begin
  if not exists (
    select 1 from auth.users u where u.id = p_user and u.raw_app_meta_data ->> 'demo' = 'true'
  ) then
    raise exception 'not the demo account' using errcode = '42501';
  end if;
  -- One reset at a time (the hourly job and a first visit can meet).
  perform pg_advisory_xact_lock(hashtext('applyvue-demo-reset'));
  delete from public.workspaces w
    where w.id in (select m.workspace_id from public.members m where m.user_id = p_user);
  insert into public.workspaces (name, is_demo) values ('Lindqvist Studio', true)
    returning id into ws;
  insert into public.members (workspace_id, user_id, role) values (ws, p_user, 'owner');
  insert into public.profiles
    (workspace_id, user_id, display_name, headline, skills, hourly_rate_minor,
     project_minimum_minor, currency, timezone, onboarded_at)
  values (ws, p_user, 'Maya Lindqvist', 'Flutter and Firebase developer for health and booking apps',
          array['Flutter', 'Dart', 'Firebase', 'Riverpod', 'CI/CD', 'Figma'], 6500, 300000, 'USD',
          'Europe/Stockholm', now());
  insert into public.workspace_settings (workspace_id) values (ws);
  insert into public.subscriptions (workspace_id, plan, status, current_period_end)
    values (ws, 'pro', 'active', now() + interval '1 year');
  return ws;
end;
$$;
revoke all on function public.reset_demo_workspace(uuid) from public, anon, authenticated;
grant execute on function public.reset_demo_workspace(uuid) to service_role;

-- Server only: whether a proof or deal link belongs to the demo, so its page says so and the
-- signing code is shown instead of emailed.
create function public.share_link_is_demo(p_token_hash bytea) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select w.is_demo from public.share_links s
    join public.workspaces w on w.id = s.workspace_id
    where s.token_hash = p_token_hash), false);
$$;
revoke all on function public.share_link_is_demo(bytea) from public, anon, authenticated;
grant execute on function public.share_link_is_demo(bytea) to service_role;
