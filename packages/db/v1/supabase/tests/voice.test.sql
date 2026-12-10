-- Voice: samples need a known channel; users can request a voice build and edit the profile,
-- but not mark a build as running or done.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000004', 'ada.voice@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000004' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000004", "role": "authenticated", "aal": "aal1"}', true);

select lives_ok(
  format($$insert into public.voice_samples (workspace_id, channel, body) values (%L, 'email', 'Hi Sam, thanks.')$$, :'ws_a'),
  'a user adds a sample');
select throws_ok(
  format($$insert into public.voice_samples (workspace_id, channel, body) values (%L, 'fax', 'Hi')$$, :'ws_a'),
  '23514', null, 'samples need a known channel');
select lives_ok(
  format($$insert into public.voice_profiles (workspace_id, status) values (%L, 'pending')$$, :'ws_a'),
  'a user asks for a voice build');
select throws_ok(
  $$update public.voice_profiles set status = 'done'$$,
  '42501', null, 'but cannot mark it done');
reset role;
update public.voice_profiles set status = 'done', profile = '{"tone": "Warm"}' where workspace_id = :'ws_a';
set local role authenticated;
select lives_ok(
  $$update public.voice_profiles set profile = '{"tone": "Warm and direct"}'$$,
  'a user edits a finished profile');
select is((select profile->>'tone' from public.voice_profiles), 'Warm and direct', 'and the edit is kept');
select throws_ok(
  $$update public.voice_profiles set profile = '[]'$$,
  '23514', null, 'the profile is an object');

select * from finish();
rollback;
