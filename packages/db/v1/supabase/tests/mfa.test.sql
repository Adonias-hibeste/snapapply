-- With two-factor on, a first-step (aal1) session sees nothing; a session that passed the code
-- (aal2) sees its workspace as usual. Users without two-factor are unaffected.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.mfa@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.mfa@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset
insert into public.jobs (workspace_id, source, title) values (:'ws_a', 'web_text', 'Job');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'phone', 'totp', 'verified', now(), now(), 'x');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.jobs), 0, 'two-factor on, first step only: jobs are hidden');
select is((select count(*)::int from public.workspaces), 0, 'two-factor on, first step only: the workspace is hidden');
select throws_ok(
  format('insert into public.jobs (workspace_id, source) values (%L, %L)', :'ws_a', 'web_text'),
  '42501', null, 'two-factor on, first step only: cannot add rows'
);
select throws_ok(
  $$select public.create_telegram_link_token(sha256('x'::bytea))$$,
  '42501', null, 'two-factor on, first step only: cannot create a Telegram link'
);

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select is((select count(*)::int from public.jobs), 1, 'two-factor passed: jobs are visible');
select is((select count(*)::int from public.workspaces), 1, 'two-factor passed: the workspace is visible');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000001", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.workspaces), 1, 'no two-factor: a normal session works');

select * from finish();
rollback;
