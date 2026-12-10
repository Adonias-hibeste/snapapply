-- Managing follow-ups: mark sent, move, add, skip; email reminders; the follow-up draft request.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(19);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'ada.follow@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'ben.follow@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000002' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000002' \gset

insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-0b00-4000-8000-000000000011', :'ws_a', 'web_text', 'Sent job', 'Acme'),
  ('aaaaaaaa-0b00-4000-8000-000000000012', :'ws_a', 'web_text', 'Draft job', 'Beta');
insert into public.applications (id, workspace_id, job_id, stage, sent_at) values
  ('aaaaaaaa-0a00-4000-8000-000000000011', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000011', 'sent', now() - interval '3 days'),
  ('aaaaaaaa-0a00-4000-8000-000000000012', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000012', 'drafted', null);
insert into public.followups (id, workspace_id, application_id, sequence, due_at, status) values
  ('aaaaaaaa-0f00-4000-8000-000000000011', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000011', 1, now() - interval '1 day', 'prompted'),
  ('aaaaaaaa-0f00-4000-8000-000000000012', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000011', 2, now() + interval '2 days', 'scheduled'),
  ('aaaaaaaa-0f00-4000-8000-000000000013', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000011', 3, now() + interval '7 days', 'scheduled');

-- Email reminders: on by default, to the workspace owner, with no Telegram chat needed.
select is((select reminder_email from public.workspace_settings where workspace_id = :'ws_a'), true, 'email reminders are on for a new workspace');
update public.followups set status = 'scheduled' where id = 'aaaaaaaa-0f00-4000-8000-000000000011';
select is(
  (select email from app.due_followups(date_trunc('day', now()) + interval '12 hours') where application_id = 'aaaaaaaa-0a00-4000-8000-000000000011'),
  'ada.follow@pgtap.invalid', 'a due reminder goes to the owner''s email');
select is(
  (select chat_id from app.due_followups(date_trunc('day', now()) + interval '12 hours') where application_id = 'aaaaaaaa-0a00-4000-8000-000000000011'),
  null::bigint, 'with no chat when Telegram is not linked');
update public.workspace_settings set reminder_email = false where workspace_id = :'ws_a';
select is((select count(*)::int from app.due_followups(date_trunc('day', now()) + interval '12 hours') where application_id = 'aaaaaaaa-0a00-4000-8000-000000000011'), 0, 'nothing is due when email is off and no chat is linked');
update public.followups set status = 'prompted' where id = 'aaaaaaaa-0f00-4000-8000-000000000011';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select throws_ok($$select public.mark_followup_sent('aaaaaaaa-0f00-4000-8000-000000000012')$$, 'P0002', null, 'another workspace cannot mark it sent');
select throws_ok($$select public.add_followup('aaaaaaaa-0a00-4000-8000-000000000011', now() + interval '20 days')$$, 'P0002', null, 'or add one');

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000002", "role": "authenticated"}', true);
-- Moving.
select throws_ok($$select public.move_followup('aaaaaaaa-0f00-4000-8000-000000000012', now() - interval '1 hour')$$, '22023', null, 'a reminder cannot move into the past');
select throws_ok($$select public.move_followup('aaaaaaaa-0f00-4000-8000-000000000012', now() + interval '8 days')$$, '22023', null, 'or past the next one');
select lives_ok($$select public.move_followup('aaaaaaaa-0f00-4000-8000-000000000012', now() + interval '4 days')$$, 'it moves between its neighbours');
select ok((select due_at > now() + interval '3 days' from public.followups where id = 'aaaaaaaa-0f00-4000-8000-000000000012'), 'to the new date');

-- Marking sent settles the older open reminder.
select lives_ok($$select public.mark_followup_sent('aaaaaaaa-0f00-4000-8000-000000000012')$$, 'a follow-up is marked sent');
select results_eq(
  $$select status::text from public.followups where application_id = 'aaaaaaaa-0a00-4000-8000-000000000011' order by sequence$$,
  array['cancelled', 'sent', 'scheduled'], 'earlier reminders are settled, later ones stay');
select throws_ok($$select public.mark_followup_sent('aaaaaaaa-0f00-4000-8000-000000000012')$$, 'P0002', null, 'not twice');

-- Adding and skipping.
select throws_ok($$select public.add_followup('aaaaaaaa-0a00-4000-8000-000000000011', now() + interval '5 days')$$, '22023', null, 'a new reminder comes after the last one');
select lives_ok($$select public.add_followup('aaaaaaaa-0a00-4000-8000-000000000011', now() + interval '14 days')$$, 'one more is added');
select is((select max(sequence)::int from public.followups where application_id = 'aaaaaaaa-0a00-4000-8000-000000000011'), 4, 'as the next in order');
select throws_ok($$select public.add_followup('aaaaaaaa-0a00-4000-8000-000000000012', now() + interval '5 days')$$, '22023', null, 'a draft gets no reminders');
select lives_ok($$select public.skip_followup('aaaaaaaa-0f00-4000-8000-000000000013')$$, 'a reminder is skipped');

-- A follow-up draft is asked for like any other.
select throws_ok($$update public.applications set draft_kind = 'invented' where id = 'aaaaaaaa-0a00-4000-8000-000000000011'$$, '23514', null, 'only known draft kinds');

select * from finish();
rollback;
