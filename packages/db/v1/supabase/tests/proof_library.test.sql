-- Proof library: each workspace sees only its own facts, projects, sources and suggestions; users
-- cannot mark a source as read or write a suggestion themselves; a project needs "what I built"
-- before it is ready; CV files stay inside the workspace's folder.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.proof@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.proof@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000001' \gset

insert into public.knowledge_sources (id, workspace_id, kind, body, status) values
  ('bbbbbbbb-0500-4000-8000-000000000001', :'ws_b', 'text', 'Ben built things', 'done');
insert into public.profile_facts (workspace_id, key, section, value, status) values
  (:'ws_b', 'skills.go', 'skills', 'Go', 'ready');
insert into public.suggestions (workspace_id, source_id, kind, payload) values
  (:'ws_b', 'bbbbbbbb-0500-4000-8000-000000000001', 'fact', '{"value": "Rust"}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated", "aal": "aal1"}', true);

-- Facts
select lives_ok(
  format($$insert into public.profile_facts (workspace_id, key, section, grouping, value, status)
          values (%L, 'skills.ai.rag', 'skills', 'AI', 'RAG', 'ready')$$, :'ws_a'),
  'a user adds a fact');
select is((select count(*)::int from public.profile_facts), 1, 'and sees only their own');
select throws_ok(
  format($$insert into public.profile_facts (workspace_id, key, section, value) values (%L, 'x', 'skills', 'X')$$, :'ws_b'),
  '42501', null, 'facts cannot be added to another workspace');
select throws_ok(
  format($$insert into public.profile_facts (workspace_id, key, section, value) values (%L, 'skills.ai.rag', 'skills', 'Again')$$, :'ws_a'),
  '23505', null, 'fact keys are unique in a workspace');
select throws_ok(
  format($$insert into public.profile_facts (workspace_id, key, section, value) values (%L, 'Bad Key', 'skills', 'X')$$, :'ws_a'),
  '23514', null, 'fact keys are slugs');

-- Projects
select lives_ok(
  format($$insert into public.portfolio_items (id, workspace_id, title, key) values ('aaaaaaaa-0100-4000-8000-000000000001', %L, 'LeadDesk', 'leaddesk')$$, :'ws_a'),
  'a project starts as a draft');
select throws_ok(
  $$update public.portfolio_items set status = 'ready' where id = 'aaaaaaaa-0100-4000-8000-000000000001'$$,
  '23514', null, 'a project cannot be ready without what was built');
select lives_ok(
  $$update public.portfolio_items set built = 'WhatsApp sales agent', status = 'ready' where id = 'aaaaaaaa-0100-4000-8000-000000000001'$$,
  'with it, it can');

-- Sources
select lives_ok(
  format($$insert into public.knowledge_sources (id, workspace_id, kind, url) values ('aaaaaaaa-0500-4000-8000-000000000001', %L, 'website', 'https://ada.example')$$, :'ws_a'),
  'a user adds a website');
select throws_ok(
  format($$insert into public.knowledge_sources (workspace_id, kind, url, status) values (%L, 'website', 'https://x.example', 'done')$$, :'ws_a'),
  '42501', null, 'a new source must be pending');
select throws_ok(
  format($$insert into public.knowledge_sources (workspace_id, kind) values (%L, 'website')$$, :'ws_a'),
  '23514', null, 'a website source needs its URL');
select throws_ok(
  $$update public.knowledge_sources set body = 'changed' where id = 'aaaaaaaa-0500-4000-8000-000000000001'$$,
  '42501', null, 'users cannot change what a source says');
select is((select count(*)::int from public.knowledge_sources), 1, 'sources of other workspaces are hidden');

-- Suggestions are written by the worker only.
select throws_ok(
  format($$insert into public.suggestions (workspace_id, source_id, kind, payload) values (%L, 'aaaaaaaa-0500-4000-8000-000000000001', 'fact', '{}')$$, :'ws_a'),
  '42501', null, 'users cannot write suggestions');
select is((select count(*)::int from public.suggestions), 0, 'other workspaces'' suggestions are hidden');

-- Storage: CVs live under the workspace id.
select lives_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('knowledge', %L, 'aaaaaaaa-0000-4000-8000-000000000001')$$, :'ws_a' || '/s1/cv.pdf'),
  'a CV can be stored in the user''s workspace folder');
select throws_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('knowledge', %L, 'aaaaaaaa-0000-4000-8000-000000000001')$$, :'ws_b' || '/s1/cv.pdf'),
  '42501', null, 'but not in another workspace''s folder');

reset role;
-- The worker (database owner) moves sources on; re-reading a finished one is allowed for users.
update public.knowledge_sources set status = 'done' where id = 'aaaaaaaa-0500-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated", "aal": "aal1"}', true);
select lives_ok(
  $$update public.knowledge_sources set status = 'pending' where id = 'aaaaaaaa-0500-4000-8000-000000000001'$$,
  'a finished source can be read again');
select is((select status from public.knowledge_sources where id = 'aaaaaaaa-0500-4000-8000-000000000001'), 'pending', 'it is pending again');

set local role anon;
select throws_ok('select count(*) from public.profile_facts', '42501', null, 'visitors who are not signed in cannot read facts');

select * from finish();
rollback;
