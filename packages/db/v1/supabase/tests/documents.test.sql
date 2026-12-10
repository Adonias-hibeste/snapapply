-- Proposal documents: start from a draft, autosave with history, refuse stale saves, restore,
-- and keep other workspaces out.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(17);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000008', 'ada.doc@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000008', 'ben.doc@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000008' \gset
insert into public.jobs (id, workspace_id, source) values
  ('aaaaaaaa-2000-4000-8000-000000000008', :'ws_a', 'web_text');
insert into public.applications (id, workspace_id, job_id) values
  ('aaaaaaaa-3000-4000-8000-000000000008', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000008');
insert into public.drafts (workspace_id, application_id, version, kind, channel, content) values
  (:'ws_a', 'aaaaaaaa-3000-4000-8000-000000000008', 1, 'application', 'email', '{"body": "Hi"}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000008", "role": "authenticated", "aal": "aal1"}', true);

select is(
  (select version from public.start_proposal('aaaaaaaa-3000-4000-8000-000000000008', 1, 'Hello',
    '{"type": "doc", "content": [{"type": "paragraph", "attrs": {"id": "b1"}, "content": [{"type": "text", "text": "Hi"}]}]}')),
  1, 'starts the proposal from draft 1');
select id as doc from public.documents \gset
select throws_ok(
  $$select public.start_proposal('aaaaaaaa-3000-4000-8000-000000000008', 9, null, '{"type": "doc", "content": []}')$$,
  '22023', null, 'only from a draft that exists');
select throws_ok(
  $$insert into public.documents (workspace_id, application_id, content) values ((select workspace_id from public.members limit 1), 'aaaaaaaa-3000-4000-8000-000000000008', '{"type": "doc", "content": []}')$$,
  '42501', null, 'users cannot write documents directly');

select is(public.save_document(:'doc', 1, 'Hello', '{"type": "doc", "content": []}'), 2, 'a save moves to version 2');
select is(public.save_document(:'doc', 2, 'Hello again', '{"type": "doc", "content": []}'), 3, 'and the next to 3');
select is(
  (select array_agg(source::text || ':' || version order by version) from public.document_versions where document_id = :'doc'),
  array['draft:1', 'autosave:3'], 'saves within ten minutes share one history entry');
select throws_ok(
  format($$select public.save_document(%L, 2, 'stale', '{"type": "doc", "content": []}')$$, :'doc'),
  '40001', null, 'a save from an older version is refused');
select throws_ok(
  format($$select public.save_document(%L, 3, null, '{"type": "paragraph"}')$$, :'doc'),
  '23514', null, 'only ProseMirror documents');

select id as first_entry from public.document_versions where document_id = :'doc' and source = 'draft' \gset
select is(public.restore_document_version(:'first_entry', 3), 4, 'restoring adds version 4');
select is(
  (select subject from public.documents where id = :'doc'), 'Hello', 'with the old text back');
select is(
  (select count(*)::int from public.document_versions where document_id = :'doc'), 3,
  'and keeps the history before it');
select is(public.save_document(:'doc', 4, 'After restore', '{"type": "doc", "content": []}'), 5,
  'an edit after a restore starts a new entry');

select is(public.save_ai_edit(:'doc', 5, 'After restore', '{"type": "doc", "content": []}', 'Shorter, 2 of 3 changes'), 6,
  'an accepted AI edit is saved at once');
select is(
  (select source::text || ':' || label from public.document_versions where document_id = :'doc' order by version desc limit 1),
  'ai_edit:Shorter, 2 of 3 changes', 'as its own labelled entry');
select is(public.save_document(:'doc', 6, 'Typed after', '{"type": "doc", "content": []}'), 7, 'typing after it saves');
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000008", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.document_versions), 0, 'another workspace sees no history');
select throws_ok(
  format($$select public.save_document(%L, 7, 'mine now', '{"type": "doc", "content": []}')$$, :'doc'),
  '42501', null, 'and cannot save over it');

select * from finish();
rollback;
