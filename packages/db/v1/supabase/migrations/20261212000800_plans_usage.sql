-- M6 step 1: plans and monthly usage limits (D76, D77). The database is the one place the limits
-- live: triggers count drafts, job reads and first deal shares as they are asked for, and
-- use_quota() counts the AI calls the web and the bot make themselves. Over the limit, the
-- request is refused with SQLSTATE AV429 ("plan limit: <metric>") before any AI work starts.

create type public.plan_name as enum ('free', 'pro');
create type public.usage_metric as enum ('draft', 'ai_edit', 'job_read', 'deal_share');

-- One row per workspace once it has a plan other than the default; no row means Free. Written
-- by the billing webhook (step 2) with the service key, never by users.
create table public.subscriptions (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  plan public.plan_name not null default 'free',
  status text not null default 'active'
    check (status in ('active', 'trialing', 'past_due', 'paused', 'canceled')),
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
create policy "members read their plan" on public.subscriptions
  for select to authenticated using (app.is_member(workspace_id));

-- Calendar months in UTC: simple to explain and the same for Free and Pro.
create table public.usage_counters (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  metric public.usage_metric not null,
  used integer not null default 0 check (used >= 0),
  primary key (workspace_id, period, metric)
);
alter table public.usage_counters enable row level security;
revoke all on public.usage_counters from anon, authenticated;
grant select on public.usage_counters to authenticated;
create policy "members read their usage" on public.usage_counters
  for select to authenticated using (app.is_member(workspace_id));

create function app.usage_period() returns date
language sql stable set search_path = '' as $$
  select (date_trunc('month', now() at time zone 'utc'))::date;
$$;

-- The plan in force: Pro while the subscription is active (a failed renewal keeps it during
-- Paddle's retries), otherwise Free.
create function app.workspace_plan(p_workspace_id uuid) returns public.plan_name
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select 'pro'::public.plan_name from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.plan = 'pro'
      and s.status in ('active', 'trialing', 'past_due')), 'free');
$$;

-- Monthly limits; null is unlimited. Pro's numbers are fair-use caps.
create function app.plan_limit(p_plan public.plan_name, p_metric public.usage_metric) returns integer
language sql immutable set search_path = '' as $$
  select case p_plan
    when 'free' then case p_metric
      when 'draft' then 10 when 'ai_edit' then 30 when 'job_read' then 15 when 'deal_share' then 1 end
    else case p_metric
      when 'draft' then 300 when 'ai_edit' then 1000 when 'job_read' then 300 else null end
  end;
$$;

-- Counts one use if the workspace is under its limit this month. True when counted. The
-- conditional upsert makes two requests at once unable to pass the limit together.
create function app.use_quota(p_workspace_id uuid, p_metric public.usage_metric) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  lim integer := app.plan_limit(app.workspace_plan(p_workspace_id), p_metric);
  n integer;
begin
  if lim is not null and lim <= 0 then
    return false;
  end if;
  insert into public.usage_counters as u (workspace_id, period, metric, used)
    values (p_workspace_id, app.usage_period(), p_metric, 1)
  on conflict (workspace_id, period, metric) do update set used = u.used + 1
    where lim is null or u.used < lim
  returning used into n;
  return n is not null;
end;
$$;

-- Gives a use back when the work failed (a draft or a read that went wrong).
create function app.release_quota(p_workspace_id uuid, p_metric public.usage_metric) returns void
language sql security definer set search_path = '' as $$
  update public.usage_counters set used = greatest(used - 1, 0)
  where workspace_id = p_workspace_id and period = app.usage_period() and metric = p_metric;
$$;

