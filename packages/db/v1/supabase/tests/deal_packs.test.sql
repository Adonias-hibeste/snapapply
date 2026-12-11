-- Deal packs: start with data and two documents, autosave with history, refuse stale saves,
-- restore, add a contract, and keep other workspaces out.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000009', 'ada.deal@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000009', 'ben.deal@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000009' \gset
insert into public.jobs (id, workspace_id, source) values
  ('aaaaaaaa-2000-4000-8000-000000000009', :'ws_a', 'web_text');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000009', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000009');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "role": "authenticated", "aal": "aal1"}', true);

select is(
  (select version from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000009',
    '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}')),
  1, 'starts the deal pack');
select id as pack from public.deal_packs \gset
select is(
  (select array_agg(kind::text order by kind::text) from public.documents where application_id = 'aaaaaaaa-3000-4000-8000-000000000009'),
  array['budget', 'timeline'], 'with a budget and a timeline document');
select is(
  (select count(*)::int from public.document_versions v join public.documents d on d.id = v.document_id
     where d.application_id = 'aaaaaaaa-3000-4000-8000-000000000009' and v.source = 'template'),
  2, 'each with a first history entry');
select is(
  (select id from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000009', '{"currency": "EUR"}',
    '{"type": "doc", "content": []}', '{"type": "doc", "content": []}')),
  :'pack'::uuid, 'starting again returns the same pack');
select is((select data ->> 'currency' from public.deal_packs), 'USD', 'and changes nothing');
select throws_ok(
  $$insert into public.deal_packs (workspace_id, application_id, data) values ((select workspace_id from public.members limit 1), 'aaaaaaaa-3000-4000-8000-000000000009', '{}')$$,
  '42501', null, 'users cannot write deal packs directly');

select is(public.save_deal_pack(:'pack', 1, 'coast', '{"currency": "GBP"}'), 2, 'a save moves to version 2');
select is(public.save_deal_pack(:'pack', 2, 'coast', '{"currency": "EUR"}'), 3, 'and the next to 3');
select is(
  (select array_agg(source::text || ':' || version order by version) from public.deal_pack_versions where deal_pack_id = :'pack'),
  array['start:1', 'autosave:3'], 'saves within ten minutes share one history entry');
select throws_ok(
  format($$select public.save_deal_pack(%L, 2, 'plain', '{}')$$, :'pack'),
  '40001', null, 'a save from an older version is refused');
select throws_ok(
  format($$select public.save_deal_pack(%L, 3, 'plain', '[1]')$$, :'pack'),
  '23514', null, 'only an object');

select id as first_entry from public.deal_pack_versions where deal_pack_id = :'pack' and source = 'start' \gset
select is(public.restore_deal_pack_version(:'first_entry', 3), 4, 'restoring adds version 4');
select is(
  (select theme::text || ':' || (data ->> 'currency') from public.deal_packs), 'plain:USD',
  'with the old data and theme back');

select public.add_deal_document('aaaaaaaa-3000-4000-8000-000000000009', 'contract',
  '{"type": "doc", "content": [{"type": "heading"}]}') as contract \gset
select is(
  (select kind::text || ':' || version from public.documents where id = :'contract'),
  'contract:1', 'adds a contract');
select is(
  (select source::text from public.document_versions where document_id = :'contract'),
  'template', 'started from a template');
select is(
  public.add_deal_document('aaaaaaaa-3000-4000-8000-000000000009', 'contract', '{"type": "doc", "content": []}'),
  :'contract'::uuid, 'adding again returns the same contract');
select throws_ok(
  $$select public.add_deal_document('aaaaaaaa-3000-4000-8000-000000000009', 'proposal', '{"type": "doc", "content": []}')$$,
  '22023', null, 'only deal documents');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000009", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.deal_pack_versions), 0, 'another workspace sees no history');
select throws_ok(
  format($$select public.save_deal_pack(%L, 4, 'plain', '{}')$$, :'pack'),
  '42501', null, 'and cannot save over it');
select throws_ok(
  $$select public.add_deal_document('aaaaaaaa-3000-4000-8000-000000000009', 'contract', '{"type": "doc", "content": []}')$$,
  '42501', null, 'or add a contract to it');

select * from finish();
rollback;
