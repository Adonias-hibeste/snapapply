-- Account deletion: codes are single use with limited tries, the plan lists what goes, and
-- finishing removes every row of the user's workspace and their sign-in, leaving others alone.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000071', 'ada.del@pgtap.invalid', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000072', 'ben.del@pgtap.invalid', 'authenticated', 'authenticated');
select workspace_id as ws from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000071' \gset
select workspace_id as ws_b from public.members where user_id = 'aaaaaaaa-0000-4000-8000-000000000072' \gset
insert into public.subscriptions (workspace_id, plan, status, paddle_subscription_id)
  values (:'ws', 'pro', 'active', 'sub_01del');
insert into public.jobs (id, workspace_id, source, title) values
  ('aaaaaaaa-2000-4000-8000-000000000071', :'ws', 'web_text', 'Booking app'),
  ('aaaaaaaa-2000-4000-8000-000000000072', :'ws_b', 'web_text', 'Ben''s job');
insert into public.applications (id, workspace_id, job_id, stage, sent_at) values
  ('aaaaaaaa-3000-4000-8000-000000000071', :'ws', 'aaaaaaaa-2000-4000-8000-000000000071', 'sent', now()),
  ('aaaaaaaa-3000-4000-8000-000000000072', :'ws_b', 'aaaaaaaa-2000-4000-8000-000000000072', 'sent', now());

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000071", "role": "authenticated", "aal": "aal1"}', true);
select null from public.start_deal_pack('aaaaaaaa-3000-4000-8000-000000000071', '{"currency": "USD"}', '{"type": "doc", "content": []}', '{"type": "doc", "content": []}');
select null from public.publish_deal('aaaaaaaa-3000-4000-8000-000000000071', gen_random_uuid(), sha256('del-token'::bytea), 'plain', '{}',
  '{"budget": {"type": "doc"}, "contract": {"type": "doc"}}');
select null from public.request_data_export(:'ws');

-- Codes.
select lives_ok($$select public.request_deletion_code(sha256('111111'::bytea))$$, 'a code can be asked for');
select is(public.check_deletion_code(sha256('222222'::bytea)), 'wrong', 'a wrong code is wrong');
select is(public.check_deletion_code(sha256('111111'::bytea)), 'ok', 'the right code works');
select is(public.check_deletion_code(sha256('111111'::bytea)), 'none', 'once');
do $$ begin for i in 1..4 loop perform public.request_deletion_code(sha256('333333'::bytea)); end loop; end $$;
select throws_ok($$select public.request_deletion_code(sha256('444444'::bytea))$$, '54000', null, 'five codes an hour');
select is((select count(*)::int from generate_series(1, 5) where public.check_deletion_code(sha256('999999'::bytea)) = 'wrong'), 5,
  'five wrong tries');
select is(public.check_deletion_code(sha256('333333'::bytea)), 'none', 'and then even the right code is refused');
select throws_ok(format($$select public.finish_account_deletion(%L, 0, false)$$, 'aaaaaaaa-0000-4000-8000-000000000071'),
  '42501', null, 'users cannot run the deletion themselves');
reset role;

set local role service_role;
select client_add_comment from public.client_add_comment(sha256('del-token'::bytea),
  (select id from public.deal_sends where application_id = 'aaaaaaaa-3000-4000-8000-000000000071'), null, 'Mara', 'Looks good', null) \gset
select is((public.account_deletion_plan('aaaaaaaa-0000-4000-8000-000000000071') -> 'workspaces') ->> 0, :'ws',
  'the plan lists their workspace');
select is((public.account_deletion_plan('aaaaaaaa-0000-4000-8000-000000000071') #>> '{subscriptions,0,id}'), 'sub_01del',
  'and the subscription to cancel first');
select is(public.finish_account_deletion('aaaaaaaa-0000-4000-8000-000000000071', 3, true), 1, 'one workspace deleted');
reset role;

select is((select count(*)::int from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000071'), 0, 'the sign-in is gone');
select is((select count(*)::int from public.workspaces where id = :'ws'), 0, 'the workspace is gone');
select set_config('test.ws', :'ws', true);
-- Every table with a workspace_id, checked from the catalogue so new tables are covered too.
create temp table leftovers (n integer);
do $$
declare t text;
begin
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables x on x.table_name = c.table_name and x.table_schema = 'public'
           where c.table_schema = 'public' and c.column_name = 'workspace_id' and x.table_type = 'BASE TABLE'
  loop
    execute format('insert into leftovers select count(*) from public.%I where workspace_id = %L', t,
      current_setting('test.ws'));
  end loop;
end $$;
select is((select sum(n)::int from leftovers), 0, 'no row of theirs is left in any table');
select is((select count(*)::int from public.applications where workspace_id = :'ws_b'), 1, 'other people''s data stays');
select is((select files || ':' || workspaces || ':' || had_subscription from public.account_deletions order by deleted_at desc limit 1),
  '3:1:true', 'a count-only record is kept');

select * from finish();
rollback;
