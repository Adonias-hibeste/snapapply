-- Onboarding: a new account starts not onboarded and can finish; the brand logo stays in the
-- workspace's folder.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000006', 'ada.welcome@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000006', 'ben.welcome@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000006' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000006' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000006", "role": "authenticated", "aal": "aal1"}', true);

select is((select onboarded_at from public.profiles), null, 'a new account is not onboarded yet');
select lives_ok(
  $$update public.profiles set display_name = 'Ada', skills = '{Flutter,Supabase}', onboarded_at = now()$$,
  'the user finishes onboarding');
select lives_ok(
  format($$insert into public.brand_kits (workspace_id, accent, logo_path) values (%L, '#2A9D8F', %L)$$, :'ws_a', :'ws_a' || '/brand/logo.png'),
  'a brand kit with a logo in the workspace folder');
select throws_ok(
  format($$update public.brand_kits set logo_path = %L$$, :'ws_b' || '/brand/logo.png'),
  '23514', null, 'not in another workspace folder');

select * from finish();
rollback;
