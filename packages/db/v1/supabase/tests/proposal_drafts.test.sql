-- Proposal drafts: users request a draft but cannot mark it written; another workspace cannot.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000007', 'ada.draft@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000007', 'ben.draft@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000007' \gset
insert into public.jobs (id, workspace_id, source) values
  ('aaaaaaaa-2000-4000-8000-000000000001', :'ws_a', 'web_text');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000001', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000007", "role": "authenticated", "aal": "aal1"}', true);

select lives_ok(
  $$update public.applications set draft_status = 'pending', draft_channel = 'email', draft_instruction = 'Keep it short'$$,
  'the user asks for a draft');
select throws_ok(
  $$update public.applications set draft_status = 'done'$$,
  '42501', null, 'but cannot mark it written');
select throws_ok(
  $$update public.applications set draft_status = 'pending', draft_channel = 'fax'$$,
  '23514', null, 'only real channels');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000007", "role": "authenticated", "aal": "aal1"}', true);
select is(
  (select count(*)::int from public.applications where id = 'aaaaaaaa-3000-4000-8000-000000000001'), 0,
  'another workspace cannot see it');
select is_empty(
  $$update public.applications set draft_status = 'pending' where id = 'aaaaaaaa-3000-4000-8000-000000000001' returning id$$,
  'nor ask for a draft on it');

select * from finish();
rollback;
