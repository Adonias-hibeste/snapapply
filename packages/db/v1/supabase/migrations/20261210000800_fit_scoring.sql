-- Fit scoring (M2 step 2): the worker scores a job against the workspace's ready proof library.
-- A score is requested by setting fit_status to 'pending' (after a capture is read, when the bot
-- adds a job, or when the user asks again); the worker writes a fit_checks row.

create type public.fit_status as enum ('pending', 'scoring', 'done', 'failed');

alter table public.jobs
  add column fit_status public.fit_status,
  add column fit_error text check (char_length(fit_error) <= 300);

create index jobs_fit_pending_idx on public.jobs (created_at) where fit_status = 'pending';

-- Users may ask for a score, never claim one is being worked on or finished.
create policy "users can only request a fit score" on public.jobs
  as restrictive for update to authenticated
  with check (fit_status is null or fit_status = 'pending' or fit_status = (
    select j.fit_status from public.jobs j where j.id = jobs.id));
create policy "new jobs can only request a fit score" on public.jobs
  as restrictive for insert to authenticated
  with check (fit_status is null or fit_status = 'pending');

-- Scores are computed, not typed: users read and delete them, only the worker writes them.
revoke insert, update on public.fit_checks from authenticated;
drop policy "members add" on public.fit_checks;
drop policy "members change" on public.fit_checks;

create function app.notify_fit_pending() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fit_status = 'pending' then
    perform pg_notify('job_fit_pending', new.id::text);
  end if;
  return new;
end;
$$;
revoke all on function app.notify_fit_pending() from public;

create trigger jobs_fit_pending
  after insert or update of fit_status on public.jobs
  for each row execute function app.notify_fit_pending();
