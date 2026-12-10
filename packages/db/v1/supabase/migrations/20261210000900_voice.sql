-- Voice profile (M2 step 4): the user's own messages (voice_samples) are read by the worker into
-- a voice profile they can edit. A build is requested by setting status to 'pending'.

alter table public.voice_samples
  add constraint voice_samples_channel check (channel in
    ('general', 'linkedin_note', 'linkedin_message', 'email', 'upwork', 'chat', 'form',
     'followup', 'reply'));

alter table public.voice_profiles
  add column status text check (status in ('pending', 'building', 'done', 'failed')),
  add column error text check (char_length(error) <= 300),
  add constraint voice_profiles_profile_object check (jsonb_typeof(profile) = 'object');

-- Users may ask for a build and edit the result, never claim one is running or finished.
create policy "users can only request a voice build" on public.voice_profiles
  as restrictive for update to authenticated
  with check (status is null or status = 'pending' or status = (
    select v.status from public.voice_profiles v where v.workspace_id = voice_profiles.workspace_id));
create policy "new voice profiles can only request a build" on public.voice_profiles
  as restrictive for insert to authenticated
  with check (status is null or status = 'pending');

create function app.notify_voice_pending() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'pending' then
    perform pg_notify('voice_profile_pending', new.workspace_id::text);
  end if;
  return new;
end;
$$;
revoke all on function app.notify_voice_pending() from public;

create trigger voice_profiles_pending
  after insert or update of status on public.voice_profiles
  for each row execute function app.notify_voice_pending();
