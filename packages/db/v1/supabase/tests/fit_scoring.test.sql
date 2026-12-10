-- Fit scoring: users can ask for a score but not mark one as being made or finished, and cannot
-- write scores themselves; they can read and delete their own.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000003', 'ada.fit@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000003' \gset
insert into public.jobs (id, workspace_id, source, title, fit_status) values
  ('aaaaaaaa-0800-4000-8000-000000000001', :'ws_a', 'web_text', 'Flutter developer', 'done');
insert into public.fit_checks (workspace_id, job_id, score, verdict) values
  (:'ws_a', 'aaaaaaaa-0800-4000-8000-000000000001', 80, 'apply');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000003", "role": "authenticated", "aal": "aal1"}', true);

select lives_ok(
  $$update public.jobs set title = 'Senior Flutter developer' where id = 'aaaaaaaa-0800-4000-8000-000000000001'$$,
  'a finished score does not stop other edits');
select lives_ok(
  $$update public.jobs set fit_status = 'pending' where id = 'aaaaaaaa-0800-4000-8000-000000000001'$$,
  'a user asks for a new score');
select throws_ok(
  $$update public.jobs set fit_status = 'done' where id = 'aaaaaaaa-0800-4000-8000-000000000001'$$,
  '42501', null, 'but cannot mark it done');
select throws_ok(
  $$update public.jobs set fit_status = 'scoring' where id = 'aaaaaaaa-0800-4000-8000-000000000001'$$,
  '42501', null, 'or being scored');
select throws_ok(
  format($$insert into public.jobs (workspace_id, source, fit_status) values (%L, 'web_text', 'done')$$, :'ws_a'),
  '42501', null, 'a new job cannot start scored');
select throws_ok(
  format($$insert into public.fit_checks (workspace_id, job_id, score, verdict) values (%L, 'aaaaaaaa-0800-4000-8000-000000000001', 100, 'apply')$$, :'ws_a'),
  '42501', null, 'users cannot write a score');
select is((select score::int from public.fit_checks), 80, 'they read their own score');
select lives_ok($$delete from public.fit_checks$$, 'and can delete it');

select * from finish();
rollback;
