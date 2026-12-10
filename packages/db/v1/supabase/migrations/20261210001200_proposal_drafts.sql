-- Proposal drafts on the web (M3 step 1): the user asks for a draft by setting draft_status to
-- 'pending' with the channel and an optional instruction; the worker writes a drafts row with
-- the same draft, check and fix pipeline the bot uses.

create type public.draft_status as enum ('pending', 'drafting', 'done', 'failed');

alter table public.applications
  add column draft_status public.draft_status,
  add column draft_error text check (char_length(draft_error) <= 300),
  add column draft_channel text check (draft_channel in
    ('linkedin_note', 'linkedin_message', 'email', 'upwork', 'chat', 'form')),
  add column draft_instruction text check (char_length(draft_instruction) <= 500);

create index applications_draft_pending_idx on public.applications (updated_at)
  where draft_status = 'pending';

-- Users may ask for a draft, never claim one is being written or finished.
create policy "users can only request a draft" on public.applications
  as restrictive for update to authenticated
  with check (draft_status is null or draft_status = 'pending' or draft_status = (
    select a.draft_status from public.applications a where a.id = applications.id));
create policy "new applications can only request a draft" on public.applications
  as restrictive for insert to authenticated
  with check (draft_status is null or draft_status = 'pending');

create function app.notify_draft_pending() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.draft_status = 'pending' then
    perform pg_notify('application_draft_pending', new.id::text);
  end if;
  return new;
end;
$$;
revoke all on function app.notify_draft_pending() from public;

create trigger applications_draft_pending
  after insert or update of draft_status on public.applications
  for each row execute function app.notify_draft_pending();
