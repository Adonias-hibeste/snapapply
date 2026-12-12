-- Marking the deposit received: only on an agreed version, only by its workspace, audited,
-- undoable, and shown to the client.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000032', 'ada.dep@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000032', 'ben.dep@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000032' \gset
-- Contracts are signed online on Pro (M6).
insert into public.subscriptions (workspace_id, plan) values (:'ws_a', 'pro');
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000032', :'ws_a', 'web_text', 'Booking app', 'Acme'),
  ('aaaaaaaa-2100-4000-8000-000000000032', :'ws_a', 'web_text', 'Landing page', 'Acme');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000032', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000032'),
  ('aaaaaaaa-3100-4000-8000-000000000032', :'ws_a', 'aaaaaaaa-2100-4000-8000-000000000032');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000032", "role": "authenticated", "aal": "aal1"}', true);
select public.start_deal_pack(a, '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}')
  from unnest(array['aaaaaaaa-3000-4000-8000-000000000032', 'aaaaaaaa-3100-4000-8000-000000000032']::uuid[]) a;
\set data '{"currency": "USD", "items": [{"id": "i1"}]}'
select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000032', gen_random_uuid(), sha256('dep-token'::bytea), 'plain', :'data',
  '{"budget": {"type": "doc"}, "contract": {"type": "doc"}}');
select public.publish_deal('aaaaaaaa-3100-4000-8000-000000000032', gen_random_uuid(), sha256('dep-token-2'::bytea), 'plain', :'data',
  '{"budget": {"type": "doc"}}');
reset role;
select id as v from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000032' \gset
select id as plain from public.deal_sends where application_id = 'aaaaaaaa-3100-4000-8000-000000000032' \gset

set local role authenticated;
select throws_ok(format($$select public.mark_deposit_received(%L, true)$$, :'v'), '55000', null,
  'not before the contract is signed by both');

-- The client signs with a code, then the freelancer.
reset role;
set local role service_role;
select public.client_request_sign_code(sha256('dep-token'::bytea), :'v', 'mara@acme.test', sha256('111111'::bytea), null);
select null from public.client_sign_deal(sha256('dep-token'::bytea), :'v', 'mara@acme.test', sha256('111111'::bytea),
  'Mara', 'typed', null, 'I agree', '{}', '<p>docs</p>', null, null);
reset role;
set local role authenticated;
select public.freelancer_sign_deal(:'v', 'Ada', 'typed', null, 'I agree', '<p>docs</p>', null, null);

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000032", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok(format($$select public.mark_deposit_received(%L, true)$$, :'v'), '42501', null,
  'another workspace cannot mark it');

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000032", "role": "authenticated", "aal": "aal1"}', true);
select isnt(public.mark_deposit_received(:'v', true), null, 'marked received once signed by both');
select is((select deposit_received_by from public.deal_sends where id = :'v'), 'aaaaaaaa-0000-4000-8000-000000000032'::uuid, 'by who');
select is(public.mark_deposit_received(:'v', true), (select deposit_received_at from public.deal_sends where id = :'v'),
  'marking twice keeps the first time');
select is((select count(*)::int from public.audit_events where action = 'deal.deposit_received' and target_id = :'v'), 1,
  'audited once');

reset role;
set local role service_role;
select isnt(public.deal_view(sha256('dep-token'::bytea)) ->> 'deposit_received_at', null, 'the client sees it');

reset role;
set local role authenticated;
select is(public.mark_deposit_received(:'v', false), null, 'a mistake can be undone');
select is((select count(*)::int from public.audit_events where action = 'deal.deposit_unmarked' and target_id = :'v'), 1,
  'and that is audited too');

-- Without a contract, accepting is enough.
select throws_ok(format($$select public.mark_deposit_received(%L, true)$$, :'plain'), '55000', null, 'not before it is accepted');
reset role;
set local role service_role;
select public.client_accept_deal(sha256('dep-token-2'::bytea), :'plain', 'Mara', '{}', null);
reset role;
set local role authenticated;
select isnt(public.mark_deposit_received(:'plain', true), null, 'and marked once accepted');

select * from finish();
rollback;
