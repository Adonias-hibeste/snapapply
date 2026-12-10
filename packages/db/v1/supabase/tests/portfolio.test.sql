-- Portfolio: images stay in the workspace folder and are capped; reviews need a real link;
-- matching ranks Ready projects by the job's terms and never shows another workspace's.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000005', 'ada.folio@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000005', 'ben.folio@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000005' \gset
select workspace_id as ws_b from public.members where user_id = 'bbbbbbbb-0000-4000-8000-000000000005' \gset
insert into public.portfolio_items (id, workspace_id, title, key, built, stack, tags, status, position) values
  ('aaaaaaaa-1000-4000-8000-000000000001', :'ws_a', 'SalonBook', 'salonbook', 'A booking app for salons', '{Flutter,Supabase}', '{booking}', 'ready', 1),
  ('aaaaaaaa-1000-4000-8000-000000000002', :'ws_a', 'Shop site', 'shop', 'An online shop', '{Shopify}', '{ecommerce}', 'ready', 0),
  ('aaaaaaaa-1000-4000-8000-000000000003', :'ws_a', 'Draft app', 'draft', 'Flutter booking draft', '{Flutter}', '{}', 'draft', 2),
  ('bbbbbbbb-1000-4000-8000-000000000001', :'ws_b', 'Ben booking', 'ben', 'Flutter booking app', '{Flutter}', '{}', 'ready', 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000005", "role": "authenticated", "aal": "aal1"}', true);

select is(
  (select project_id::text from public.match_projects(:'ws_a', '{Flutter developer, "booking apps"}') limit 1),
  'aaaaaaaa-1000-4000-8000-000000000001', 'the matching project comes first');
select is(
  (select count(*)::int from public.match_projects(:'ws_a', '{Flutter}')), 2,
  'only Ready projects are matched');
select is(
  (select count(*)::int from public.match_projects(:'ws_b', '{Flutter}')), 0,
  'another workspace''s projects never show');
select lives_ok(
  $$select * from public.match_projects('00000000-0000-4000-8000-000000000000', '{"a & (b", "!!"}')$$,
  'odd terms do not break the search');

select lives_ok(
  format($$update public.portfolio_items set image_paths = array[%L] where id = 'aaaaaaaa-1000-4000-8000-000000000001'$$, :'ws_a' || '/p/1.png'),
  'an image in the workspace folder');
select throws_ok(
  format($$update public.portfolio_items set image_paths = array[%L] where id = 'aaaaaaaa-1000-4000-8000-000000000001'$$, :'ws_b' || '/p/1.png'),
  '23514', null, 'not in another workspace folder');
select throws_ok(
  format($$update public.portfolio_items set image_paths = array_fill(%L::text, array[7]) where id = 'aaaaaaaa-1000-4000-8000-000000000001'$$, :'ws_a' || '/p/1.png'),
  '23514', null, 'at most six images');

select lives_ok(
  format($$insert into public.reviews (workspace_id, portfolio_item_id, author_name, body, source_url) values (%L, 'aaaaaaaa-1000-4000-8000-000000000001', 'Sam', 'Great work', 'https://www.upwork.com/freelancers/x')$$, :'ws_a'),
  'a review with its source');
select throws_ok(
  format($$insert into public.reviews (workspace_id, author_name, body, source_url) values (%L, 'Sam', 'Great', 'trust me')$$, :'ws_a'),
  '23514', null, 'a review needs a real link');

select * from finish();
rollback;
