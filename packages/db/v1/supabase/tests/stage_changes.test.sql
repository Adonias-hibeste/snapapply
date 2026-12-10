-- Stage changes keep the application, its history and its follow-ups in step, and never reach
-- another workspace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.stage@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.stage@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000001' \gset
update public.workspace_settings set followup_days = '{3,7}' where workspace_id = :'ws_a';
insert into public.jobs (id, workspace_id, source, title) values
  ('aaaaaaaa-0b00-4000-8000-000000000001', :'ws_a', 'web_text', 'Job A'),
  ('bbbbbbbb-0b00-4000-8000-000000000001', :'ws_b', 'web_text', 'Job B');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-0a00-4000-8000-000000000001', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000001'),
  ('bbbbbbbb-0a00-4000-8000-000000000001', :'ws_b', 'bbbbbbbb-0b00-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select lives_ok($$select public.set_application_stage('aaaaaaaa-0a00-4000-8000-000000000001', 'sent')$$, 'marking as sent works');
select isnt((select sent_at from public.applications where id = 'aaaaaaaa-0a00-4000-8000-000000000001'), null, 'sending stamps the time');
select is(
  (select array_agg(round(extract(epoch from (f.due_at - a.sent_at)) / 86400)::int order by f.sequence)
     from public.followups f join public.applications a on a.id = f.application_id
     where a.id = 'aaaaaaaa-0a00-4000-8000-000000000001'),
  array[3, 7], 'follow-ups follow the workspace''s days'
);
select is((select count(*)::int from public.stage_events where application_id = 'aaaaaaaa-0a00-4000-8000-000000000001'), 1, 'the change is in the history');

select ok(public.snooze_followup((select id from public.followups where sequence = 1)) > now() + interval '2 days', 'a follow-up can be snoozed');
select ok(
  (select due_at from public.followups where sequence = 2) - (select due_at from public.followups where sequence = 1) = interval '4 days',
  'later reminders move with it and keep their spacing'
);
select throws_ok($$select public.snooze_followup((select id from public.followups where sequence = 1), 90)$$, '22023', null, 'snoozing is limited to 30 days');

select lives_ok($$select public.set_application_stage('aaaaaaaa-0a00-4000-8000-000000000001', 'replied')$$, 'marking as replied works');
select is((select count(*)::int from public.followups where status = 'cancelled'), 2, 'a reply cancels the reminders');

select throws_ok($$select public.set_application_stage('aaaaaaaa-0a00-4000-8000-000000000001', 'lost')$$, '22023', null, 'lost needs a reason');
select lives_ok($$select public.set_application_stage('aaaaaaaa-0a00-4000-8000-000000000001', 'lost', 'no_reply')$$, 'lost with a reason works');
select is((select lost_reason from public.applications where id = 'aaaaaaaa-0a00-4000-8000-000000000001'), 'no_reply', 'the reason is kept');

select lives_ok($$select public.set_application_stage('aaaaaaaa-0a00-4000-8000-000000000001', 'drafted')$$, 'back to drafted works');
select is((select sent_at from public.applications where id = 'aaaaaaaa-0a00-4000-8000-000000000001'), null, 'a draft has no sent time');

select throws_ok($$select public.set_application_stage('bbbbbbbb-0a00-4000-8000-000000000001', 'sent')$$, 'P0002', null, 'another workspace''s application cannot be changed');

select * from finish();
rollback;
