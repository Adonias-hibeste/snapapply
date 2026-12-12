-- The client's view of a deal: sharing saves numbered versions on one link, the page shows the
-- newest, the client picks add-ons, comments and accepts once, and only the server can do so.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(29);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000021', 'ada.client@pgtap.invalid', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000021', 'ben.client@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws_a from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000021' \gset
update public.profiles set display_name = 'Ada Lane' where user_id = 'aaaaaaaa-0000-4000-8000-000000000021';
insert into public.jobs (id, workspace_id, source, title, company) values
  ('aaaaaaaa-2000-4000-8000-000000000021', :'ws_a', 'web_text', 'Booking app', 'Acme');
insert into public.applications (id, workspace_id, job_id, stage, sent_at) values
  ('aaaaaaaa-3000-4000-8000-000000000021', :'ws_a', 'aaaaaaaa-2000-4000-8000-000000000021', 'sent', now());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000021',
  '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');

\set data '{"currency": "USD", "items": [{"id": "i1", "optional": false}, {"id": "a1", "optional": true}, {"id": "a2", "optional": true}]}'
\set docs '{"budget": {"type": "doc", "content": []}}'

select is(
  public.publish_deal('aaaaaaaa-3000-4000-8000-000000000021', 'aaaaaaaa-5000-4000-8000-000000000021',
    sha256('deal-token'::bytea), 'coast', :'data', :'docs'),
  '{"link_id": "aaaaaaaa-5000-4000-8000-000000000021", "n": 1}'::jsonb,
  'sharing makes the deal link and version 1');
select is(
  public.publish_deal('aaaaaaaa-3000-4000-8000-000000000021', 'aaaaaaaa-5000-4000-8000-000000000099',
    sha256('ignored'::bytea), 'plain', :'data', :'docs') ->> 'link_id',
  'aaaaaaaa-5000-4000-8000-000000000021', 'sharing again keeps the same link');
