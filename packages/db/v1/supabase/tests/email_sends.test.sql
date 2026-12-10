-- Email sends: only the current version, never the same version twice, a daily limit, a log
-- users cannot write directly, and Sent after a successful send.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000017', 'ada.mail@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000017', 'ben.mail@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000017' \gset
insert into public.jobs (id, workspace_id, source) values
  ('aaaaaaaa-2000-4000-8000-000000000017', :'ws_a', 'web_text');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000017', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000017');
insert into public.documents (id, workspace_id, application_id, version, content) values
  ('aaaaaaaa-6000-4000-8000-000000000017', :'ws_a', 'aaaaaaaa-3000-4000-8000-000000000017', 3, '{"type": "doc", "content": []}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000017", "role": "authenticated", "aal": "aal1"}', true);

select throws_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 2, 'c@example.test', 'Hi', 'mailpit')$$,
  '40001', null, 'an older version cannot be sent');
select lives_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 3, 'c@example.test', 'Hi', 'mailpit')$$,
  'the current version can');
select throws_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 3, 'c@example.test', 'Hi', 'mailpit')$$,
  '23505', null, 'not twice');
select id as send_id from public.email_sends \gset
select throws_ok(
  $$insert into public.email_sends (workspace_id, application_id, document_id, document_version, to_email, subject, provider) values ((select workspace_id from public.members limit 1), 'aaaaaaaa-3000-4000-8000-000000000017', 'aaaaaaaa-6000-4000-8000-000000000017', 9, 'c@example.test', 'Hi', 'resend')$$,
  '42501', null, 'users cannot write the log directly');

-- A failed send can be tried again.
select public.finish_email_send(:'send_id', null, 'provider down');
select lives_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 3, 'c@example.test', 'Hi', 'mailpit')$$,
  'a failed send can be retried');
select id as send_id from public.email_sends where status = 'sending' \gset
select public.finish_email_send(:'send_id', 'msg-1');
select is((select status from public.email_sends where id = :'send_id'), 'sent', 'logged as sent');
select is(
  (select stage::text from public.applications where id = 'aaaaaaaa-3000-4000-8000-000000000017'),
  'sent', 'the application moves to Sent');
select is(
  (select count(*)::int from public.followups where application_id = 'aaaaaaaa-3000-4000-8000-000000000017'),
  3, 'with its follow-ups');
select throws_ok(format('select public.finish_email_send(%L, %L)', :'send_id', 'again'), 'P0002', null, 'a finished send stays as it is');

-- The daily limit.
reset role;
insert into public.email_sends (workspace_id, application_id, document_id, document_version, to_email, subject, provider, status)
  select :'ws_a', 'aaaaaaaa-3000-4000-8000-000000000017', 'aaaaaaaa-6000-4000-8000-000000000017', 100 + n, 'c@example.test', 'Hi', 'mailpit', 'sent'
  from generate_series(1, 29) n;
update public.documents set version = 4 where id = 'aaaaaaaa-6000-4000-8000-000000000017';
set local role authenticated;
select throws_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 4, 'c@example.test', 'Hi', 'mailpit')$$,
  '54000', null, 'at most 30 a day');

-- Another workspace.
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000017", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok(
  $$select public.start_email_send('aaaaaaaa-6000-4000-8000-000000000017', 4, 'c@example.test', 'Hi', 'mailpit')$$,
  'P0002', null, 'another workspace cannot send it');

select * from finish();
rollback;
