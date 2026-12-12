-- Billing: only the server writes subscriptions, events are handled once, older events never
-- overwrite newer ones, and the plan follows the status.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000051', 'ada.bill@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000051' \gset

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000051", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok(format($$select public.apply_paddle_subscription(%L, 'sub_1', 'ctm_1', 'active', 'pri_1', 'month', now(), null, now())$$, :'ws'),
  '42501', null, 'users cannot write their subscription');
select throws_ok($$select public.record_billing_event('evt_1', 'subscription.created', now())$$, '42501', null,
  'or record billing events');
reset role;

set local role service_role;
select is(public.record_billing_event('evt_01', 'subscription.created', now()), true, 'a new event is recorded');
select is(public.record_billing_event('evt_01', 'subscription.created', now()), false, 'a repeat delivery is not');
select is(public.apply_paddle_subscription(:'ws', 'sub_01', 'ctm_01', 'active', 'pri_01', 'month',
  now() + interval '1 month', null, '2026-12-12 10:00+00'), 'saved', 'the first checkout saves');
select is(public.apply_paddle_subscription(null, 'sub_01', 'ctm_01', 'past_due', 'pri_01', 'month',
  now() + interval '1 month', null, '2026-12-12 09:00+00'), 'stale', 'an older event is ignored');
select is(public.apply_paddle_subscription(null, 'sub_zz', 'ctm_zz', 'active', 'pri_01', 'month', now(), null, now()),
  'unknown', 'a subscription we never opened is unknown');
reset role;

set local role authenticated;
select is(public.my_usage(:'ws') ->> 'plan', 'pro', 'the workspace is on Pro');
select is(public.my_usage(:'ws') #>> '{billing,interval}', 'month', 'paid monthly');
select is((select count(*)::int from public.audit_events where workspace_id = :'ws' and action = 'billing.plan_changed'), 1,
  'the change is audited');
reset role;

-- Cancelled at the end of the period: Pro until then; then Paddle says canceled.
set local role service_role;
select null from public.apply_paddle_subscription(null, 'sub_01', 'ctm_01', 'active', 'pri_01', 'month',
  now() + interval '1 month', now() + interval '1 month', '2026-12-12 11:00+00');
reset role;
set local role authenticated;
select is(public.my_usage(:'ws') ->> 'plan', 'pro', 'a scheduled cancel keeps Pro until it takes effect');
reset role;
set local role service_role;
select null from public.apply_paddle_subscription(null, 'sub_01', 'ctm_01', 'canceled', 'pri_01', 'month',
  null, null, '2026-12-12 12:00+00');
reset role;
set local role authenticated;
select is(public.my_usage(:'ws') ->> 'plan', 'free', 'canceled is Free');
select is(public.my_usage(:'ws') #>> '{metrics,draft,limit}', '10', 'with Free limits');

select * from finish();
rollback;
