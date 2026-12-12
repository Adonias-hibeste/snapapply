-- M5 step 12: deal events notify the freelancer and move the stage (D75). Written by triggers,
-- so whichever path records an event (the client page, the worker, a test) also tells the user.
--
-- Events and what they do:
--   viewed     a new visitor on the deal link: notify; Sent moves to Viewed (record_deal_view)
--   commented  notify; Sent or Viewed moves to Replied (the client answered)
--   add-ons    the client changed their picks: notify
--   accepted   a version without a contract: notify; moves to Won
--   signed     the client signed: notify ("your signature is next" if you haven't);
--              both signed: notify; moves to Won
--   expired    the link's end date passed before the client agreed: notify (no stage move,
--              the user decides)
-- A Lost application is never moved by the client; the user decides. Comments and add-on
-- changes are grouped: one unread notice per application an hour.

-- How the client moved an application. Same rules as set_application_stage for reminders.
create function app.client_move(p_application_id uuid, p_to public.application_stage,
  p_from public.application_stage[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.applications;
begin
  select * into a from public.applications x where x.id = p_application_id for update;
  if a.id is null or not (a.stage = any (p_from)) then
    return;
  end if;
  update public.applications set stage = p_to, sent_at = coalesce(sent_at, now()) where id = a.id;
  insert into public.stage_events (workspace_id, application_id, from_stage, to_stage, source)
    values (a.workspace_id, a.id, a.stage, p_to, 'client');
  -- An answer or an outcome ends the reminders.
  update public.followups f set status = 'cancelled'
    where f.application_id = a.id and f.status in ('scheduled', 'snoozed', 'prompted');
end;
$$;

-- A notice for a deal event, unless the same kind is already unread for this application from
-- the last hour (comments and add-on changes come in bursts).
create function app.notify_deal(p_application_id uuid, p_kind public.notification_kind,
  p_prefix text, p_group boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.applications;
  j public.jobs;
begin
  select * into a from public.applications x where x.id = p_application_id;
  if a.id is null then
    return;
  end if;
  if p_group and exists (
    select 1 from public.notifications n
    where n.application_id = a.id and n.kind = p_kind and n.read_at is null
      and n.created_at > now() - interval '1 hour') then
    return;
  end if;
  select * into j from public.jobs where id = a.job_id;
  perform app.notify(a.workspace_id, p_kind, a.id, null, p_prefix || app.job_name(j));
end;
$$;

-- A new visitor: the proof page and the deal page are both share links; say which.
create or replace function app.notify_proof_viewed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
begin
  select * into link from public.share_links s where s.id = new.share_link_id;
  if link.id is null then
    return null;
  end if;
  if link.kind = 'deal' then
    perform app.notify_deal(link.application_id, 'deal_viewed', 'Client opened the deal: ');
  else
    perform app.notify_deal(link.application_id, 'proof_viewed', 'Proof page opened: ');
  end if;
  return null;
end;
$$;

create function app.on_deal_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  app_id uuid;
begin
  select s.application_id into app_id from public.deal_sends s where s.id = new.deal_send_id;
  perform app.notify_deal(app_id, 'deal_commented', 'Client comment on the deal: ', true);
  perform app.client_move(app_id, 'replied', array['sent', 'viewed']::public.application_stage[]);
  return null;
end;
$$;
create trigger deal_comments_event after insert on public.deal_comments
  for each row execute function app.on_deal_comment();

create function app.on_deal_send_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  open_stages constant public.application_stage[] :=
    array['drafted', 'sent', 'viewed', 'replied', 'interview']::public.application_stage[];
begin
  -- Add-on picks changed by the client before agreeing.
  if new.client_addons is distinct from old.client_addons and new.accepted_at is null
     and new.frozen_at is null then
    perform app.notify_deal(new.application_id, 'deal_addons', 'Client changed the add-ons: ', true);
  end if;
  -- Accepted without a contract (with one, signing is the acceptance).
  if old.accepted_at is null and new.accepted_at is not null and not new.documents ? 'contract' then
    perform app.notify_deal(new.application_id, 'deal_accepted', 'Deal accepted: ');
    perform app.client_move(new.application_id, 'won', open_stages);
  end if;
  if old.completed_at is null and new.completed_at is not null then
    perform app.notify_deal(new.application_id, 'deal_signed', 'Signed by both: ');
    perform app.client_move(new.application_id, 'won', open_stages);
  end if;
  return null;
end;
$$;
create trigger deal_sends_event after update on public.deal_sends
  for each row execute function app.on_deal_send_change();

-- The client signed. When the freelancer hasn't yet, the notice says it is their turn; when
-- they have, "Signed by both" follows from completed_at instead.
create function app.on_deal_signature() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  app_id uuid;
begin
  if new.party <> 'client' or exists (
    select 1 from public.deal_signatures s
    where s.deal_send_id = new.deal_send_id and s.party = 'freelancer') then
    return null;
  end if;
  select s.application_id into app_id from public.deal_sends s where s.id = new.deal_send_id;
  perform app.notify_deal(app_id, 'deal_signed', 'Client signed, your signature is next: ');
  return null;
end;
$$;
create trigger deal_signatures_event after insert on public.deal_signatures
  for each row execute function app.on_deal_signature();

-- An end date on the deal link (null for none). After it the link stops working.
alter table public.share_links add column expiry_notified_at timestamptz;

create function public.set_deal_link_expiry(p_application_id uuid, p_expires_at timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
begin
  select * into link from public.share_links s
    where s.application_id = p_application_id and s.kind = 'deal' and s.revoked_at is null;
  if link.id is null or not app.is_member(link.workspace_id) then
    raise exception 'link not found' using errcode = '42501';
  end if;
  if p_expires_at is not null
     and (p_expires_at <= now() or p_expires_at > now() + interval '1 year') then
    raise exception 'pick a date in the next year' using errcode = '22023';
  end if;
  update public.share_links set expires_at = p_expires_at, expiry_notified_at = null
    where id = link.id;
end;
$$;
revoke all on function public.set_deal_link_expiry(uuid, timestamptz) from public, anon;
grant execute on function public.set_deal_link_expiry(uuid, timestamptz) to authenticated;

-- Run by the worker: deal links whose end date passed before the client agreed, told once.
create function app.notify_expired_deal_links() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  link public.share_links;
  told integer := 0;
begin
  for link in
    update public.share_links s set expiry_notified_at = now()
    where s.kind = 'deal' and s.revoked_at is null and s.expiry_notified_at is null
      and s.expires_at is not null and s.expires_at <= now()
    returning s.*
  loop
    -- Agreed already (accepted or signed by both): the end date doesn't matter any more.
    continue when exists (
      select 1 from public.deal_sends d
      where d.share_link_id = link.id
        and (d.completed_at is not null or (d.accepted_at is not null and not d.documents ? 'contract')));
    perform app.notify_deal(link.application_id, 'deal_expired', 'Deal link expired unanswered: ');
    insert into public.audit_events (workspace_id, action, target_type, target_id)
      values (link.workspace_id, 'deal.link_expired', 'share_link', link.id::text);
    told := told + 1;
  end loop;
  return told;
end;
$$;

revoke all on function app.client_move(uuid, public.application_stage, public.application_stage[]) from public;
revoke all on function app.notify_deal(uuid, public.notification_kind, text, boolean) from public;
revoke all on function app.notify_expired_deal_links() from public;