select is((select max(n) from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000021'), 2, 'as version 2');
select is((select scope::text from public.share_links where kind = 'deal' and application_id = 'aaaaaaaa-3000-4000-8000-000000000021'), 'comment', 'a deal link allows comments');
select throws_ok(
  $$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000021', gen_random_uuid(), sha256('x'::bytea), 'plain', '{}', '{"proposal": {}}')$$,
  '22023', null, 'only deal documents');
select throws_ok(
  $$insert into public.deal_sends (workspace_id, application_id, deal_pack_id, share_link_id, n, theme, data, documents) select workspace_id, application_id, deal_pack_id, share_link_id, 9, theme, data, documents from public.deal_sends limit 1$$,
  '42501', null, 'users cannot write versions directly');
select throws_ok($$select public.deal_view(sha256('deal-token'::bytea))$$, '42501', null, 'users cannot read the client view by token');
select throws_ok($$select public.client_accept_deal(sha256('deal-token'::bytea), gen_random_uuid(), 'x', '{}', null)$$, '42501', null, 'users cannot accept for the client');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select is((select count(*)::int from public.deal_sends), 0, 'another workspace sees no versions');
select throws_ok(
  $$select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000021', gen_random_uuid(), sha256('y'::bytea), 'plain', '{}', '{}')$$,
  '42501', null, 'and cannot share this deal');

reset role;
select id as v1 from public.deal_sends where n = 1 and application_id = 'aaaaaaaa-3000-4000-8000-000000000021' \gset
select id as v2 from public.deal_sends where n = 2 and application_id = 'aaaaaaaa-3000-4000-8000-000000000021' \gset
set local role service_role;

select is(
  (select v ->> 'n' || ':' || (v ->> 'theme') || ':' || (v ->> 'name') || ':' || (v ->> 'company')
   from public.deal_view(sha256('deal-token'::bytea)) v),
  '2:plain:Ada Lane:Acme', 'the client sees the newest version, with names');
select is(public.deal_view(sha256('wrong'::bytea)), null, 'an unknown token shows nothing');

select throws_ok(format($$select public.client_set_addons(sha256('deal-token'::bytea), %L, '{a1}')$$, :'v1'),
  '40001', null, 'an older version cannot be changed');
select throws_ok(format($$select public.client_set_addons(sha256('deal-token'::bytea), %L, '{i1}')$$, :'v2'),
  '22023', null, 'only real add-ons can be picked');
select public.client_set_addons(sha256('deal-token'::bytea), :'v2', '{a2}');
select is((select client_addons from public.deal_sends where id = :'v2'), '{a2}'::text[], 'the client picks an add-on');

select ok(public.client_add_comment(sha256('deal-token'::bytea), :'v2', 'budget', ' Mara ', ' Can we pay monthly? ', repeat('c', 32)) is not null,
  'the client comments');
select is((select author_name || '|' || body from public.deal_comments where deal_send_id = :'v2' order by created_at limit 1), 'Mara|Can we pay monthly?', 'trimmed');
select is(public.deal_view(sha256('deal-token'::bytea)) #>> '{comments,0,body}', 'Can we pay monthly?', 'and sees it on the page');
do $$ begin
  for i in 1..29 loop
    perform public.client_add_comment(sha256('deal-token'::bytea),
      (select id from public.deal_sends where n = 2 and application_id = 'aaaaaaaa-3000-4000-8000-000000000021'), null, 'Mara', 'more', null);
  end loop;
end $$;
select throws_ok(format($$select public.client_add_comment(sha256('deal-token'::bytea), %L, null, 'Mara', 'one more', null)$$, :'v2'),
  '54000', null, 'at most 30 comments an hour');

reset role;
select id as first_comment from public.deal_comments where deal_send_id = :'v2' order by created_at, id limit 1 \gset
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok(format($$select public.resolve_deal_comment(%L, true)$$, :'first_comment'),
  'P0002', null, 'another workspace cannot resolve a comment');
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select public.resolve_deal_comment(:'first_comment', true);
select isnt((select resolved_at from public.deal_comments where id = :'first_comment'), null, 'the freelancer resolves a comment');
reset role;
set local role service_role;
select is(public.deal_view(sha256('deal-token'::bytea)) #>> '{comments,0,resolved}', 'true', 'and the client sees it resolved');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select public.resolve_deal_comment(:'first_comment', false);
select is((select resolved_at from public.deal_comments where id = :'first_comment'), null, 'and can reopen it');
reset role;
set local role service_role;

select public.client_accept_deal(sha256('deal-token'::bytea), :'v2', ' Mara Ortiz ', '{a1}', repeat('c', 32));
select is((select accepted_name || ':' || array_to_string(accepted_addons, ',') from public.deal_sends where id = :'v2'),
  'Mara Ortiz:a1', 'the client accepts with their name and add-ons');
select throws_ok(format($$select public.client_accept_deal(sha256('deal-token'::bytea), %L, 'Mara', '{}', null)$$, :'v2'),
  '55000', null, 'only once');
select throws_ok(format($$select public.client_set_addons(sha256('deal-token'::bytea), %L, '{}')$$, :'v2'),
  '55000', null, 'and add-ons are fixed after that');

select public.record_deal_view(sha256('deal-token'::bytea), repeat('d', 32), 0);
select is((select stage::text from public.applications where id = 'aaaaaaaa-3000-4000-8000-000000000021'), 'won',
  'accepting moved it to Won (step 12), and a view does not move it back');

reset role;
update public.share_links set revoked_at = now() where kind = 'deal' and application_id = 'aaaaaaaa-3000-4000-8000-000000000021';
set local role service_role;
select is(public.deal_view(sha256('deal-token'::bytea)), null, 'a link turned off shows nothing');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000021", "role": "authenticated", "aal": "aal1"}', true);
select public.publish_deal('aaaaaaaa-3000-4000-8000-000000000021', 'aaaaaaaa-5000-4000-8000-000000000022',
  sha256('new-token'::bytea), 'plain', :'data', :'docs');
reset role;
set local role service_role;
select is(
  (select (v ->> 'n') || ':' || jsonb_array_length(v -> 'comments') from public.deal_view(sha256('new-token'::bytea)) v),
  '3:0', 'sharing again after that makes a new link, without the old link''s comments');

select * from finish();
rollback;
