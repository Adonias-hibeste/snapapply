-- Plans and usage: Free limits stop drafts, job reads, AI calls and deal shares at the line,
-- failures give a use back, Pro raises the caps, and users cannot change their own plan.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(24);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000041', 'ada.plan@pgtap.invalid', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000042', 'ben.plan@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000041' \gset
select workspace_id as ws_b from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000042' \gset
insert into public.jobs (id, workspace_id, source, title)
  select ('aaaaaaaa-2000-4000-8000-0000000041' || lpad(n::text, 2, '0'))::uuid, :'ws', 'web_text', 'Job ' || n
  from generate_series(1, 12) n;
insert into public.applications (id, workspace_id, job_id)
  select ('aaaaaaaa-3000-4000-8000-0000000041' || lpad(n::text, 2, '0'))::uuid, :'ws',
    ('aaaaaaaa-2000-4000-8000-0000000041' || lpad(n::text, 2, '0'))::uuid
  from generate_series(1, 12) n;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000041", "role": "authenticated", "aal": "aal1"}', true);

select is((public.my_usage(:'ws')) ->> 'plan', 'free', 'a new workspace is on Free');
select is((public.my_usage(:'ws')) #>> '{metrics,draft,limit}', '10', 'with 10 drafts a month');
select is((public.my_usage(:'ws')) ->> 'esign', 'false', 'and no e-sign');

-- Ten drafts are fine, the eleventh is refused before the worker hears of it.
update public.applications set draft_status = 'pending', draft_channel = 'email'
  where id in (select ('aaaaaaaa-3000-4000-8000-0000000041' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 10) n);
select is((public.my_usage(:'ws')) #>> '{metrics,draft,used}', '10', 'ten drafts are counted');
select throws_ok($$update public.applications set draft_status = 'pending', draft_channel = 'email'
  where id = 'aaaaaaaa-3000-4000-8000-000000004111'$$, 'AV429', 'plan limit: draft', 'the eleventh is refused');
select is((select draft_status from public.applications where id = 'aaaaaaaa-3000-4000-8000-000000004111'), null,
  'and nothing is queued');
reset role;
-- The worker fails one: the use comes back.
update public.applications set draft_status = 'failed' where id = 'aaaaaaaa-3000-4000-8000-000000004101';
set local role authenticated;
select is((public.my_usage(:'ws')) #>> '{metrics,draft,used}', '9', 'a failed draft gives its use back');
select lives_ok($$update public.applications set draft_status = 'pending', draft_channel = 'email'
  where id = 'aaaaaaaa-3000-4000-8000-000000004111'$$, 'so another one can be asked for');
select is((select count(*)::int from public.applications where workspace_id = :'ws' and draft_status = 'pending'), 10,
  'ten waiting');

-- AI calls the web makes itself.
select is((select count(*)::int from generate_series(1, 31) where public.use_quota(:'ws', 'ai_edit')), 30,
  '30 AI edits count, the 31st does not');
select throws_ok(format($$select public.use_quota(%L, 'ai_edit')$$, :'ws_b'), '42501', null,
  'nobody can count against another workspace');

-- Job reads: 15, then refused.
select null from generate_series(1, 15) n,
  lateral public.create_job_capture(:'ws', 'web_text', jsonb_build_array(jsonb_build_object('kind', 'text', 'text', 'A post ' || n))) c;
select is((public.my_usage(:'ws')) #>> '{metrics,job_read,used}', '15', 'fifteen reads');
select throws_ok(format($$select public.create_job_capture(%L, 'web_text', '[{"kind": "text", "text": "One more"}]')$$, :'ws'), 'AV429', 'plan limit: job_read',
  'the sixteenth is refused');

-- Deal shares: one deal pack a month, shared as often as needed; no contracts on Free.
select null from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000004101', '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
select null from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000004102', '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
select throws_ok($$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000004101', gen_random_uuid(), sha256('pl-1'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}, "contract": {"type": "doc"}}')$$, 'AV429', 'plan limit: esign', 'contracts to sign need Pro');
select lives_ok($$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000004101', gen_random_uuid(), sha256('pl-1'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}}')$$, 'the first deal shares');
select lives_ok($$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000004101', gen_random_uuid(), sha256('pl-1'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}}')$$, 'and can be shared again');
select throws_ok($$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000004102', gen_random_uuid(), sha256('pl-2'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}}')$$, 'AV429', 'plan limit: deal_share', 'a second deal pack waits for next month');

-- Users cannot give themselves Pro.
select throws_ok(format($$insert into public.subscriptions (workspace_id, plan) values (%L, 'pro')$$, :'ws'), '42501', null,
  'users cannot change their plan');
reset role;

-- Pro (set by billing): higher caps, e-sign, unlimited deals.
insert into public.subscriptions (workspace_id, plan) values (:'ws', 'pro');
set local role authenticated;
select is((public.my_usage(:'ws')) #>> '{metrics,draft,limit}', '300', 'Pro has 300 drafts');
select is((public.my_usage(:'ws')) #> '{metrics,deal_share,limit}', 'null'::jsonb, 'and unlimited deal packs');
select lives_ok($$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000004102', gen_random_uuid(), sha256('pl-2'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}, "contract": {"type": "doc"}}')$$, 'with contracts');
reset role;
update public.subscriptions set status = 'canceled' where workspace_id = :'ws';
set local role authenticated;
select is((public.my_usage(:'ws')) ->> 'plan', 'free', 'a cancelled subscription is Free again');

-- The public pricing reads the same limits the database enforces.
set local role anon;
select is((public.plan_catalog() #>> '{free,draft}')::int, 10, 'anyone can read the Free draft limit');
select is(public.plan_catalog() #> '{pro,deal_share}', 'null'::jsonb, 'Pro deal shares are unlimited');
reset role;

select * from finish();
rollback;