create function app.require_quota(p_workspace_id uuid, p_metric public.usage_metric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.use_quota(p_workspace_id, p_metric) then
    raise exception 'plan limit: %', p_metric using errcode = 'AV429',
      hint = 'The monthly limit for this plan is used up.';
  end if;
end;
$$;

-- For the web and the bot: count an AI call they are about to make. Members for their own
-- workspace; the bot with the service key.
create function public.use_quota(p_workspace_id uuid, p_metric public.usage_metric) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role' and not app.is_member(p_workspace_id) then
    raise exception 'workspace not found' using errcode = '42501';
  end if;
  return app.use_quota(p_workspace_id, p_metric);
end;
$$;
revoke all on function public.use_quota(uuid, public.usage_metric) from public, anon;
grant execute on function public.use_quota(uuid, public.usage_metric) to authenticated, service_role;

-- The plan, this month's use and limits, for the usage card and the upgrade prompt.
create function public.my_usage(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.plan_name;
begin
  if not app.is_member(p_workspace_id) then
    raise exception 'workspace not found' using errcode = '42501';
  end if;
  p := app.workspace_plan(p_workspace_id);
  return jsonb_build_object(
    'plan', p,
    'resets_at', (app.usage_period() + interval '1 month') at time zone 'utc',
    'esign', p = 'pro',
    'metrics', (
      select jsonb_object_agg(m, jsonb_build_object(
        'used', coalesce((select u.used from public.usage_counters u
          where u.workspace_id = p_workspace_id and u.period = app.usage_period() and u.metric = m), 0),
        'limit', app.plan_limit(p, m)))
      from unnest(enum_range(null::public.usage_metric)) m),
    -- Both plans' limits, for the comparison on the plan card.
    'plans', (
      select jsonb_object_agg(pl, (
        select jsonb_object_agg(m, app.plan_limit(pl, m))
        from unnest(enum_range(null::public.usage_metric)) m))
      from unnest(enum_range(null::public.plan_name)) pl));
end;
$$;
revoke all on function public.my_usage(uuid) from public, anon;
grant execute on function public.my_usage(uuid) to authenticated;

-- Drafts: counted when asked for (web proposals and follow-ups), given back if they fail.
create function app.count_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.draft_status = 'pending'
     and (tg_op = 'INSERT' or old.draft_status is distinct from 'pending') then
    perform app.require_quota(new.workspace_id, 'draft');
  elsif tg_op = 'UPDATE' and new.draft_status = 'failed' and old.draft_status in ('pending', 'drafting') then
    perform app.release_quota(new.workspace_id, 'draft');
  end if;
  return new;
end;
$$;
create trigger applications_count_draft
  before insert or update of draft_status on public.applications
  for each row execute function app.count_draft();

-- Job reads on the web (text, link or screenshots), the same way.
create function app.count_job_read() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.capture_status = 'pending'
     and (tg_op = 'INSERT' or old.capture_status is distinct from 'pending') then
    perform app.require_quota(new.workspace_id, 'job_read');
  elsif tg_op = 'UPDATE' and new.capture_status = 'failed' and old.capture_status in ('pending', 'reading') then
    perform app.release_quota(new.workspace_id, 'job_read');
  end if;
  return new;
end;
$$;
create trigger jobs_count_job_read
  before insert or update of capture_status on public.jobs
  for each row execute function app.count_job_read();

-- Deal shares: the first version of a deal pack counts; sharing it again does not. Contracts
-- are signed online, which is Pro; a version already shared stays signable after a downgrade.
create function app.count_deal_share() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.documents ? 'contract' and app.workspace_plan(new.workspace_id) <> 'pro' then
    raise exception 'plan limit: esign' using errcode = 'AV429',
      hint = 'Sharing a contract to sign online is part of Pro.';
  end if;
  if not exists (select 1 from public.deal_sends d where d.deal_pack_id = new.deal_pack_id) then
    perform app.require_quota(new.workspace_id, 'deal_share');
  end if;
  return new;
end;
$$;
create trigger deal_sends_count_share
  before insert on public.deal_sends
  for each row execute function app.count_deal_share();

revoke all on function app.usage_period() from public;
revoke all on function app.workspace_plan(uuid) from public;
revoke all on function app.plan_limit(public.plan_name, public.usage_metric) from public;
revoke all on function app.use_quota(uuid, public.usage_metric) from public;
revoke all on function app.release_quota(uuid, public.usage_metric) from public;
revoke all on function app.require_quota(uuid, public.usage_metric) from public;
