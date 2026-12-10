-- Telegram link tokens and session management.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(17);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.auth_helpers@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.auth_helpers@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset

insert into auth.sessions (id, user_id, created_at, updated_at, aal) values
  ('aaaaaaaa-5e55-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', now(), now(), 'aal1'),
  ('aaaaaaaa-5e55-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', now(), now(), 'aal1'),
  ('bbbbbbbb-5e55-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', now(), now(), 'aal1');

-- As Ada, in her first session.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated", "session_id": "aaaaaaaa-5e55-4000-8000-000000000001"}', true);

select ok(public.create_telegram_link_token(sha256('first'::bytea)) > now(), 'a signed-in user can create a link token');
select ok(public.create_telegram_link_token(sha256('second'::bytea)) > now(), 'creating another token works');
select throws_ok($$select public.create_telegram_link_token('short'::bytea)$$, '22023', null, 'a token hash must be 32 bytes');
select throws_ok(
  $$select public.redeem_telegram_link_token(sha256('second'::bytea), 1, 1)$$,
  '42501', null, 'users cannot redeem tokens themselves'
);

select is((select count(*)::int from public.list_my_sessions()), 2, 'a user sees only their own sessions');
select is(
  (select is_current from public.list_my_sessions() where id = 'aaaaaaaa-5e55-4000-8000-000000000001'),
  true, 'the current session is marked'
);
select is(public.revoke_my_session('bbbbbbbb-5e55-4000-8000-000000000001'), false, 'a user cannot revoke someone else''s session');
select is(public.revoke_my_session('aaaaaaaa-5e55-4000-8000-000000000002'), true, 'a user can revoke their own session');
select is((select count(*)::int from public.list_my_sessions()), 1, 'the revoked session is gone');

-- As the bot (secret key).
reset role;
set local role service_role;

select is(
  (select count(*)::int from public.telegram_link_tokens where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and used_at is null),
  1, 'a new token replaces the unused one before it'
);
select is(public.redeem_telegram_link_token(sha256('first'::bytea), 100, 200), null, 'a replaced token no longer works');
select is(public.redeem_telegram_link_token(sha256('second'::bytea), 100, 200), :'ws_a'::uuid, 'a valid token links the chat to the workspace');
select is(public.redeem_telegram_link_token(sha256('second'::bytea), 100, 200), null, 'a token works only once');
select is(
  (select chat_id from public.telegram_links where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  100::bigint, 'the link is stored'
);
select is(
  (select count(*)::int from public.audit_events where action = 'telegram.linked'),
  1, 'linking is written to the audit log'
);

update public.telegram_link_tokens set used_at = null, expires_at = now() - interval '1 second'
  where token_hash = sha256('second'::bytea);
select is(public.redeem_telegram_link_token(sha256('second'::bytea), 100, 200), null, 'an expired token does not work');

reset role;
set local role anon;
select throws_ok($$select public.list_my_sessions()$$, '42501', null, 'anonymous visitors cannot list sessions');

select * from finish();
rollback;
