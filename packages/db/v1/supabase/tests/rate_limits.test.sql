-- Rate limiter: counts per window, refuses past the rule, keeps users apart, and only lets users
-- touch their own user_* buckets.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);
-- Counters left by local use would collide with the pruning check below (rolled back at the end).
delete from app.rate_counters;

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000081', 'ada.rate@pgtap.invalid', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000082', 'ben.rate@pgtap.invalid', 'authenticated', 'authenticated');

set local role service_role;
select is((select count(*)::int from generate_series(1, 5) where public.rate_limit('signin_email', 'h1')), 5,
  'five sign-in links to one address are allowed');
select is(public.rate_limit('signin_email', 'h1'), false, 'the sixth is refused');
select is(public.rate_limit('signin_email', 'h2'), true, 'another address has its own count');
select throws_ok($$select public.rate_limit('made_up', 'x')$$, '22023', null, 'unknown buckets are refused');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000081", "role": "authenticated"}', true);
select is((select count(*)::int from generate_series(1, 31) where public.my_rate_limit('user_ai')), 30,
  'thirty AI requests a minute per user');
select throws_ok($$select public.my_rate_limit('signin_ip')$$, '22023', null, 'users cannot spend address buckets');
select throws_ok($$select public.rate_limit('signin_email', 'h3')$$, '42501', null, 'users cannot call the server limiter');
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000082", "role": "authenticated"}', true);
select is(public.my_rate_limit('user_ai'), true, 'another user is not affected');
reset role;

update app.rate_counters set window_start = now() - interval '3 hours';
select null from app.prune_rate_counters();
select is((select count(*)::int from app.rate_counters), 0, 'old windows are pruned');

select * from finish();
rollback;
