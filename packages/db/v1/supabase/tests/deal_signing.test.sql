-- Signing a shared deal: codes by email, the first signature freezes the version with its hash,
-- both parties sign once, add-ons lock, and only the server or the freelancer can sign.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(31);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000031', 'ada.sign@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000031', 'ben.sign@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000031' \gset
-- Contracts are signed online on Pro (M6).
insert into public.subscriptions (workspace_id, plan) values (:'ws_a', 'pro');
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000031', :'ws_a', 'web_text', 'Booking app', 'Acme');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000031', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000031');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000031", "role": "authenticated", "aal": "aal1"}', true);
select public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000031',
  '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');

\set data '{"currency": "USD", "items": [{"id": "i1"}, {"id": "a1", "optional": true, "selected": true}, {"id": "a2", "optional": true, "selected": false}]}'
\set docs '{"budget": {"type": "doc"}, "contract": {"type": "doc"}}'
select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000031', 'aaaaaaaa-5000-4000-8000-000000000031',
  sha256('sign-token'::bytea), 'plain', :'data', :'docs');
reset role;
select id as v1 from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000031' \gset

set local role service_role;
select throws_ok(format($$select public.client_accept_deal(sha256('sign-token'::bytea), %L, 'Mara', '{}', null)$$, :'v1'),
  '22023', null, 'a version with a contract is accepted by signing, not Accept');

select public.client_request_sign_code(sha256('sign-token'::bytea), :'v1', ' Mara@Acme.test ', sha256('123456'::bytea), '203.0.113.9');
select is((select email from public.deal_sign_codes where deal_send_id = :'v1'), 'mara@acme.test', 'a code is stored for the email, lower case');
select is((select expires_at - created_at from public.deal_sign_codes where deal_send_id = :'v1'), interval '10 minutes', 'for ten minutes');
select is((select count(*)::int from public.audit_events where action = 'deal.sign_code_sent' and target_id = :'v1'), 1, 'and audited');

\set sign 'select public.client_sign_deal(sha256(''sign-token''::bytea), :''v1'', ''mara@acme.test'', sha256(:''code''::bytea), ''Mara Ortiz'', ''typed'', null, ''I agree'', ''{a2}'', ''<p>Signed docs</p>'', ''203.0.113.9'', ''Firefox'')'
\set code '000000'
select is((:sign), 'wrong_code', 'a wrong code is refused');
select is((select attempts from public.deal_sign_codes where deal_send_id = :'v1'), 1, 'and counted');
select is(public.client_sign_deal(sha256('sign-token'::bytea), :'v1', 'other@acme.test', sha256('123456'::bytea),
  'Mara', 'typed', null, 'I agree', '{}', '<p>x</p>', null, null), 'no_code', 'the code belongs to its email');
select is((select count(*)::int from public.deal_signatures where deal_send_id = :'v1'), 0, 'nothing is signed yet');
select is((select frozen_at from public.deal_sends where id = :'v1'), null, 'or frozen');

\set code '123456'
select is((:sign), 'ok', 'the right code signs');
select is(
  (select signed_hash from public.deal_sends where id = :'v1'),
  sha256(convert_to('<p>Signed docs</p>', 'UTF8')), 'the version is frozen with the SHA-256 of its HTML');
select is((select client_addons from public.deal_sends where id = :'v1'), '{a2}'::text[], 'with the add-ons signed');
select is((select accepted_name || ':' || array_to_string(accepted_addons, ',') from public.deal_sends where id = :'v1'),
  'Mara Ortiz:a2', 'signing accepts too');
select is((select host(ip) || ' ' || user_agent from public.deal_signatures where party = 'client' and deal_send_id = :'v1'), '203.0.113.9 Firefox',
  'the signature keeps IP and browser');
select throws_ok(format($$select public.client_sign_deal(sha256('sign-token'::bytea), %L, 'mara@acme.test', sha256('123456'::bytea), 'Mara', 'typed', null, 'I agree', '{}', '<p>x</p>', null, null)$$, :'v1'),
  '55000', null, 'the client signs once');
select throws_ok(format($$select public.client_request_sign_code(sha256('sign-token'::bytea), %L, 'mara@acme.test', sha256('9'::bytea), null)$$, :'v1'),
  '55000', null, 'and no new code once signed');
select throws_ok(format($$select public.client_set_addons(sha256('sign-token'::bytea), %L, '{}')$$, :'v1'),
  '55000', null, 'add-ons are fixed after signing');
select is((select completed_at from public.deal_sends where id = :'v1'), null, 'one signature is not both');
select is(public.deal_view(sha256('sign-token'::bytea)) #>> '{signatures,0,name}', 'Mara Ortiz', 'the page shows the signature');
select ok(not (public.deal_view(sha256('sign-token'::bytea)) -> 'signatures' -> 0 ? 'email'), 'without email or IP');

-- Another workspace can't sign; the freelancer can.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000031", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok(format($$select public.freelancer_sign_deal(%L, 'Ben', 'typed', null, 'I agree', '<p>x</p>', null, null)$$, :'v1'),
  'P0002', null, 'another workspace cannot sign');
select is((select count(*)::int from public.deal_signatures), 0, 'or see signatures');
select is(public.my_signed_record(:'v1'), null, 'or the signed record');
select throws_ok($$select public.deal_signed_record(sha256('sign-token'::bytea))$$, '42501', null, 'users cannot read records by token');

select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000031", "role": "authenticated", "aal": "aal1"}', true);
select public.freelancer_sign_deal(:'v1', 'Ada Lane', 'drawn', 'M 10 10 L 50 60', 'I agree', '<p>other html</p>', '198.51.100.4', 'Safari');
select is((select email from public.deal_signatures where party = 'freelancer' and deal_send_id = :'v1'), 'ada.sign@pgtap.invalid', 'the freelancer signs with their account email');
select is((select signed_html from public.deal_sends where id = :'v1'), '<p>Signed docs</p>', 'a later signature does not change the frozen HTML');
select isnt((select completed_at from public.deal_sends where id = :'v1'), null, 'both signatures complete it');
select throws_ok(format($$select public.freelancer_sign_deal(%L, 'Ada', 'typed', null, 'I agree', '<p>x</p>', null, null)$$, :'v1'),
  '55000', null, 'each party signs once');
select is(public.my_signed_record(:'v1') ->> 'sha256', encode(sha256(convert_to('<p>Signed docs</p>', 'UTF8')), 'hex'),
  'the freelancer can read the signed record');
select throws_ok($$insert into public.deal_signatures (workspace_id, deal_send_id, party, name, email, method, consent) select workspace_id, id, 'client', 'x', 'x@x.x', 'typed', 'x' from public.deal_sends limit 1$$,
  '42501', null, 'users cannot write signatures directly');

-- A new version after signing needs signing again.
select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000031', gen_random_uuid(), sha256('ignored'::bytea), 'plain', :'data', :'docs');
reset role;
set local role service_role;
select is((public.deal_view(sha256('sign-token'::bytea)) ->> 'frozen'), 'false', 'a new version starts unsigned');

select * from finish();
rollback;
