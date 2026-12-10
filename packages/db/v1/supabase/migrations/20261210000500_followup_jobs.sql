-- Functions the background worker uses for follow-up reminders. They live in the `app` schema,
-- which the API does not expose, and only the database owner (the worker's connection) can run
-- them.

-- Reminders that are due now, for people with a linked Telegram chat, once it is 9:00 or later
-- where they are. One row per application: if several of its reminders are overdue (the worker
-- was down), only the latest is returned, and prompting it settles the older ones too.
create function app.due_followups(at timestamptz default now(), max_rows integer default 100)
returns table (
  followup_id uuid,
  application_id uuid,
  sequence smallint,
  due_at timestamptz,
  sent_at timestamptz,
  chat_id bigint,
  title text,
  company text
)
language sql stable security definer set search_path = '' as $$
  select * from (
  select distinct on (a.id) f.id, a.id, f.sequence, f.due_at, a.sent_at, l.chat_id, j.title, j.company
  from public.followups f
  join public.applications a on a.id = f.application_id
  join public.jobs j on j.id = a.job_id
  join public.telegram_links l on l.workspace_id = f.workspace_id
  left join public.profiles p on p.workspace_id = l.workspace_id and p.user_id = l.user_id
  where f.status in ('scheduled', 'snoozed')
    and f.due_at <= at
    and a.stage in ('sent', 'viewed')
    and extract(hour from at at time zone coalesce(p.timezone, 'UTC')) >= 9
  order by a.id, f.sequence desc
  ) latest
  order by latest.due_at
  limit max_rows;
$$;

-- Marks a reminder as sent to the user. Older open reminders of the same application are
-- cancelled: this message replaces them.
-- Only if it is still open and still has the due time the worker saw: a snooze in between wins,
-- and a retried job does not send twice.
create function app.mark_followup_prompted(followup_id uuid, seen_due_at timestamptz)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  changed int;
begin
  update public.followups f
    set status = 'prompted'
    where f.id = followup_id and f.due_at = seen_due_at and f.status in ('scheduled', 'snoozed');
  get diagnostics changed = row_count;
  if changed > 0 then
    update public.followups f
      set status = 'cancelled'
      from public.followups target
      where target.id = followup_id
        and f.application_id = target.application_id
        and f.sequence < target.sequence
        and f.status in ('scheduled', 'snoozed');
  end if;
  return changed > 0;
end;
$$;

-- Link tokens are useless a day after they expire.
create function app.delete_expired_link_tokens() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  removed int;
begin
  delete from public.telegram_link_tokens t where t.expires_at < now() - interval '1 day';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function app.due_followups(timestamptz, integer) from public;
revoke all on function app.mark_followup_prompted(uuid, timestamptz) from public;
revoke all on function app.delete_expired_link_tokens() from public;
