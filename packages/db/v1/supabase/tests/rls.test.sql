-- Row-level security: a signed-in user can never read or change another workspace's rows,
-- anonymous visitors can read nothing, and sign-up creates the user's own workspace.
-- Run with `pnpm db:v1:test`. Generated table by table; add a block when a table is added.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(186);

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ada.rls@pgtap.invalid', 'authenticated', 'authenticated', '{"full_name": "Ada Example"}'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'ben.rls@pgtap.invalid', 'authenticated', 'authenticated', '{"full_name": "Ben Example"}');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000001' \gset

-- One row in every table for each workspace, written as the database owner.
insert into public.workspace_flags (workspace_id, flag) values (:'ws_a', 'leads');
insert into public.voice_samples (id, workspace_id, body) values ('aaaaaaaa-0000-4000-8000-000000000001', :'ws_a', 'Sample');
insert into public.voice_profiles (workspace_id) values (:'ws_a');
insert into public.portfolio_items (id, workspace_id, title) values ('aaaaaaaa-0000-4000-8000-000000000002', :'ws_a', 'Project');
insert into public.reviews (id, workspace_id, portfolio_item_id, author_name, body, source_url) values ('aaaaaaaa-0000-4000-8000-000000000003', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000002', 'Client', 'Good work', 'https://example.test/review');
insert into public.brand_kits (workspace_id) values (:'ws_a');
insert into public.jobs (id, workspace_id, source, title) values ('aaaaaaaa-0000-4000-8000-000000000004', :'ws_a', 'web_text', 'Job');
insert into public.job_inputs (id, workspace_id, job_id, kind, text) values ('aaaaaaaa-0000-4000-8000-000000000005', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000004', 'text', 'Post');
insert into public.fit_checks (id, workspace_id, job_id, score, verdict) values ('aaaaaaaa-0000-4000-8000-000000000006', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000004', 80, 'apply');
insert into public.applications (id, workspace_id, job_id) values ('aaaaaaaa-0000-4000-8000-000000000007', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000004');
insert into public.stage_events (id, workspace_id, application_id, to_stage) values ('aaaaaaaa-0000-4000-8000-000000000008', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', 'drafted');
insert into public.drafts (id, workspace_id, application_id, version, kind, channel, content) values ('aaaaaaaa-0000-4000-8000-000000000009', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', 1, 'upwork', 'upwork', '{}');
insert into public.documents (id, workspace_id, application_id, content) values ('aaaaaaaa-0000-4000-8000-000000000020', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', '{"type": "doc", "content": []}');
insert into public.document_versions (workspace_id, document_id, version, source, content) values (:'ws_a', 'aaaaaaaa-0000-4000-8000-000000000020', 1, 'draft', '{"type": "doc", "content": []}');
insert into public.share_links (id, workspace_id, application_id, token_hash) values ('aaaaaaaa-0000-4000-8000-000000000030', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', sha256('link-a'::bytea));
insert into public.views (share_link_id, visitor, workspace_id) values ('aaaaaaaa-0000-4000-8000-000000000030', '00000000000000000000000000000001', :'ws_a');
insert into public.email_sends (workspace_id, application_id, document_id, document_version, to_email, subject, provider) values (:'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000020', 1, 'c@example.test', 'Hi', 'mailpit');
insert into public.notifications (workspace_id, kind, application_id, title) values (:'ws_a', 'draft_ready', 'aaaaaaaa-0000-4000-8000-000000000007', 'Draft ready');
insert into public.followups (id, workspace_id, application_id, sequence, due_at) values ('aaaaaaaa-0000-4000-8000-000000000010', :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007', 1, now());
insert into public.telegram_links (workspace_id, user_id, chat_id, telegram_user_id) values (:'ws_a', 'aaaaaaaa-0000-4000-8000-000000000001', 1, 1);
insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at) values (sha256('a'::bytea), :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000001', now() + interval '1 hour');
insert into public.telegram_messages (chat_id, message_id, workspace_id, application_id) values (1, 1, :'ws_a', 'aaaaaaaa-0000-4000-8000-000000000007');
insert into public.processed_updates (update_id) values (1);
insert into public.ai_runs (workspace_id, task, model, latency_ms, status) values (:'ws_a', 'test', 'test-model', 10, 'ok');
insert into public.audit_events (workspace_id, action) values (:'ws_a', 'test');
insert into public.workspace_flags (workspace_id, flag) values (:'ws_b', 'leads');
insert into public.voice_samples (id, workspace_id, body) values ('bbbbbbbb-0000-4000-8000-000000000001', :'ws_b', 'Sample');
insert into public.voice_profiles (workspace_id) values (:'ws_b');
insert into public.portfolio_items (id, workspace_id, title) values ('bbbbbbbb-0000-4000-8000-000000000002', :'ws_b', 'Project');
insert into public.reviews (id, workspace_id, portfolio_item_id, author_name, body, source_url) values ('bbbbbbbb-0000-4000-8000-000000000003', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000002', 'Client', 'Good work', 'https://example.test/review');
insert into public.brand_kits (workspace_id) values (:'ws_b');
insert into public.jobs (id, workspace_id, source, title) values ('bbbbbbbb-0000-4000-8000-000000000004', :'ws_b', 'web_text', 'Job');
insert into public.job_inputs (id, workspace_id, job_id, kind, text) values ('bbbbbbbb-0000-4000-8000-000000000005', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004', 'text', 'Post');
insert into public.fit_checks (id, workspace_id, job_id, score, verdict) values ('bbbbbbbb-0000-4000-8000-000000000006', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004', 80, 'apply');
insert into public.applications (id, workspace_id, job_id) values ('bbbbbbbb-0000-4000-8000-000000000007', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004');
insert into public.stage_events (id, workspace_id, application_id, to_stage) values ('bbbbbbbb-0000-4000-8000-000000000008', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', 'drafted');
insert into public.drafts (id, workspace_id, application_id, version, kind, channel, content) values ('bbbbbbbb-0000-4000-8000-000000000009', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', 1, 'upwork', 'upwork', '{}');
insert into public.documents (id, workspace_id, application_id, content) values ('bbbbbbbb-0000-4000-8000-000000000020', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', '{"type": "doc", "content": []}');
insert into public.document_versions (workspace_id, document_id, version, source, content) values (:'ws_b', 'bbbbbbbb-0000-4000-8000-000000000020', 1, 'draft', '{"type": "doc", "content": []}');
insert into public.share_links (id, workspace_id, application_id, token_hash) values ('bbbbbbbb-0000-4000-8000-000000000030', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', sha256('link-b'::bytea));
insert into public.views (share_link_id, visitor, workspace_id) values ('bbbbbbbb-0000-4000-8000-000000000030', '00000000000000000000000000000002', :'ws_b');
insert into public.email_sends (workspace_id, application_id, document_id, document_version, to_email, subject, provider) values (:'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000020', 1, 'c@example.test', 'Hi', 'mailpit');
insert into public.notifications (workspace_id, kind, application_id, title) values (:'ws_b', 'draft_ready', 'bbbbbbbb-0000-4000-8000-000000000007', 'Draft ready');
insert into public.followups (id, workspace_id, application_id, sequence, due_at) values ('bbbbbbbb-0000-4000-8000-000000000010', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007', 1, now());
insert into public.telegram_links (workspace_id, user_id, chat_id, telegram_user_id) values (:'ws_b', 'bbbbbbbb-0000-4000-8000-000000000001', 2, 2);
insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at) values (sha256('b'::bytea), :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000001', now() + interval '1 hour');
insert into public.telegram_messages (chat_id, message_id, workspace_id, application_id) values (2, 1, :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007');
insert into public.processed_updates (update_id) values (2);
insert into public.ai_runs (workspace_id, task, model, latency_ms, status) values (:'ws_b', 'test', 'test-model', 10, 'ok');
insert into public.audit_events (workspace_id, action) values (:'ws_b', 'test');

select is_empty(
  $$select table_name::text from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('authenticated', 'anon')
      and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')$$,
  'users hold no TRUNCATE, REFERENCES or TRIGGER on any table');
select is(
  (select array_agg(tablename::text order by tablename) from pg_tables where schemaname = 'public'),
  array['account_deletion_codes', 'account_deletions', 'ai_runs', 'applications', 'audit_events', 'billing_events', 'brand_kits', 'data_exports', 'deal_comments', 'deal_pack_versions', 'deal_packs', 'deal_sends', 'deal_sign_codes', 'deal_signatures', 'deal_signed_pdfs', 'document_versions', 'documents', 'drafts', 'email_sends', 'fit_checks', 'followups', 'job_inputs', 'jobs', 'knowledge_sources', 'members', 'notifications', 'portfolio_items', 'processed_updates', 'profile_facts', 'profiles', 'reviews', 'share_links', 'stage_events', 'subscriptions', 'suggestions', 'telegram_link_tokens', 'telegram_links', 'telegram_messages', 'usage_counters', 'views', 'voice_profiles', 'voice_samples', 'workspace_flags', 'workspace_settings', 'workspaces'],
  'every public table is listed in this test file'
);
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0,
  'row-level security is on for every public table'
);
select is((select count(*)::int from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and role = 'owner'), 1, 'sign-up creates a workspace the user owns');
select is((select count(*)::int from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'sign-up creates a profile');
select is((select display_name from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'Ada Example', 'the profile takes the name from sign-up');
select is((select count(*)::int from public.workspace_settings where workspace_id = :'ws_a'), 1, 'sign-up creates default settings');

-- From here on, act as Ada (workspace A).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select is((select count(*)::int from public.workspaces where id = :'ws_b'), 0, 'workspaces: another workspace is hidden');
select is((select count(*)::int from public.workspaces where id = :'ws_a'), 1, 'workspaces: own workspace is visible');
with u as (update public.workspaces set name = 'taken' where id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'workspaces: cannot rename another workspace') from u;
select is((select count(*)::int from public.members where workspace_id = :'ws_b'), 0, 'members: other members are hidden');
select throws_ok(format('insert into public.members (workspace_id, user_id) values (%L, %L)', :'ws_b', 'aaaaaaaa-0000-4000-8000-000000000001'), '42501', null, 'members: cannot join another workspace');
select throws_ok(format('insert into public.members (workspace_id, user_id) values (%L, %L)', :'ws_a', 'bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'members: cannot add people directly');
select throws_ok(format('update public.members set role = %L where user_id = %L', 'owner', 'bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'members: roles cannot be changed by users');
select is((select count(*)::int from public.profiles where workspace_id = :'ws_b'), 0, 'profiles: other workspace rows are hidden');
select ok((select count(*) from public.profiles where workspace_id = :'ws_a') > 0, 'profiles: own rows are visible');
with u as (update public.profiles set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'profiles: cannot change another workspace') from u;
select throws_ok($$delete from public.profiles$$, '42501', null, 'profiles: users cannot delete rows');
select throws_ok(format('insert into public.profiles (workspace_id, user_id) values (%L, %L)', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'profiles: cannot add rows to another workspace');
select throws_ok(format('update public.profiles set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'profiles: cannot move own rows into another workspace');
select is((select count(*)::int from public.workspace_settings where workspace_id = :'ws_b'), 0, 'workspace_settings: other workspace rows are hidden');
select ok((select count(*) from public.workspace_settings where workspace_id = :'ws_a') > 0, 'workspace_settings: own rows are visible');
with u as (update public.workspace_settings set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'workspace_settings: cannot change another workspace') from u;
select throws_ok($$delete from public.workspace_settings$$, '42501', null, 'workspace_settings: users cannot delete rows');
select throws_ok(format('insert into public.workspace_settings (workspace_id) values (%L)', :'ws_b'), '42501', null, 'workspace_settings: cannot add rows to another workspace');
select throws_ok(format('update public.workspace_settings set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'workspace_settings: cannot move own rows into another workspace');
select is((select count(*)::int from public.workspace_flags where workspace_id = :'ws_b'), 0, 'workspace_flags: other workspace rows are hidden');
select ok((select count(*) from public.workspace_flags where workspace_id = :'ws_a') > 0, 'workspace_flags: own rows are visible');
select throws_ok($$update public.workspace_flags set workspace_id = workspace_id$$, '42501', null, 'workspace_flags: users cannot change rows');
select throws_ok($$delete from public.workspace_flags$$, '42501', null, 'workspace_flags: users cannot delete rows');
select throws_ok(format('insert into public.workspace_flags (workspace_id, flag) values (%L, ''teams'')', :'ws_b'), '42501', null, 'workspace_flags: cannot add rows to another workspace');
select is((select count(*)::int from public.voice_samples where workspace_id = :'ws_b'), 0, 'voice_samples: other workspace rows are hidden');
select ok((select count(*) from public.voice_samples where workspace_id = :'ws_a') > 0, 'voice_samples: own rows are visible');
with u as (update public.voice_samples set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'voice_samples: cannot change another workspace') from u;
with d as (delete from public.voice_samples where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'voice_samples: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.voice_samples (workspace_id, body) values (%L, ''x'')', :'ws_b'), '42501', null, 'voice_samples: cannot add rows to another workspace');
select throws_ok(format('update public.voice_samples set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'voice_samples: cannot move own rows into another workspace');
select is((select count(*)::int from public.voice_profiles where workspace_id = :'ws_b'), 0, 'voice_profiles: other workspace rows are hidden');
select ok((select count(*) from public.voice_profiles where workspace_id = :'ws_a') > 0, 'voice_profiles: own rows are visible');
with u as (update public.voice_profiles set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'voice_profiles: cannot change another workspace') from u;
with d as (delete from public.voice_profiles where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'voice_profiles: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.voice_profiles (workspace_id) values (%L)', :'ws_b'), '42501', null, 'voice_profiles: cannot add rows to another workspace');
select throws_ok(format('update public.voice_profiles set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'voice_profiles: cannot move own rows into another workspace');
select is((select count(*)::int from public.portfolio_items where workspace_id = :'ws_b'), 0, 'portfolio_items: other workspace rows are hidden');
select ok((select count(*) from public.portfolio_items where workspace_id = :'ws_a') > 0, 'portfolio_items: own rows are visible');
with u as (update public.portfolio_items set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'portfolio_items: cannot change another workspace') from u;
with d as (delete from public.portfolio_items where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'portfolio_items: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.portfolio_items (workspace_id, title) values (%L, ''x'')', :'ws_b'), '42501', null, 'portfolio_items: cannot add rows to another workspace');
select throws_ok(format('update public.portfolio_items set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'portfolio_items: cannot move own rows into another workspace');
select is((select count(*)::int from public.reviews where workspace_id = :'ws_b'), 0, 'reviews: other workspace rows are hidden');
select ok((select count(*) from public.reviews where workspace_id = :'ws_a') > 0, 'reviews: own rows are visible');
with u as (update public.reviews set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'reviews: cannot change another workspace') from u;
with d as (delete from public.reviews where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'reviews: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.reviews (workspace_id, author_name, body, source_url) values (%L, ''x'', ''x'', ''https://x.test'')', :'ws_b'), '42501', null, 'reviews: cannot add rows to another workspace');
select throws_ok(format('update public.reviews set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'reviews: cannot move own rows into another workspace');
select is((select count(*)::int from public.brand_kits where workspace_id = :'ws_b'), 0, 'brand_kits: other workspace rows are hidden');
select ok((select count(*) from public.brand_kits where workspace_id = :'ws_a') > 0, 'brand_kits: own rows are visible');
with u as (update public.brand_kits set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'brand_kits: cannot change another workspace') from u;
with d as (delete from public.brand_kits where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'brand_kits: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.brand_kits (workspace_id) values (%L)', :'ws_b'), '42501', null, 'brand_kits: cannot add rows to another workspace');
select throws_ok(format('update public.brand_kits set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'brand_kits: cannot move own rows into another workspace');
select is((select count(*)::int from public.jobs where workspace_id = :'ws_b'), 0, 'jobs: other workspace rows are hidden');
select ok((select count(*) from public.jobs where workspace_id = :'ws_a') > 0, 'jobs: own rows are visible');
with u as (update public.jobs set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'jobs: cannot change another workspace') from u;
with d as (delete from public.jobs where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'jobs: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.jobs (workspace_id, source) values (%L, ''web_text'')', :'ws_b'), '42501', null, 'jobs: cannot add rows to another workspace');
select throws_ok(format('update public.jobs set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'jobs: cannot move own rows into another workspace');
select is((select count(*)::int from public.job_inputs where workspace_id = :'ws_b'), 0, 'job_inputs: other workspace rows are hidden');
select ok((select count(*) from public.job_inputs where workspace_id = :'ws_a') > 0, 'job_inputs: own rows are visible');
with u as (update public.job_inputs set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'job_inputs: cannot change another workspace') from u;
with d as (delete from public.job_inputs where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'job_inputs: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.job_inputs (workspace_id, job_id, kind) values (%L, %L, ''text'')', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004'), '42501', null, 'job_inputs: cannot add rows to another workspace');
select throws_ok(format('update public.job_inputs set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'job_inputs: cannot move own rows into another workspace');
select is((select count(*)::int from public.fit_checks where workspace_id = :'ws_b'), 0, 'fit_checks: other workspace rows are hidden');
select ok((select count(*) from public.fit_checks where workspace_id = :'ws_a') > 0, 'fit_checks: own rows are visible');
select throws_ok(format('update public.fit_checks set score = 1 where workspace_id = %L', :'ws_b'), '42501', null, 'fit_checks: scores are written by the worker only');
with d as (delete from public.fit_checks where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'fit_checks: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.fit_checks (workspace_id, job_id, score, verdict) values (%L, %L, 1, ''skip'')', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004'), '42501', null, 'fit_checks: cannot add rows to another workspace');
select throws_ok(format('update public.fit_checks set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'fit_checks: cannot move own rows into another workspace');
select is((select count(*)::int from public.applications where workspace_id = :'ws_b'), 0, 'applications: other workspace rows are hidden');
select ok((select count(*) from public.applications where workspace_id = :'ws_a') > 0, 'applications: own rows are visible');
with u as (update public.applications set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'applications: cannot change another workspace') from u;
with d as (delete from public.applications where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'applications: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.applications (workspace_id, job_id) values (%L, %L)', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000004'), '42501', null, 'applications: cannot add rows to another workspace');
select throws_ok(format('update public.applications set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'applications: cannot move own rows into another workspace');
select is((select count(*)::int from public.stage_events where workspace_id = :'ws_b'), 0, 'stage_events: other workspace rows are hidden');
select ok((select count(*) from public.stage_events where workspace_id = :'ws_a') > 0, 'stage_events: own rows are visible');
select throws_ok($$update public.stage_events set workspace_id = workspace_id$$, '42501', null, 'stage_events: users cannot change rows');
select throws_ok($$delete from public.stage_events$$, '42501', null, 'stage_events: users cannot delete rows');
select throws_ok(format('insert into public.stage_events (workspace_id, application_id, to_stage) values (%L, %L, ''sent'')', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007'), '42501', null, 'stage_events: cannot add rows to another workspace');
select is((select count(*)::int from public.documents where workspace_id = :'ws_b'), 0, 'documents: other workspace rows are hidden');
select ok((select count(*) from public.documents where workspace_id = :'ws_a') > 0, 'documents: own rows are visible');
select throws_ok($$update public.documents set workspace_id = workspace_id$$, '42501', null, 'documents: users cannot change rows');
select throws_ok($$delete from public.documents$$, '42501', null, 'documents: users cannot delete rows');
select is((select count(*)::int from public.document_versions where workspace_id = :'ws_b'), 0, 'document_versions: other workspace rows are hidden');
select ok((select count(*) from public.document_versions where workspace_id = :'ws_a') > 0, 'document_versions: own rows are visible');
select throws_ok($$update public.document_versions set workspace_id = workspace_id$$, '42501', null, 'document_versions: users cannot change rows');
select throws_ok($$delete from public.document_versions$$, '42501', null, 'document_versions: users cannot delete rows');
select is((select count(*)::int from public.drafts where workspace_id = :'ws_b'), 0, 'drafts: other workspace rows are hidden');
select ok((select count(*) from public.drafts where workspace_id = :'ws_a') > 0, 'drafts: own rows are visible');
select throws_ok($$update public.drafts set workspace_id = workspace_id$$, '42501', null, 'drafts: users cannot change rows');
select throws_ok($$delete from public.drafts$$, '42501', null, 'drafts: users cannot delete rows');
select throws_ok(format('insert into public.drafts (workspace_id, application_id, version, kind, channel, content) values (%L, %L, 9, ''x'', ''x'', ''{}'')', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007'), '42501', null, 'drafts: cannot add rows to another workspace');
select is((select count(*)::int from public.followups where workspace_id = :'ws_b'), 0, 'followups: other workspace rows are hidden');
select ok((select count(*) from public.followups where workspace_id = :'ws_a') > 0, 'followups: own rows are visible');
with u as (update public.followups set workspace_id = workspace_id where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'followups: cannot change another workspace') from u;
with d as (delete from public.followups where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'followups: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.followups (workspace_id, application_id, sequence, due_at) values (%L, %L, 9, now())', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007'), '42501', null, 'followups: cannot add rows to another workspace');
select throws_ok(format('update public.followups set workspace_id = %L where workspace_id = %L', :'ws_b', :'ws_a'), '42501', null, 'followups: cannot move own rows into another workspace');
select is((select count(*)::int from public.telegram_links where workspace_id = :'ws_b'), 0, 'telegram_links: other workspace rows are hidden');
select ok((select count(*) from public.telegram_links where workspace_id = :'ws_a' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001') > 0, 'telegram_links: own rows are visible');
select throws_ok($$update public.telegram_links set workspace_id = workspace_id$$, '42501', null, 'telegram_links: users cannot change rows');
with d as (delete from public.telegram_links where workspace_id = :'ws_b' returning 1)
  select is(count(*)::int, 0, 'telegram_links: cannot delete from another workspace') from d;
select throws_ok(format('insert into public.telegram_links (workspace_id, user_id, chat_id, telegram_user_id) values (%L, %L, 99, 99)', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'telegram_links: cannot add rows to another workspace');
select throws_ok($$select 1 from public.telegram_link_tokens$$, '42501', null, 'telegram_link_tokens: closed to users');
select throws_ok($$update public.telegram_link_tokens set workspace_id = workspace_id$$, '42501', null, 'telegram_link_tokens: users cannot change rows');
select throws_ok($$delete from public.telegram_link_tokens$$, '42501', null, 'telegram_link_tokens: users cannot delete rows');
select throws_ok(format('insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at) values (sha256(''x''::bytea), %L, %L, now())', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000001'), '42501', null, 'telegram_link_tokens: cannot add rows to another workspace');
select is((select count(*)::int from public.telegram_messages where workspace_id = :'ws_b'), 0, 'telegram_messages: other workspace rows are hidden');
select ok((select count(*) from public.telegram_messages where workspace_id = :'ws_a') > 0, 'telegram_messages: own rows are visible');
select throws_ok($$update public.telegram_messages set workspace_id = workspace_id$$, '42501', null, 'telegram_messages: users cannot change rows');
select throws_ok($$delete from public.telegram_messages$$, '42501', null, 'telegram_messages: users cannot delete rows');
select throws_ok(format('insert into public.telegram_messages (chat_id, message_id, workspace_id, application_id) values (99, 99, %L, %L)', :'ws_b', 'bbbbbbbb-0000-4000-8000-000000000007'), '42501', null, 'telegram_messages: cannot add rows to another workspace');
select throws_ok($$select 1 from public.processed_updates$$, '42501', null, 'processed_updates: closed to users');
select throws_ok($$update public.processed_updates set update_id = update_id$$, '42501', null, 'processed_updates: users cannot change rows');
select throws_ok($$delete from public.processed_updates$$, '42501', null, 'processed_updates: users cannot delete rows');
select throws_ok(format('insert into public.processed_updates (update_id) values (99)'), '42501', null, 'processed_updates: cannot add rows to another workspace');
select is((select count(*)::int from public.ai_runs where workspace_id = :'ws_b'), 0, 'ai_runs: other workspace rows are hidden');
select ok((select count(*) from public.ai_runs where workspace_id = :'ws_a') > 0, 'ai_runs: own rows are visible');
select throws_ok($$update public.ai_runs set workspace_id = workspace_id$$, '42501', null, 'ai_runs: users cannot change rows');
select throws_ok($$delete from public.ai_runs$$, '42501', null, 'ai_runs: users cannot delete rows');
select throws_ok(format('insert into public.ai_runs (workspace_id, task, model, latency_ms, status) values (%L, ''x'', ''x'', 1, ''ok'')', :'ws_b'), '42501', null, 'ai_runs: cannot add rows to another workspace');
select is((select count(*)::int from public.audit_events where workspace_id = :'ws_b'), 0, 'audit_events: other workspace rows are hidden');
select ok((select count(*) from public.audit_events where workspace_id = :'ws_a') > 0, 'audit_events: own rows are visible');
select throws_ok($$update public.audit_events set workspace_id = workspace_id$$, '42501', null, 'audit_events: users cannot change rows');
select throws_ok($$delete from public.audit_events$$, '42501', null, 'audit_events: users cannot delete rows');
select throws_ok(format('insert into public.audit_events (workspace_id, action) values (%L, ''forged'')', :'ws_b'), '42501', null, 'audit_events: cannot add rows to another workspace');
select throws_ok(format('insert into public.applications (workspace_id, job_id) values (%L, %L)', :'ws_a', 'bbbbbbbb-0000-4000-8000-000000000004'), '23503', null, 'applications: cannot point at another workspace''s job');
select lives_ok(format('insert into public.jobs (workspace_id, source) values (%L, %L)', :'ws_a', 'web_text'), 'jobs: a member can add a job to their own workspace');
select lives_ok(format('update public.profiles set headline = %L where user_id = %L', 'Flutter developer', 'aaaaaaaa-0000-4000-8000-000000000001'), 'profiles: a user can edit their own profile');
select is((select count(*)::int from public.audit_events where action = 'forged'), 0, 'audit_events: users cannot write history');

select is((select count(*)::int from public.share_links where workspace_id = :'ws_b'), 0, 'share_links: other workspace rows are hidden');
select ok((select count(*) from public.share_links where workspace_id = :'ws_a') > 0, 'share_links: own rows are visible');
select throws_ok($$update public.share_links set workspace_id = workspace_id$$, '42501', null, 'share_links: users cannot change rows');
select throws_ok($$delete from public.share_links$$, '42501', null, 'share_links: users cannot delete rows');
select is((select count(*)::int from public.views where workspace_id = :'ws_b'), 0, 'views: other workspace rows are hidden');
select ok((select count(*) from public.views where workspace_id = :'ws_a') > 0, 'views: own rows are visible');
select throws_ok($$update public.views set workspace_id = workspace_id$$, '42501', null, 'views: users cannot change rows');
select throws_ok($$delete from public.views$$, '42501', null, 'views: users cannot delete rows');

select is((select count(*)::int from public.email_sends where workspace_id = :'ws_b'), 0, 'email_sends: other workspace rows are hidden');
select ok((select count(*) from public.email_sends where workspace_id = :'ws_a') > 0, 'email_sends: own rows are visible');
select throws_ok($$update public.email_sends set workspace_id = workspace_id$$, '42501', null, 'email_sends: users cannot change rows');
select throws_ok($$delete from public.email_sends$$, '42501', null, 'email_sends: users cannot delete rows');

select is((select count(*)::int from public.notifications where workspace_id = :'ws_b'), 0, 'notifications: other workspace rows are hidden');
select ok((select count(*) from public.notifications where workspace_id = :'ws_a') > 0, 'notifications: own rows are visible');
select throws_ok($$update public.notifications set workspace_id = workspace_id$$, '42501', null, 'notifications: users cannot change rows');
select throws_ok($$delete from public.notifications$$, '42501', null, 'notifications: users cannot delete rows');

-- Anonymous visitors.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

select throws_ok('select 1 from public.ai_runs', '42501', null, 'anon: ai_runs is closed');
select throws_ok('select 1 from public.applications', '42501', null, 'anon: applications is closed');
select throws_ok('select 1 from public.audit_events', '42501', null, 'anon: audit_events is closed');
select throws_ok('select 1 from public.brand_kits', '42501', null, 'anon: brand_kits is closed');
select throws_ok('select 1 from public.document_versions', '42501', null, 'anon: document_versions is closed');
select throws_ok('select 1 from public.documents', '42501', null, 'anon: documents is closed');
select throws_ok('select 1 from public.drafts', '42501', null, 'anon: drafts is closed');
select throws_ok('select 1 from public.email_sends', '42501', null, 'anon: email_sends is closed');
select throws_ok('select 1 from public.fit_checks', '42501', null, 'anon: fit_checks is closed');
select throws_ok('select 1 from public.followups', '42501', null, 'anon: followups is closed');
select throws_ok('select 1 from public.job_inputs', '42501', null, 'anon: job_inputs is closed');
select throws_ok('select 1 from public.jobs', '42501', null, 'anon: jobs is closed');
select throws_ok('select 1 from public.members', '42501', null, 'anon: members is closed');
select throws_ok('select 1 from public.notifications', '42501', null, 'anon: notifications is closed');
select throws_ok('select 1 from public.portfolio_items', '42501', null, 'anon: portfolio_items is closed');
select throws_ok('select 1 from public.processed_updates', '42501', null, 'anon: processed_updates is closed');
select throws_ok('select 1 from public.profiles', '42501', null, 'anon: profiles is closed');
select throws_ok('select 1 from public.reviews', '42501', null, 'anon: reviews is closed');
select throws_ok('select 1 from public.share_links', '42501', null, 'anon: share_links is closed');
select throws_ok('select 1 from public.stage_events', '42501', null, 'anon: stage_events is closed');
select throws_ok('select 1 from public.telegram_link_tokens', '42501', null, 'anon: telegram_link_tokens is closed');
select throws_ok('select 1 from public.telegram_links', '42501', null, 'anon: telegram_links is closed');
select throws_ok('select 1 from public.telegram_messages', '42501', null, 'anon: telegram_messages is closed');
select throws_ok('select 1 from public.views', '42501', null, 'anon: views is closed');
select throws_ok('select 1 from public.voice_profiles', '42501', null, 'anon: voice_profiles is closed');
select throws_ok('select 1 from public.voice_samples', '42501', null, 'anon: voice_samples is closed');
select throws_ok('select 1 from public.workspace_flags', '42501', null, 'anon: workspace_flags is closed');
select throws_ok('select 1 from public.workspace_settings', '42501', null, 'anon: workspace_settings is closed');
select throws_ok('select 1 from public.workspaces', '42501', null, 'anon: workspaces is closed');

select * from finish();
rollback;
