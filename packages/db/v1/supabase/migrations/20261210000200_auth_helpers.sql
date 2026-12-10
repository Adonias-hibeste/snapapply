-- Functions the app calls for account security and Telegram linking. They live in `public` so
-- the API can reach them, run as definer with an empty search_path, and are granted only to the
-- role that needs each one.

-- Telegram linking ------------------------------------------------------------------------------

-- The web server makes a random token, keeps it only long enough to build the t.me link, and
-- stores its SHA-256 hash here for the signed-in user. Older unused tokens are dropped.
create function public.create_telegram_link_token(token_hash bytea)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ws uuid;
  expires timestamptz := now() + interval '10 minutes';
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if octet_length(token_hash) <> 32 then
    raise exception 'token hash must be 32 bytes' using errcode = '22023';
  end if;
  select m.workspace_id into ws from public.members m
    where m.user_id = uid order by m.created_at limit 1;
  delete from public.telegram_link_tokens t where t.user_id = uid and t.used_at is null;
  insert into public.telegram_link_tokens (token_hash, workspace_id, user_id, expires_at)
    values (token_hash, ws, uid, expires);
  return expires;
end;
$$;

-- Called by the bot (secret key) when someone opens the deep link. Returns the workspace when the
-- token was valid, unused and unexpired; null otherwise. A chat links to one account at a time.
create function public.redeem_telegram_link_token(
  token_hash bytea,
  chat_id bigint,
  telegram_user_id bigint
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.telegram_link_tokens;
begin
  update public.telegram_link_tokens lt
    set used_at = now()
    where lt.token_hash = redeem_telegram_link_token.token_hash
      and lt.used_at is null
      and lt.expires_at > now()
    returning * into t;
  if t.token_hash is null then
    return null;
  end if;
  delete from public.telegram_links l
    where l.chat_id = redeem_telegram_link_token.chat_id
       or l.telegram_user_id = redeem_telegram_link_token.telegram_user_id
       or (l.workspace_id = t.workspace_id and l.user_id = t.user_id);
  insert into public.telegram_links (workspace_id, user_id, chat_id, telegram_user_id)
    values (t.workspace_id, t.user_id, chat_id, telegram_user_id);
  insert into public.audit_events (workspace_id, actor_user_id, action, target_type, target_id)
    values (t.workspace_id, t.user_id, 'telegram.linked', 'telegram_chat', chat_id::text);
  return t.workspace_id;
end;
$$;

-- Sessions ------------------------------------------------------------------------------------

-- Lets a user see where they are signed in. Reads Supabase Auth's own sessions table.
create function public.list_my_sessions()
returns table (
  id uuid,
  created_at timestamptz,
  refreshed_at timestamptz,
  user_agent text,
  ip text,
  aal text,
  is_current boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, coalesce(s.refreshed_at::timestamptz, s.updated_at), s.user_agent,
         host(s.ip), s.aal::text,
         s.id::text = (auth.jwt() ->> 'session_id')
  from auth.sessions s
  where s.user_id = auth.uid()
  order by coalesce(s.refreshed_at::timestamptz, s.updated_at) desc nulls last;
$$;

-- Signs one of the user's own sessions out everywhere. Its refresh tokens go with it.
create function public.revoke_my_session(session_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  removed int;
  ws uuid;
begin
  delete from auth.sessions s where s.id = session_id and s.user_id = auth.uid();
  get diagnostics removed = row_count;
  if removed > 0 then
    select m.workspace_id into ws from public.members m
      where m.user_id = auth.uid() order by m.created_at limit 1;
    insert into public.audit_events (workspace_id, actor_user_id, action, target_type, target_id)
      values (ws, auth.uid(), 'session.revoked', 'session', session_id::text);
  end if;
  return removed > 0;
end;
$$;

revoke all on function public.create_telegram_link_token(bytea) from public, anon;
revoke all on function public.redeem_telegram_link_token(bytea, bigint, bigint) from public, anon, authenticated;
revoke all on function public.list_my_sessions() from public, anon;
revoke all on function public.revoke_my_session(uuid) from public, anon;

grant execute on function public.create_telegram_link_token(bytea) to authenticated;
grant execute on function public.redeem_telegram_link_token(bytea, bigint, bigint) to service_role;
grant execute on function public.list_my_sessions() to authenticated;
grant execute on function public.revoke_my_session(uuid) to authenticated;
