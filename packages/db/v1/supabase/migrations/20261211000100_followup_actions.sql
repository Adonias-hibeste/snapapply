-- Follow-ups you can manage (M4 step 2): mark one sent, move it, add or remove one, ask for a
-- follow-up draft, and get reminders by email as well as Telegram.

-- Which kind of draft the worker should write next. Null means an application (or a reply, when
-- the post was a recruiter's message), as before.
alter table public.applications
  add column draft_kind text check (draft_kind in ('application', 'followup'));

-- Reminders by email to the workspace owner. On for new workspaces; off for those that already
-- get them on Telegram, so nobody starts getting two of each without asking.
alter table public.workspace_settings
  add column reminder_email boolean not null default true;
update public.workspace_settings s set reminder_email = false
  where exists (select 1 from public.telegram_links l where l.workspace_id = s.workspace_id);

-- Open reminders: not yet done, skipped or replaced.
create function app.followup_open(s public.followup_status) returns boolean
language sql immutable set search_path = '' as $$
  select s in ('scheduled', 'snoozed', 'prompted');
$$;

-- The follow-up went out. Earlier reminders still open are settled: this one replaces them.
create function public.mark_followup_sent(followup_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  target public.followups;
begin
  select * into target from public.followups f
    where f.id = followup_id and app.followup_open(f.status);
  if target.id is null then
    raise exception 'follow-up not found' using errcode = 'P0002';
  end if;
  update public.followups f set status = 'sent' where f.id = target.id;
  update public.followups f set status = 'cancelled'
    where f.application_id = target.application_id
      and f.sequence < target.sequence
      and app.followup_open(f.status);
end;
$$;

-- A new date for one reminder. It stays between its neighbours, so the order of reminders is the
-- order of their dates (the worker relies on it), and it must be in the future.
create function public.move_followup(followup_id uuid, due timestamptz)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  target public.followups;
begin
  select * into target from public.followups f
    where f.id = followup_id and app.followup_open(f.status);
  if target.id is null then
    raise exception 'follow-up not found' using errcode = 'P0002';
  end if;
  if due <= now() or due > now() + interval '120 days' then
    raise exception 'pick a date in the next 120 days' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.followups f
    where f.application_id = target.application_id and f.id <> target.id
      and app.followup_open(f.status)
      and ((f.sequence < target.sequence and f.due_at >= due)
        or (f.sequence > target.sequence and f.due_at <= due))
  ) then
    raise exception 'keep reminders in order' using errcode = '22023';
  end if;
  update public.followups f set due_at = due, status = 'scheduled' where f.id = target.id;
end;
$$;

-- One more reminder after the last one, on an application still waiting for an answer.
create function public.add_followup(application_id uuid, due timestamptz)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  app public.applications;
  last_due timestamptz;
  new_id uuid;
begin
  select * into app from public.applications a where a.id = add_followup.application_id;
  if app.id is null then
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  if app.stage not in ('sent', 'viewed') then
    raise exception 'only applications waiting for an answer get reminders' using errcode = '22023';
  end if;
  if due <= now() or due > now() + interval '120 days' then
    raise exception 'pick a date in the next 120 days' using errcode = '22023';
  end if;
  select max(f.due_at) into last_due from public.followups f
    where f.application_id = app.id and app.followup_open(f.status);
  if last_due is not null and due <= last_due then
    raise exception 'keep reminders in order' using errcode = '22023';
  end if;
  if (select count(*) from public.followups f where f.application_id = app.id) >= 10 then
    raise exception 'ten reminders is the most' using errcode = '54000';
  end if;
  insert into public.followups (workspace_id, application_id, sequence, due_at)
    values (app.workspace_id, app.id,
      (select coalesce(max(f.sequence), 0) + 1 from public.followups f where f.application_id = app.id),
      due)
    returning id into new_id;
  return new_id;
end;
$$;

-- Skips a reminder. It stays in the history as cancelled.
create function public.skip_followup(followup_id uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.followups f set status = 'cancelled'
    where f.id = followup_id and app.followup_open(f.status);
  if not found then
    raise exception 'follow-up not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Due reminders now go to a linked Telegram chat, the owner's email, or both. chat_id is null
-- when there is no chat; email is null when email reminders are off.
drop function app.due_followups(timestamptz, integer);
create function app.due_followups(at timestamptz default now(), max_rows integer default 100)
returns table (
  followup_id uuid,
  application_id uuid,
  sequence smallint,
  due_at timestamptz,
  sent_at timestamptz,
  chat_id bigint,
  email text,
  title text,
  company text
)
language sql stable security definer set search_path = '' as $$
  select * from (
  select distinct on (a.id) f.id, a.id, f.sequence, f.due_at, a.sent_at,
    l.chat_id, case when s.reminder_email then u.email::text end, j.title, j.company
  from public.followups f
  join public.applications a on a.id = f.application_id
  join public.jobs j on j.id = a.job_id
  join public.members m on m.workspace_id = f.workspace_id and m.role = 'owner'
  join auth.users u on u.id = m.user_id
  left join public.workspace_settings s on s.workspace_id = f.workspace_id
  left join public.telegram_links l on l.workspace_id = f.workspace_id and l.user_id = m.user_id
  left join public.profiles p on p.workspace_id = f.workspace_id and p.user_id = m.user_id
  where f.status in ('scheduled', 'snoozed')
    and f.due_at <= at
    and a.stage in ('sent', 'viewed')
    and (l.chat_id is not null or coalesce(s.reminder_email, true))
    and extract(hour from at at time zone coalesce(p.timezone, 'UTC')) >= 9
  order by a.id, f.sequence desc
  ) latest
  order by latest.due_at
  limit max_rows;
$$;
revoke all on function app.due_followups(timestamptz, integer) from public;

revoke all on function public.mark_followup_sent(uuid) from public, anon;
revoke all on function public.move_followup(uuid, timestamptz) from public, anon;
revoke all on function public.add_followup(uuid, timestamptz) from public, anon;
revoke all on function public.skip_followup(uuid) from public, anon;
grant execute on function public.mark_followup_sent(uuid) to authenticated;
grant execute on function public.move_followup(uuid, timestamptz) to authenticated;
grant execute on function public.add_followup(uuid, timestamptz) to authenticated;
grant execute on function public.skip_followup(uuid) to authenticated;
