-- The signed PDF: queued when both sign, stored with a hash Postgres works out, readable by the
-- workspace and by the client's link only, and a failed one can be tried again.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000033', 'ada.pdf@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000033', 'ben.pdf@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000033' \gset
-- Contracts are signed online on Pro (M6).
insert into public.subscriptions (workspace_id, plan) values (:'ws_a', 'pro');
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000033', :'ws_a', 'web_text', 'Booking app', 'Acme');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000033', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000033');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000033", "role": "authenticated", "aal": "aal1"}', true);
select null from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000033', '{"currency": "USD"}',
  '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
select null from public.publish_deal('aaaaaaaa-3000-4000-8000-000000000033', gen_random_uuid(), sha256('pdf-token'::bytea), 'plain',
  '{"currency": "USD", "items": [{"id": "i1"}]}', '{"contract": {"type": "doc"}}');
reset role;
select id as v from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000033' \gset

set local role authenticated;
select null from public.freelancer_sign_deal(:'v', 'Ada', 'typed', null, 'I agree', '<p>docs</p>', null, null);
reset role;
select is((select pdf_status from public.deal_sends where id = :'v'), null, 'no PDF with one signature');

set local role service_role;
select null from public.client_request_sign_code(sha256('pdf-token'::bytea), :'v', 'mara@acme.test', sha256('222222'::bytea), null);
select null from public.client_sign_deal(sha256('pdf-token'::bytea), :'v', 'mara@acme.test', sha256('222222'::bytea),
  'Mara', 'typed', null, 'I agree', '{}', '<p>x</p>', null, null);
reset role;
select is((select pdf_status from public.deal_sends where id = :'v'), 'pending', 'both signatures queue the PDF');
select is((select copies_sent_at from public.deal_sends where id = :'v'), null, 'and the copies wait for it');

-- The worker (owner role) stores it.
insert into public.deal_signed_pdfs (deal_send_id, workspace_id, pdf) values (:'v', :'ws_a', '%PDF-test'::bytea);
update public.deal_sends set pdf_status = 'ready' where id = :'v';
select is((select sha256 from public.deal_signed_pdfs where deal_send_id = :'v'), sha256('%PDF-test'::bytea),
  'the hash is worked out by Postgres');
select throws_ok($$update public.deal_signed_pdfs set sha256 = '\x00'$$, '428C9', null, 'and cannot be set by hand');
select is(app.signed_record(:'v') ->> 'pdf_sha256', encode(sha256('%PDF-test'::bytea), 'hex'), 'the record carries it');

set local role service_role;
select is(public.deal_signed_pdf(sha256('pdf-token'::bytea)), '%PDF-test'::bytea, 'the client gets it by link');
select is((public.deal_view(sha256('pdf-token'::bytea)) ->> 'pdf_ready'), 'true', 'and sees it is ready');
reset role;

set local role authenticated;
select is(public.my_signed_pdf(:'v'), '%PDF-test'::bytea, 'the freelancer gets it');
select throws_ok('select * from public.deal_signed_pdfs', '42501', null, 'not from the table directly');
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000033", "role": "authenticated", "aal": "aal1"}', true);
select is(public.my_signed_pdf(:'v'), null, 'another workspace gets nothing');
reset role;

update public.deal_sends set pdf_status = 'failed' where id = :'v';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000033", "role": "authenticated", "aal": "aal1"}', true);
select null from public.retry_signed_pdf(:'v');
reset role;
select is((select pdf_status from public.deal_sends where id = :'v'), 'pending', 'a failed PDF can be tried again');

select * from finish();
rollback;
