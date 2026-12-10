-- Job capture: a capture starts pending with its inputs in one call, only in the user's own
-- workspace; users cannot claim a capture is being read; inputs are checked; screenshots stay in
-- the workspace's folder.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'ada.capture@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'ben.capture@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000002' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000002' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000002", "role": "authenticated", "aal": "aal1"}', true);

select lives_ok(
  format($$select public.create_job_capture(%L, 'web_text', '[{"kind": "text", "text": "Flutter developer wanted"}]')$$, :'ws_a'),
  'a user captures a pasted post');
select is((select capture_status::text from public.jobs), 'pending', 'it starts pending');
select is((select count(*)::int from public.job_inputs), 1, 'with its input saved');
select is((select created_by::text from public.jobs), 'aaaaaaaa-0000-4000-8000-000000000002', 'and who made it');

select throws_ok(
  format($$select public.create_job_capture(%L, 'web_text', '[{"kind": "text", "text": "x"}]')$$, :'ws_b'),
  '42501', null, 'not in another workspace');
select throws_ok(
  format($$select public.create_job_capture(%L, 'telegram', '[{"kind": "text", "text": "x"}]')$$, :'ws_a'),
  '22023', null, 'not as a Telegram job');
select throws_ok(
  format($$select public.create_job_capture(%L, 'web_url', '[{"kind": "url", "url": "file:///etc/passwd"}]')$$, :'ws_a'),
  '23514', null, 'links must be http(s)');
select throws_ok(
  format($$select public.create_job_capture(%L, 'web_upload', '[{"kind": "image", "storage_path": "%s/x.png"}]')$$, :'ws_a', :'ws_b'),
  '23514', null, 'screenshots must be in the workspace folder');
select throws_ok(
  format($$select public.create_job_capture(%L, 'web_text', '[]')$$, :'ws_a'),
  '22023', null, 'at least one input');

select throws_ok(
  $$update public.jobs set capture_status = 'reading'$$,
  '42501', null, 'users cannot claim a capture is being read');
select lives_ok(
  $$update public.jobs set title = 'Flutter developer', capture_status = 'done'$$,
  'users can fix fields');
select throws_ok(
  format($$insert into public.jobs (workspace_id, source, capture_status) values (%L, 'web_text', 'done')$$, :'ws_a'),
  '42501', null, 'a capture cannot start as read');

select throws_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('captures', '%s/x/1.png', 'aaaaaaaa-0000-4000-8000-000000000002')$$, :'ws_b'),
  '42501', null, 'screenshots cannot go in another workspace folder');

select * from finish();
rollback;
