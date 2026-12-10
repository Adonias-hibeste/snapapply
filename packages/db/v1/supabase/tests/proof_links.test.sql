-- Proof links: only Ready projects from your own library, one live link per application, the
-- public page and view recording only with the secret key, and Viewed after the first view.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(22);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000016', 'ada.proof@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000016', 'ben.proof@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000016' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000016' \gset
update public.profiles set display_name = 'Ada Lane', headline = 'Flutter developer'
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000016';
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000016', :'ws_a', 'web_text', 'Booking app', 'Acme');
insert into public.applications (id, workspace_id, job_id, stage, sent_at) values
  ('aaaaaaaa-3000-4000-8000-000000000016', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000016', 'sent', now());
insert into public.portfolio_items (id, workspace_id, title, status, built) values
  ('aaaaaaaa-4000-4000-8000-000000000001', :'ws_a', 'Ready one', 'ready', 'A booking app'),
  ('aaaaaaaa-4000-4000-8000-000000000002', :'ws_a', 'Ready two', 'ready', 'A queue app'),
  ('aaaaaaaa-4000-4000-8000-000000000003', :'ws_a', 'Still a draft', 'draft', '');
insert into public.portfolio_items (id, workspace_id, title, status, built) values
  ('bbbbbbbb-4000-4000-8000-000000000001', :'ws_b', 'Not yours', 'ready', 'Something');
insert into public.reviews (workspace_id, portfolio_item_id, author_name, body, source_url) values
  (:'ws_a', 'aaaaaaaa-4000-4000-8000-000000000002', 'Client', 'Great work', 'https://example.test/r');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000016", "role": "authenticated", "aal": "aal1"}', true);

select throws_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', gen_random_uuid(), sha256('x'::bytea), array['aaaaaaaa-4000-4000-8000-000000000003']::uuid[])$$,
  '22023', null, 'draft projects cannot be shown');
select throws_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', gen_random_uuid(), sha256('x'::bytea), array['bbbbbbbb-4000-4000-8000-000000000001']::uuid[])$$,
  '22023', null, 'another workspace''s projects cannot be shown');
select throws_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', gen_random_uuid(), sha256('x'::bytea), array['aaaaaaaa-4000-4000-8000-000000000001', 'aaaaaaaa-4000-4000-8000-000000000001']::uuid[])$$,
  '22023', null, 'a project cannot be listed twice');
select lives_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', 'aaaaaaaa-5000-4000-8000-000000000001', sha256('first'::bytea), array['aaaaaaaa-4000-4000-8000-000000000002', 'aaaaaaaa-4000-4000-8000-000000000001']::uuid[])$$,
  'makes a link with two Ready projects');
select lives_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', 'aaaaaaaa-5000-4000-8000-000000000002', sha256('second'::bytea), array['aaaaaaaa-4000-4000-8000-000000000002', 'aaaaaaaa-4000-4000-8000-000000000001']::uuid[])$$,
  'a new link replaces it');
select is(
  (select array_agg(id::text order by created_at, id) from public.share_links where revoked_at is null),
  array['aaaaaaaa-5000-4000-8000-000000000002'], 'only the new link is live');
select throws_ok(
  $$insert into public.share_links (workspace_id, application_id, token_hash) values ((select workspace_id from public.members limit 1), 'aaaaaaaa-3000-4000-8000-000000000016', sha256('y'::bytea))$$,
  '42501', null, 'users cannot write links directly');
select throws_ok($$select public.proof_page(sha256('second'::bytea))$$, '42501', null, 'users cannot read pages by token');
select throws_ok($$select public.record_proof_view(sha256('second'::bytea), repeat('a', 32), 0)$$, '42501', null, 'users cannot record views');

select lives_ok(
  $$select public.set_proof_projects('aaaaaaaa-5000-4000-8000-000000000002', array['aaaaaaaa-4000-4000-8000-000000000002', 'aaaaaaaa-4000-4000-8000-000000000001']::uuid[])$$,
  'changes the projects of a live link');
select throws_ok(
  $$select public.set_proof_projects('aaaaaaaa-5000-4000-8000-000000000002', array['aaaaaaaa-4000-4000-8000-000000000003']::uuid[])$$,
  '22023', null, 'still only Ready projects');

-- Another workspace cannot touch the link.
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000016", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok($$select public.revoke_share_link('aaaaaaaa-5000-4000-8000-000000000002')$$, 'P0002', null, 'another workspace cannot turn it off');
select throws_ok(
  $$select public.create_proof_link('aaaaaaaa-3000-4000-8000-000000000016', gen_random_uuid(), sha256('z'::bytea), '{}')$$,
  'P0002', null, 'or make a link for it');

-- The web server, with the secret key.
reset role;
set local role service_role;
select is(
  (select jsonb_path_query_array(public.proof_page(sha256('second'::bytea)), '$.projects[*].title')),
  '["Ready two", "Ready one"]'::jsonb, 'the page shows the chosen projects in order');
select is(
  public.proof_page(sha256('second'::bytea)) #>> '{projects,0,reviews,0,author}', 'Client', 'with their reviews');
select is(public.proof_page(sha256('second'::bytea)) ->> 'name', 'Ada Lane', 'and the owner''s name');
select is(public.proof_page(sha256('first'::bytea)), null, 'a replaced link shows nothing');

select public.record_proof_view(sha256('second'::bytea), repeat('a', 32), 0);
select is(
  (select stage::text from public.applications where id = 'aaaaaaaa-3000-4000-8000-000000000016'),
  'viewed', 'the first view moves a sent application to Viewed');
select is(
  (select source from public.stage_events where application_id = 'aaaaaaaa-3000-4000-8000-000000000016' and to_stage = 'viewed'),
  'client', 'recorded as the client''s doing');
select public.record_proof_view(sha256('second'::bytea), repeat('a', 32), 9999);
select is(
  (select visits || ':' || (seconds <= 6)::text from public.views where visitor = repeat('a', 32)),
  '1:true', 'a ping right after is the same visit and adds at most the time since');
select public.record_proof_view(sha256('first'::bytea), repeat('b', 32), 0);
select is((select count(*)::int from public.views where visitor = repeat('b', 32)), 0, 'a replaced link records nothing');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000016", "role": "authenticated", "aal": "aal1"}', true);
select public.revoke_share_link('aaaaaaaa-5000-4000-8000-000000000002');
reset role;
set local role service_role;
select is(public.proof_page(sha256('second'::bytea)), null, 'a link turned off shows nothing');

select * from finish();
rollback;
