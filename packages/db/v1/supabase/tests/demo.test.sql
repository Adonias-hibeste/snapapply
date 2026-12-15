-- The public demo (D88): only the demo account can be reset, a reset leaves exactly one fresh Pro
-- workspace, the account's email can't be changed, an authenticator app never locks it, and the
-- server-only functions stay server-only.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

insert into auth.users (id, email, aud, role, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000081', 'demo.t@pgtap.invalid', 'authenticated', 'authenticated', '{"demo": true}'),
  ('aaaaaaaa-0000-4000-8000-000000000082', 'real.t@pgtap.invalid', 'authenticated', 'authenticated', '{}');
select workspace_id as ws_real from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000082' \gset

-- Resets.
select throws_ok($$select public.reset_demo_workspace('aaaaaaaa-0000-4000-8000-000000000082')$$,
  '42501', null, 'a real account is never reset');
select public.reset_demo_workspace('aaaaaaaa-0000-4000-8000-000000000081') as ws1 \gset
insert into public.jobs (workspace_id, source, title) values (:'ws1', 'web_text', 'A visitor''s job');
select public.reset_demo_workspace('aaaaaaaa-0000-4000-8000-000000000081') as ws2 \gset
select is((select count(*)::int from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000081'), 1,
  'one workspace after two resets');
select ok(:'ws1' <> :'ws2', 'the reset makes a new workspace');
select is((select count(*)::int from public.jobs where workspace_id = :'ws1'), 0, 'what visitors added is gone');
select ok((select is_demo from public.workspaces where id = :'ws2'), 'the new workspace is the demo');
select is((select plan::text from public.subscriptions where workspace_id = :'ws2'), 'pro', 'the demo is on Pro');
select ok((select onboarded_at is not null from public.profiles where workspace_id = :'ws2'), 'and onboarded');
select ok(not (select is_demo from public.workspaces where id = :'ws_real'), 'real workspaces are not the demo');

-- The demo's email and phone stay put; a real account's can change.
select throws_ok($$update auth.users set email_change = 'someone@pgtap.invalid'
  where id = 'aaaaaaaa-0000-4000-8000-000000000081'$$, '42501', null, 'the demo email cannot change');
select lives_ok($$update auth.users set email_change = 'new@pgtap.invalid'
  where id = 'aaaaaaaa-0000-4000-8000-000000000082'$$, 'a real email can');

-- An authenticator app added in the demo does not lock the next visitor out.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000081', 'visitor', 'totp', 'verified', now(), now());
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000081", "role": "authenticated", "aal": "aal1", "app_metadata": {"demo": true}}', true);
select is((select count(*)::int from public.workspaces where id = :'ws2'), 1, 'the demo still reads its workspace');

-- Server only.
select throws_ok($$select public.reset_demo_workspace('aaaaaaaa-0000-4000-8000-000000000081')$$,
  '42501', null, 'signed-in users cannot reset');
select throws_ok($$update public.workspaces set is_demo = false$$, '42501', null, 'nor change the demo flag');
reset role;
set local role anon;
select throws_ok($$select public.share_link_is_demo(sha256('x'::bytea))$$, '42501', null,
  'visitors cannot ask about links');
reset role;

select * from finish();
rollback;
