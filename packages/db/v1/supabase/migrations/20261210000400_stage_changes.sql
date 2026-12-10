-- Stage changes and follow-up snoozing as single database calls, so the application, its stage
-- history and its follow-ups never disagree. Both run as the caller (security invoker): row-level
-- security decides what they may touch, exactly as for a direct query.

create function public.set_application_stage(
  application_id uuid,
  stage public.application_stage,
  lost_reason text default null
) returns void
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  app public.applications;
  days smallint[];
  sent timestamptz;
begin
  select * into app from public.applications a where a.id = set_application_stage.application_id;
  if app.id is null then
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  if stage = 'lost' and coalesce(trim(lost_reason), '') = '' then
    raise exception 'a lost application needs a reason' using errcode = '22023';
  end if;
  if app.stage = stage and (stage <> 'lost' or app.lost_reason = lost_reason) then
    return;
  end if;

  sent := case when stage = 'drafted' then null else coalesce(app.sent_at, case when stage = 'sent' then now() end) end;
  update public.applications a
    set stage = set_application_stage.stage,
        lost_reason = case when set_application_stage.stage = 'lost' then set_application_stage.lost_reason end,
        sent_at = sent
    where a.id = app.id;

  insert into public.stage_events (workspace_id, application_id, from_stage, to_stage, source)
    values (app.workspace_id, app.id, app.stage, stage, 'user');

  if stage = 'sent' then
    -- Reminders follow the workspace's follow-up days, counted from when it was sent.
    select s.followup_days into days from public.workspace_settings s
      where s.workspace_id = app.workspace_id;
    insert into public.followups (workspace_id, application_id, sequence, due_at)
      select app.workspace_id, app.id, d.n, sent + make_interval(days => d.day)
      from unnest(coalesce(days, array[2, 5, 10]::smallint[])) with ordinality as d(day, n)
    on conflict (application_id, sequence) do nothing;
  elsif stage = 'drafted' then
    -- Back to a draft: nothing was sent, so no reminders.
    delete from public.followups f
      where f.application_id = app.id and f.status in ('scheduled', 'snoozed');
  else
    -- An answer, an interview or an outcome ends the reminders.
    update public.followups f set status = 'cancelled'
      where f.application_id = app.id and f.status in ('scheduled', 'snoozed', 'prompted');
  end if;
end;
$$;

-- Snoozing moves this reminder and every later one for the same application by the same amount,
-- so the gaps between reminders stay as they were and no older one is left overdue.
create function public.snooze_followup(followup_id uuid, days integer default 3)
returns timestamptz
language plpgsql security invoker set search_path = '' as $$
declare
  target public.followups;
  shift interval;
begin
  if days not between 1 and 30 then
    raise exception 'snooze between 1 and 30 days' using errcode = '22023';
  end if;
  select * into target from public.followups f
    where f.id = followup_id and f.status in ('scheduled', 'snoozed', 'prompted');
  if target.id is null then
    raise exception 'follow-up not found' using errcode = 'P0002';
  end if;
  shift := (greatest(target.due_at, now()) + make_interval(days => days)) - target.due_at;
  update public.followups f
    set due_at = f.due_at + shift,
        status = case when f.id = target.id then 'snoozed'::public.followup_status else f.status end
    where f.application_id = target.application_id
      and f.status in ('scheduled', 'snoozed', 'prompted')
      and f.sequence >= target.sequence;
  return target.due_at + shift;
end;
$$;

revoke all on function public.set_application_stage(uuid, public.application_stage, text) from public, anon;
revoke all on function public.snooze_followup(uuid, integer) from public, anon;
grant execute on function public.set_application_stage(uuid, public.application_stage, text) to authenticated, service_role;
grant execute on function public.snooze_followup(uuid, integer) to authenticated, service_role;
