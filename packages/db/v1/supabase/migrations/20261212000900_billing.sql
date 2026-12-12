-- M6 step 2: Paddle (sandbox) subscriptions (ADR 0008, D78). Paddle is the record; this keeps a
-- copy of what the plan check needs, written only by the server with the service key: from
-- signed webhooks, and from a check right after checkout so the plan changes at once.

alter table public.subscriptions
  add column paddle_customer_id text check (paddle_customer_id ~ '^ctm_[a-z0-9]+$'),
  add column paddle_subscription_id text unique check (paddle_subscription_id ~ '^sub_[a-z0-9]+$'),
  add column price_id text check (price_id ~ '^pri_[a-z0-9]+$'),
  add column billing_interval text check (billing_interval in ('month', 'year')),
  -- When a cancellation the user asked for takes effect; Pro until then.
  add column cancel_at timestamptz,
  -- Paddle's updated_at for the copy we hold: an older event never overwrites a newer one.
  add column paddle_updated_at timestamptz;

-- Webhook deliveries already handled (Paddle delivers at least once). Ids and types only.
create table public.billing_events (
  event_id text primary key check (event_id ~ '^evt_[a-z0-9]+$'),
  event_type text not null check (char_length(event_type) <= 80),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;

-- True the first time an event id is seen.
create function public.record_billing_event(p_event_id text, p_event_type text, p_occurred_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.billing_events (event_id, event_type, occurred_at)
    values (p_event_id, p_event_type, p_occurred_at)
  on conflict (event_id) do nothing;
  return found;
end;
$$;
revoke all on function public.record_billing_event(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_billing_event(text, text, timestamptz) to service_role;

-- Saves Paddle's subscription for a workspace. The workspace comes from the subscription's
-- custom data (set by our server when it opened the checkout) or, for later events, from the
-- subscription id we already hold. Returns 'saved', 'stale' (older than our copy) or
-- 'unknown' (no such workspace).
create function public.apply_paddle_subscription(
  p_workspace_id uuid,
  p_subscription_id text,
  p_customer_id text,
  p_status text,
  p_price_id text,
  p_interval text,
  p_period_end timestamptz,
  p_cancel_at timestamptz,
  p_updated_at timestamptz
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := p_workspace_id;
  cur public.subscriptions;
  before_plan public.plan_name;
begin
  if ws is null then
    select s.workspace_id into ws from public.subscriptions s where s.paddle_subscription_id = p_subscription_id;
  end if;
  if ws is null or not exists (select 1 from public.workspaces w where w.id = ws) then
    return 'unknown';
  end if;
  select * into cur from public.subscriptions s where s.workspace_id = ws for update;
  -- A workspace's own subscription only; a different one replaces it only if newer.
  if cur.paddle_updated_at is not null and cur.paddle_updated_at > p_updated_at then
    return 'stale';
  end if;
  before_plan := app.workspace_plan(ws);
  insert into public.subscriptions as s (workspace_id, plan, status, current_period_end,
      paddle_customer_id, paddle_subscription_id, price_id, billing_interval, cancel_at,
      paddle_updated_at, updated_at)
    values (ws, 'pro', p_status, p_period_end, p_customer_id, p_subscription_id, p_price_id,
      p_interval, p_cancel_at, p_updated_at, now())
  on conflict (workspace_id) do update set
    plan = 'pro', status = excluded.status, current_period_end = excluded.current_period_end,
    paddle_customer_id = excluded.paddle_customer_id,
    paddle_subscription_id = excluded.paddle_subscription_id, price_id = excluded.price_id,
    billing_interval = excluded.billing_interval, cancel_at = excluded.cancel_at,
    paddle_updated_at = excluded.paddle_updated_at, updated_at = now();
  if app.workspace_plan(ws) <> before_plan then
    insert into public.audit_events (workspace_id, action, target_type, target_id, data)
      values (ws, 'billing.plan_changed', 'subscription', p_subscription_id,
        jsonb_build_object('from', before_plan, 'to', app.workspace_plan(ws), 'status', p_status));
  end if;
  return 'saved';
end;
$$;
revoke all on function public.apply_paddle_subscription(uuid, text, text, text, text, text, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_paddle_subscription(uuid, text, text, text, text, text, timestamptz, timestamptz, timestamptz)
  to service_role;

-- What the plan card shows about billing (no ids).
create or replace function public.my_usage(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.plan_name;
  s public.subscriptions;
begin
  if not app.is_member(p_workspace_id) then
    raise exception 'workspace not found' using errcode = '42501';
  end if;
  p := app.workspace_plan(p_workspace_id);
  select * into s from public.subscriptions x where x.workspace_id = p_workspace_id;
  return jsonb_build_object(
    'plan', p,
    'resets_at', (app.usage_period() + interval '1 month') at time zone 'utc',
    'esign', p = 'pro',
    'billing', case when s.paddle_subscription_id is null then null else jsonb_build_object(
      'status', s.status, 'interval', s.billing_interval, 'period_end', s.current_period_end,
      'cancel_at', s.cancel_at) end,
    'metrics', (
      select jsonb_object_agg(m, jsonb_build_object(
        'used', coalesce((select u.used from public.usage_counters u
          where u.workspace_id = p_workspace_id and u.period = app.usage_period() and u.metric = m), 0),
        'limit', app.plan_limit(p, m)))
      from unnest(enum_range(null::public.usage_metric)) m),
    'plans', (
      select jsonb_object_agg(pl, (
        select jsonb_object_agg(m, app.plan_limit(pl, m))
        from unnest(enum_range(null::public.usage_metric)) m))
      from unnest(enum_range(null::public.plan_name)) pl));
end;
$$;
