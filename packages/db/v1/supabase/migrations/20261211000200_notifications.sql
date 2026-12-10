-- In-app notifications (M4 step 3). The database writes them when something happens, so the web
-- app, the worker and the bot never have to remember to: a proof page opened, a follow-up due,
-- a draft written or failed, a captured job read or failed. Members read them; marking read goes
-- through a function. Old ones are removed after 90 days.

create type public.notification_kind as enum
  ('proof_viewed', 'followup_due', 'draft_ready', 'draft_failed', 'job_read', 'job_failed');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind public.notification_kind not null,
  application_id uuid,
  job_id uuid,
  -- Words only (a job title or company), never a draft or a message.
  title text not null check (char_length(title) <= 200),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (workspace_id, application_id) references public.applications (workspace_id, id) on delete cascade,
  foreign key (workspace_id, job_id) references public.jobs (workspace_id, id) on delete cascade
);
create index notifications_feed_idx on public.notifications (workspace_id, created_at desc);
create index notifications_unread_idx on public.notifications (workspace_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "members read" on public.notifications
  for select to authenticated using (app.is_member(workspace_id));
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;

-- How a job is named in a notification.
create function app.job_name(j public.jobs) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(j.title, ''), nullif(j.company, ''), 'a job'), 160);
$$;

create function app.notify(
  p_workspace_id uuid, p_kind public.notification_kind, p_application_id uuid, p_job_id uuid,
  p_title text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (workspace_id, kind, application_id, job_id, title)
    values (p_workspace_id, p_kind, p_application_id, p_job_id, left(p_title, 200));
$$;

-- A new visitor on a proof page. Later visits by the same visitor are not news.
create function app.notify_proof_viewed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  app_id uuid;
begin
  select s.application_id into app_id from public.share_links s where s.id = new.share_link_id;
  select jb.* into j from public.applications a join public.jobs jb on jb.id = a.job_id
    where a.id = app_id;
  if app_id is not null then
    perform app.notify(new.workspace_id, 'proof_viewed', app_id, null,
      'Proof page opened: ' || app.job_name(j));
  end if;
  return null;
end;
$$;
create trigger views_notify after insert on public.views
  for each row execute function app.notify_proof_viewed();

-- A web draft finished, either way.
create function app.notify_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  what text := case when old.draft_kind = 'followup' then 'Follow-up' else 'Draft' end;
begin
  select * into j from public.jobs where id = new.job_id;
  if new.draft_status = 'done' then
    perform app.notify(new.workspace_id, 'draft_ready', new.id, null,
      what || ' ready: ' || app.job_name(j));
  else
    perform app.notify(new.workspace_id, 'draft_failed', new.id, null,
      what || ' failed: ' || app.job_name(j));
  end if;
  return null;
end;
$$;
create trigger applications_notify_draft after update of draft_status on public.applications
  for each row
  when (new.draft_status in ('done', 'failed') and old.draft_status is distinct from new.draft_status)
  execute function app.notify_draft();

-- A job captured on the web was read, or could not be.
create function app.notify_capture() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.notify(new.workspace_id,
    case when new.capture_status = 'done' then 'job_read' else 'job_failed' end::public.notification_kind,
    null, new.id,
    case when new.capture_status = 'done' then 'Job read, check it: ' else 'Couldn''t read a job: ' end
      || app.job_name(new));
  return null;
end;
$$;
create trigger jobs_notify_capture after update of capture_status on public.jobs
  for each row
  when (new.capture_status in ('done', 'failed') and old.capture_status is distinct from new.capture_status)
  execute function app.notify_capture();

-- A follow-up reminder went out (or is due with nowhere else to go): it shows in the app too.
create or replace function app.mark_followup_prompted(followup_id uuid, seen_due_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  changed int;
  target public.followups;
  j public.jobs;
begin
  update public.followups f
    set status = 'prompted'
    where f.id = followup_id and f.due_at = seen_due_at and f.status in ('scheduled', 'snoozed')
    returning * into target;
  get diagnostics changed = row_count;
  if changed > 0 then
    update public.followups f
      set status = 'cancelled'
      where f.application_id = target.application_id
        and f.sequence < target.sequence
        and f.status in ('scheduled', 'snoozed');
    select jb.* into j from public.applications a join public.jobs jb on jb.id = a.job_id
      where a.id = target.application_id;
    perform app.notify(target.workspace_id, 'followup_due', target.application_id, null,
      'Follow-up due: ' || app.job_name(j));
  end if;
  return changed > 0;
end;
$$;

-- Due reminders: every workspace now, since the app itself is a channel. chat_id and email say
-- where else to send it.
create or replace function app.due_followups(at timestamptz default now(), max_rows integer default 100)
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
    and extract(hour from at at time zone coalesce(p.timezone, 'UTC')) >= 9
  order by a.id, f.sequence desc
  ) latest
  order by latest.due_at
  limit max_rows;
$$;

-- Marks the given notifications read, or all of them when ids is null.
create function public.mark_notifications_read(ids uuid[] default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  changed integer;
begin
  update public.notifications n set read_at = now()
    where n.read_at is null
      and app.is_member(n.workspace_id)
      and (ids is null or n.id = any (ids));
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create function app.delete_old_notifications() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  removed integer;
begin
  delete from public.notifications n where n.created_at < now() - interval '90 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function app.notify(uuid, public.notification_kind, uuid, uuid, text) from public;
revoke all on function app.delete_old_notifications() from public;
revoke all on function app.due_followups(timestamptz, integer) from public;
revoke all on function app.mark_followup_prompted(uuid, timestamptz) from public;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
