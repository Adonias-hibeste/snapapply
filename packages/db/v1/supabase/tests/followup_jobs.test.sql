-- The worker's view of due reminders: only linked chats, only sent applications, only after
-- 9:00 local time, and each reminder prompted once.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.jobs@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.jobs@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000001' \gset
update public.profiles set timezone = 'Africa/Addis_Ababa' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- Ada is linked; Ben is not. Email reminders are off here (followup_actions tests them).
update public.workspace_settings set reminder_email = false where workspace_id in (:'ws_a', :'ws_b');
-- Ada is linked; Ben is not.
insert into public.telegram_links (workspace_id, user_id, chat_id, telegram_user_id)
  values (:'ws_a', 'aaaaaaaa-0000-4000-8000-000000000001', 700, 700);

insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-0b00-4000-8000-000000000001', :'ws_a', 'web_text', 'Sent job', 'Acme'),
  ('aaaaaaaa-0b00-4000-8000-000000000002', :'ws_a', 'web_text', 'Replied job', 'Beta'),
  ('bbbbbbbb-0b00-4000-8000-000000000001', :'ws_b', 'web_text', 'Unlinked job', 'Gamma');
insert into public.applications (id, workspace_id, job_id, stage, sent_at) values
  ('aaaaaaaa-0a00-4000-8000-000000000001', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000001', 'sent', '2026-12-01 06:00Z'),
  ('aaaaaaaa-0a00-4000-8000-000000000002', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000002', 'replied', '2026-12-01 06:00Z'),
  ('bbbbbbbb-0a00-4000-8000-000000000001', :'ws_b', 'bbbbbbbb-0b00-4000-8000-000000000001', 'sent', '2026-12-01 06:00Z');
insert into public.followups (id, workspace_id, application_id, sequence, due_at, status) values
  ('aaaaaaaa-0f00-4000-8000-000000000001', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000001', 1, '2026-12-03 05:00Z', 'scheduled'),
  ('aaaaaaaa-0f00-4000-8000-000000000002', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000001', 2, '2026-12-20 05:00Z', 'scheduled'),
  ('aaaaaaaa-0f00-4000-8000-000000000003', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000002', 1, '2026-12-03 05:00Z', 'scheduled'),
  ('bbbbbbbb-0f00-4000-8000-000000000001', :'ws_b', 'bbbbbbbb-0a00-4000-8000-000000000001', 1, '2026-12-03 05:00Z', 'scheduled');

-- 05:30 UTC is 08:30 in Addis Ababa: too early.
select is((select count(*)::int from app.due_followups('2026-12-05 05:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 0, 'nothing is sent before 9:00 local time');
-- 06:30 UTC is 09:30 there.
select is((select count(*)::int from app.due_followups('2026-12-05 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 1, 'only due reminders for sent applications in linked chats');
select is((select followup_id from app.due_followups('2026-12-05 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 'aaaaaaaa-0f00-4000-8000-000000000001'::uuid, 'it is the first reminder');
select is((select chat_id from app.due_followups('2026-12-05 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 700::bigint, 'with the linked chat');

select is(app.mark_followup_prompted('aaaaaaaa-0f00-4000-8000-000000000001', '2026-12-01 00:00Z'), false, 'a stale due time is not marked');
select is(app.mark_followup_prompted('aaaaaaaa-0f00-4000-8000-000000000001', '2026-12-03 05:00Z'), true, 'the reminder is marked prompted');
select is(app.mark_followup_prompted('aaaaaaaa-0f00-4000-8000-000000000001', '2026-12-03 05:00Z'), false, 'a retry does not mark it twice');
select is((select count(*)::int from app.due_followups('2026-12-05 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 0, 'a prompted reminder is not returned again');

-- Later, both remaining reminders of the sent application are overdue: one message, the latest.
update public.followups set status = 'scheduled' where id = 'aaaaaaaa-0f00-4000-8000-000000000001';
select is((select count(*)::int from app.due_followups('2026-12-21 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 1, 'one reminder per application');
select is((select sequence::int from app.due_followups('2026-12-21 06:30Z') where application_id::text like 'aaaaaaaa-0a00-%' or application_id::text like 'bbbbbbbb-0a00-%'), 2, 'the latest overdue one');
select app.mark_followup_prompted('aaaaaaaa-0f00-4000-8000-000000000002', '2026-12-20 05:00Z');
select is((select status::text from public.followups where id = 'aaaaaaaa-0f00-4000-8000-000000000001'), 'cancelled', 'prompting it replaces the older one');

insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at) values
  (sha256('old'::bytea), :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '2 days'),
  (sha256('new'::bytea), :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000001', now() + interval '5 minutes');
select is(app.delete_expired_link_tokens(), 1, 'expired link tokens are cleaned up');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select throws_ok($$select * from app.due_followups()$$, '42501', null, 'users cannot call the worker functions');

select * from finish();
rollback;
