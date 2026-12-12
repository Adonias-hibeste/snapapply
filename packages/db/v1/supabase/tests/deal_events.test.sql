-- Deal events: each notifies the freelancer, comments and add-ons are grouped, and the stage
-- follows the client (Viewed, Replied, Won) but never leaves Lost. Expired links are told once.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(18);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000034', 'ada.ev@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000034' \gset
-- Contracts are signed online on Pro (M6).
insert into public.subscriptions (workspace_id, plan) values (:'ws', 'pro');
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000034', :'ws', 'web_text', 'Booking app', 'Acme'),
  ('aaaaaaaa-2100-4000-8000-000000000034', :'ws', 'web_text', 'Shop site', 'Bolt');
insert into public.applications (id, workspace_id, job_id, stage, sent_at, lost_reason) values
  ('aaaaaaaa-3000-4000-8000-000000000034', :'ws', 'aaaaaaaa-2000-4000-8000-000000000034', 'sent', now(), null),
  ('aaaaaaaa-3100-4000-8000-000000000034', :'ws', 'aaaaaaaa-2100-4000-8000-000000000034', 'lost', now(), 'went quiet');
insert into public.followups (workspace_id, application_id, sequence, due_at)
  values (:'ws', 'aaaaaaaa-3000-4000-8000-000000000034', 1, now() + interval '2 days');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000034", "role": "authenticated", "aal": "aal1"}', true);
select null from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000034', '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
select null from public.start_deal_pack('aaaaaaaa-3100-4000-8000-000000000034', '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
\set data '{"currency": "USD", "items": [{"id": "i1"}, {"id": "a1", "optional": true, "selected": false}]}'
select null from public.publish_deal('aaaaaaaa-3000-4000-8000-000000000034', gen_random_uuid(), sha256('ev-token'::bytea), 'plain', :'data',
  '{"budget": {"type": "doc"}}');
select null from public.publish_deal('aaaaaaaa-3100-4000-8000-000000000034', gen_random_uuid(), sha256('ev-lost'::bytea), 'plain', :'data',
  '{"budget": {"type": "doc"}}');
reset role;
select id as v from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000034' \gset
select id as lost from public.deal_sends where application_id = 'aaaaaaaa-3100-4000-8000-000000000034' \gset
\set a '''aaaaaaaa-3000-4000-8000-000000000034'''
\set kinds 'select string_agg(kind::text, '','' order by created_at, kind::text) from public.notifications where application_id = '

set local role service_role;
select null from public.record_deal_view(sha256('ev-token'::bytea), repeat('a', 32), 0);
reset role;
select is((select stage::text from public.applications where id = :a), 'viewed', 'a view moves Sent to Viewed');
select is((:kinds :a), 'deal_viewed', 'and says the client opened the deal');
select is((select title from public.notifications where application_id = :a), 'Client opened the deal: Booking app', 'by name');

set local role service_role;
select null from public.client_add_comment(sha256('ev-token'::bytea), :'v', null, 'Mara', 'Can we start sooner?', null);
select null from public.client_add_comment(sha256('ev-token'::bytea), :'v', null, 'Mara', 'And pay monthly?', null);
reset role;
select is((select stage::text from public.applications where id = :a), 'replied', 'a comment is a reply');
select is((select count(*)::int from public.notifications where application_id = :a and kind = 'deal_commented'), 1,
  'two comments in a row make one notice');
select is((select status::text from public.followups where application_id = :a), 'cancelled', 'and reminders stop');
select is((select source from public.stage_events where application_id = :a order by at desc, to_stage desc limit 1), 'client',
  'the stage history says the client moved it');

set local role service_role;
select null from public.client_set_addons(sha256('ev-token'::bytea), :'v', '{a1}');
select null from public.client_set_addons(sha256('ev-token'::bytea), :'v', '{}');
reset role;
select is((select count(*)::int from public.notifications where application_id = :a and kind = 'deal_addons'), 1,
  'add-on changes are grouped too');
update public.notifications set read_at = now() where application_id = :a;
set local role service_role;
select null from public.client_set_addons(sha256('ev-token'::bytea), :'v', '{a1}');
reset role;
select is((select count(*)::int from public.notifications where application_id = :a and kind = 'deal_addons'), 2,
  'once read, the next change is news again');

set local role service_role;
select null from public.client_accept_deal(sha256('ev-token'::bytea), :'v', 'Mara', '{a1}', null);
select null from public.client_accept_deal(sha256('ev-lost'::bytea), :'lost', 'Ben', '{}', null);
reset role;
select is((select stage::text from public.applications where id = :a), 'won', 'accepting moves it to Won');
select is((select count(*)::int from public.notifications where application_id = :a and kind = 'deal_accepted'), 1, 'with a notice');
select is((select stage::text from public.applications where id = 'aaaaaaaa-3100-4000-8000-000000000034'), 'lost',
  'a Lost application stays Lost: the user decides');
select is((select count(*)::int from public.notifications where application_id = 'aaaaaaaa-3100-4000-8000-000000000034' and kind = 'deal_accepted'),
  1, 'but they are told');

-- The link's end date.
set local role authenticated;
select throws_ok($$select public.set_deal_link_expiry('aaaaaaaa-3000-4000-8000-000000000034', now() - interval '1 day')$$,
  '22023', null, 'an end date must be in the future');
select lives_ok($$select public.set_deal_link_expiry('aaaaaaaa-3100-4000-8000-000000000034', now() + interval '3 days')$$,
  'the user can set one');
reset role;
-- A Lost deal accepted already: no expiry notice. Make one that was never answered.
update public.deal_sends set accepted_at = null, accepted_name = null where id = :'lost';
update public.share_links set expires_at = now() - interval '1 minute'
  where application_id = 'aaaaaaaa-3100-4000-8000-000000000034' and kind = 'deal';
select is(app.notify_expired_deal_links() >= 1, true, 'a passed end date is found');
select is((select count(*)::int from public.notifications where application_id = 'aaaaaaaa-3100-4000-8000-000000000034' and kind = 'deal_expired'),
  1, 'and told');
select is((select count(*)::int from public.notifications where kind = 'deal_expired'
  and application_id = 'aaaaaaaa-3100-4000-8000-000000000034' and app.notify_expired_deal_links() >= 0), 1, 'only once');

select * from finish();
rollback;
