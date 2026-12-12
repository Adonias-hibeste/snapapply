-- M7 step 4: the plans' monthly limits for the public pricing section (D87). The same numbers
-- the database enforces (app.plan_limit), so the home page can never advertise different ones.
-- Nothing private: anyone may read it.
create function public.plan_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(pl, (
    select jsonb_object_agg(m, app.plan_limit(pl, m))
    from unnest(enum_range(null::public.usage_metric)) m))
  from unnest(enum_range(null::public.plan_name)) pl;
$$;
revoke all on function public.plan_catalog() from public;
grant execute on function public.plan_catalog() to anon, authenticated;
