-- Two-factor is enforced by the database, not only by the web app. A user who has turned on an
-- authenticator app must present a session that passed it (aal2) before any workspace rule lets
-- them read or write. Without this, someone holding only the email link could call the API
-- directly with their first-step session and skip the code.

create function app.session_meets_mfa() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

revoke all on function app.session_meets_mfa() from public;
grant execute on function app.session_meets_mfa() to authenticated;

-- Every workspace policy goes through these two functions, so adding the check here covers
-- every table.
create or replace function app.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.session_meets_mfa() and exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function app.has_role(ws uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.session_meets_mfa() and exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any (roles)
  );
$$;

-- The Telegram link token is a way into the account, so it needs the second step too.
create or replace function public.create_telegram_link_token(token_hash bytea)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ws uuid;
  expires timestamptz := now() + interval '10 minutes';
begin
  if uid is null or not app.session_meets_mfa() then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if octet_length(token_hash) <> 32 then
    raise exception 'token hash must be 32 bytes' using errcode = '22023';
  end if;
  select m.workspace_id into ws from public.members m
    where m.user_id = uid order by m.created_at limit 1;
  delete from public.telegram_link_tokens t where t.user_id = uid and t.used_at is null;
  insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at)
    values (token_hash, ws, uid, expires);
  return expires;
end;
$$;
