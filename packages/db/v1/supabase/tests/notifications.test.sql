-- Notifications written by the database: proof viewed, follow-up due, draft and capture results;
-- members see only their own; marking read.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000003', 'ada.notes@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'ben.notes@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000003' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000003' \gset

insert into public.jobs (id, workspace_id, source, title, company, capture_status) values
  ('aaaaaaaa-0b00-4000-8000-000000000021', :'ws_a', 'web_text', 'Flutter lead', 'Acme', 'reading'),
  ('aaaaaaaa-0b00-4000-8000-000000000022', :'ws_a', 'web_text', null, null, 'reading');
insert into public.applications (id, workspace_id, job_id, stage, sent_at, draft_status) values
  ('aaaaaaaa-0a00-4000-8000-000000000021', :'ws_a', 'aaaaaaaa-0b00-4000-8000-000000000021', 'sent', now() - interval '3 days', 'drafting');
insert into public.followups (id, workspace_id, application_id, sequence, due_at) values
  ('aaaaaaaa-0f00-4000-8000-000000000021', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000021', 1, '2026-01-01 09:00Z');
insert into public.share_links (id, workspace_id, application_id, token_hash) values
  ('aaaaaaaa-0000-4000-8000-000000000031', :'ws_a', 'aaaaaaaa-0a00-4000-8000-000000000021', sha256('notes'::bytea));

update public.jobs set capture_status = 'done' where id = 'aaaaaaaa-0b00-4000-8000-000000000021';
update public.jobs set capture_status = 'failed' where id = 'aaaaaaaa-0b00-4000-8000-000000000022';
update public.applications set draft_status = 'done', draft_kind = null where id = 'aaaaaaaa-0a00-4000-8000-000000000021';
select app.mark_followup_prompted('aaaaaaaa-0f00-4000-8000-000000000021', '2026-01-01 09:00Z');
select public.record_proof_view(sha256('notes'::bytea), '0123456789abcdef0123456789abcdef', 0);
select public.record_proof_view(sha256('notes'::bytea), '0123456789abcdef0123456789abcdef', 10);

select results_eq(
  $$select kind::text || ': ' || title from public.notifications where workspace_id = (select workspace_id from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000003') order by created_at, kind$$,
  array[
    'proof_viewed: Proof page opened: Flutter lead',
    'followup_due: Follow-up due: Flutter lead',
    'draft_ready: Draft ready: Flutter lead',
    'job_read: Job read, check it: Flutter lead',
    'job_failed: Couldn''t read a job: a job'],
  'each event writes one notification, a returning visitor none');

-- A follow-up draft is named as one; a repeated status is not news.
update public.applications set draft_status = 'pending', draft_kind = 'followup' where id = 'aaaaaaaa-0a00-4000-8000-000000000021';
update public.applications set draft_status = 'failed', draft_kind = null where id = 'aaaaaaaa-0a00-4000-8000-000000000021';
update public.applications set draft_status = 'failed' where id = 'aaaaaaaa-0a00-4000-8000-000000000021';
select is((select count(*)::int from public.notifications where kind = 'draft_failed' and workspace_id = :'ws_a'), 1, 'a status set twice notifies once');
select is((select title from public.notifications where kind = 'draft_failed' and workspace_id = :'ws_a'), 'Follow-up failed: Flutter lead', 'follow-up drafts say so');
select is((select count(*)::int from public.notifications where kind = 'proof_viewed' and workspace_id = :'ws_a'), 1, 'one notification per proof page visitor');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is((select count(*)::int from public.notifications where workspace_id = :'ws_a'), 0, 'another workspace sees none of them');
select is(public.mark_notifications_read(null), 0, 'and cannot mark them read');
select throws_ok($$insert into public.notifications (workspace_id, kind, title) values ('aaaaaaaa-0000-4000-8000-000000000003', 'job_read', 'x')$$, '42501', null, 'users cannot write notifications');

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is((select count(*)::int from public.notifications where read_at is null), 6, 'the owner sees them, unread');
select throws_ok($$update public.notifications set read_at = now()$$, '42501', null, 'not changed directly');
select is(public.mark_notifications_read(array[(select id from public.notifications where kind = 'job_failed')]), 1, 'one is marked read');
select is((select count(*)::int from public.notifications where read_at is null), 5, 'the rest stay unread');
select is(public.mark_notifications_read(), 5, 'mark all read');
select is(public.mark_notifications_read(), 0, 'nothing left');
select throws_ok($$select app.delete_old_notifications()$$, '42501', null, 'users cannot run the clean-up');

select * from finish();
rollback;
