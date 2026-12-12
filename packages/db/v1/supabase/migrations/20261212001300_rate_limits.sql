-- M7 step 1: one rate limiter for the web app (D84). Fixed windows counted in Postgres, so every
-- server instance shares them and nothing extra is hosted. Limits live here, by bucket; callers
-- only name the bucket. Subjects are the user id, or a keyed hash of an email or IP address made
-- by the server, so the table holds no addresses.

create table app.rate_counters (
  bucket text not null,
  subject text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, subject, window_start)
);
revoke all on app.rate_counters from public, anon, authenticated;

-- (hits allowed, window in seconds) per bucket. user_* buckets are counted per signed-in user.
create function app.rate_rule(p_bucket text, out max_hits integer, out seconds integer)
language sql immutable set search_path = '' as $$
  select r.max_hits, r.seconds from (values
    ('signin_email', 5, 900),     -- sign-in links to one address
    ('signin_ip', 20, 900),       -- sign-in links from one address
    ('public_ip', 60, 60),        -- actions on deal pages from one address
    ('ping_ip', 240, 60),         -- view pings on proof and deal pages from one address
    ('user_ai', 30, 60),          -- AI requests the web server makes, per user
    ('user_import', 20, 3600),    -- library imports, voice builds and fit re-scores (worker AI)
    ('user_email', 30, 3600),     -- emails the user sends to clients
    ('user_capture', 60, 3600)    -- job captures
  ) as r(bucket, max_hits, seconds)
  where r.bucket = p_bucket;
$$;

-- Counts one hit; true while within the limit. Unknown buckets are refused.
create function app.rate_hit(p_bucket text, p_subject text) returns boolean
language plpgsql set search_path = '' as $$
declare
  rule record;
  win timestamptz;
  n integer;
begin
  select * into rule from app.rate_rule(p_bucket);
  if rule.max_hits is null or p_subject is null or length(p_subject) > 128 then
    raise exception 'unknown rate bucket' using errcode = '22023';
  end if;
  win := to_timestamp(floor(extract(epoch from now()) / rule.seconds) * rule.seconds);
  insert into app.rate_counters as c (bucket, subject, window_start)
    values (p_bucket, p_subject, win)
  on conflict (bucket, subject, window_start) do update set hits = c.hits + 1
  returning c.hits into n;
  return n <= rule.max_hits;
end;
$$;

-- Server only: limits by email or address (keyed hashes made by the web server).
create function public.rate_limit(p_bucket text, p_subject text) returns boolean
language sql security definer set search_path = '' as $$
  select app.rate_hit(p_bucket, p_subject);
$$;
revoke all on function public.rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.rate_limit(text, text) to service_role;

-- Signed-in users: their own user_* buckets only.
create function public.my_rate_limit(p_bucket text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'sign in again' using errcode = '42501';
  end if;
  if p_bucket not like 'user\_%' then
    raise exception 'unknown rate bucket' using errcode = '22023';
  end if;
  return app.rate_hit(p_bucket, auth.uid()::text);
end;
$$;
revoke all on function public.my_rate_limit(text) from public, anon;
grant execute on function public.my_rate_limit(text) to authenticated;

-- Old windows are removed by the worker every hour.
create function app.prune_rate_counters() returns integer
language sql set search_path = '' as $$
  with del as (delete from app.rate_counters where window_start < now() - interval '2 hours' returning 1)
  select count(*)::integer from del;
$$;
