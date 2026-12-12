-- Data export requests: members only, one at a time, three a day, files readable only by the
-- workspace, and the worker's notice.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000061', 'ada.exp@pgtap.invalid', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000062', 'ben.exp@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000061' \gset
select workspace_id as ws_b from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000062' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000061", "role": "authenticated", "aal": "aal1"}', true);
select public.request_data_export(:'ws') as first \gset
select is(public.request_data_export(:'ws'), :'first'::uuid, 'asking again while one waits returns the same export');
select is((select count(*)::int from public.data_exports where workspace_id = :'ws'), 1, 'so there is one request');
select throws_ok(format($$select public.request_data_export(%L)$$, :'ws_b'), '42501', null, 'not for another workspace');
select throws_ok(format($$insert into public.data_exports (workspace_id) values (%L)$$, :'ws'), '42501', null,
  'users cannot write export rows themselves');
reset role;

-- The worker finishes two; the fourth request of the day is refused.
update public.data_exports set status = 'ready', storage_path = :'ws' || '/a.zip' where id = :'first';
insert into public.data_exports (workspace_id, status) values (:'ws', 'failed');
insert into public.data_exports (workspace_id, status) values (:'ws', 'failed');
set local role authenticated;
select throws_ok(format($$select public.request_data_export(%L)$$, :'ws'), '54000', null, 'three a day');
select is((select count(*)::int from public.audit_events where workspace_id = :'ws' and action = 'data.export_requested'), 1,
  'requests are audited');
reset role;

select throws_ok(format($$update public.data_exports set storage_path = 'elsewhere/x.zip' where id = %L$$, :'first'),
  '23514', null, 'the archive must sit in the workspace''s folder');
select lives_ok(format($$select app.notify(%L, 'export_ready', null, null, 'Your data export is ready to download')$$, :'ws'),
  'the worker can post the notice');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000062", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.data_exports where workspace_id = :'ws'), 0, 'others cannot see the exports');
reset role;

select * from finish();
rollback;
