-- Tables for milestones 1 and 2. Every table has row-level security; see docs/ARCHITECTURE.md.
-- Money is always integer minor units plus a currency code. Never floats.
create domain public.currency_code as text
  check (value in ('USD', 'EUR', 'GBP', 'CAD', 'AUD', 'ETB', 'NGN', 'KES', 'INR', 'PKR'));

create type public.job_source as enum ('telegram', 'web_text', 'web_url', 'web_upload');
create type public.application_stage as enum
  ('drafted', 'sent', 'viewed', 'replied', 'interview', 'won', 'lost');
create type public.fit_verdict as enum ('apply', 'maybe', 'skip');
create type public.followup_status as enum ('scheduled', 'prompted', 'sent', 'snoozed', 'cancelled');

-- Profile and settings ------------------------------------------------------------------------

create table public.profiles (
  workspace_id uuid not null,
  user_id uuid not null,
  display_name text not null default '' check (char_length(display_name) <= 80),
  headline text check (char_length(headline) <= 160),
  skills text[] not null default '{}',
  hourly_rate_minor bigint check (hourly_rate_minor >= 0),
  project_minimum_minor bigint check (project_minimum_minor >= 0),
  currency public.currency_code not null default 'USD',
  timezone text not null default 'UTC',
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  followup_days smallint[] not null default '{2,5,10}',
  connection_note_limit smallint not null default 200 check (connection_note_limit between 50 and 300),
  default_tone text not null default 'neutral' check (default_tone in ('neutral', 'warm', 'formal', 'confident')),
  -- Small rewrites on a selection may apply directly (with highlight and undo) when this is on.
  ai_direct_apply boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Feature flags for modules that come later (v1.5 to v3). Off unless a row turns them on.
create table public.workspace_flags (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  flag text not null check (flag in ('leads', 'linkedin_drafts', 'clients', 'time_tracking', 'invoices', 'whatsapp', 'teams')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, flag)
);

-- Voice ---------------------------------------------------------------------------------------

create table public.voice_samples (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  channel text not null default 'general',
  body text not null check (char_length(body) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index voice_samples_workspace_idx on public.voice_samples (workspace_id, created_at desc);

-- Tone, sentence length, openings, sign-offs, phrases to use and avoid, banned phrases.
create table public.voice_profiles (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  profile jsonb not null default '{}',
  sample_count integer not null default 0,
  model text,
  built_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Proof ---------------------------------------------------------------------------------------

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  problem text not null default '',
  result text not null default '',
  stack text[] not null default '{}',
  links jsonb not null default '[]',
  image_paths text[] not null default '{}',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

-- Only real reviews the user pastes, always with the link they came from.
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  portfolio_item_id uuid,
  author_name text not null check (char_length(author_name) between 1 and 120),
  author_title text,
  body text not null check (char_length(body) between 1 and 5000),
  source_url text not null check (source_url ~ '^https?://'),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, portfolio_item_id)
    references public.portfolio_items (workspace_id, id) on delete set null (portfolio_item_id)
);

create table public.brand_kits (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  logo_path text,
  accent text not null default '#F5A524' check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  font_pair text not null default 'inter' check (font_pair in ('inter', 'editorial', 'grotesk', 'humanist', 'mono')),
  updated_at timestamptz not null default now()
);

-- Jobs and applications -----------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source public.job_source not null,
  title text,
  company text,
  platform text,
  client_country text,
  payment_verified boolean,
  budget_type text check (budget_type in ('fixed', 'hourly', 'unknown')),
  budget_min_minor bigint check (budget_min_minor >= 0),
  budget_max_minor bigint check (budget_max_minor >= 0),
  budget_currency public.currency_code,
  skills text[] not null default '{}',
  deliverables text[] not null default '{}',
  screening_questions text[] not null default '{}',
  deadline date,
  language text,
  -- The full checked extraction, with per-field confidence, as the AI layer returned it.
  extraction jsonb not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  check (budget_min_minor is null or budget_max_minor is null or budget_min_minor <= budget_max_minor)
);
create index jobs_workspace_created_idx on public.jobs (workspace_id, created_at desc);

create table public.job_inputs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  job_id uuid not null,
  kind text not null check (kind in ('text', 'image', 'url')),
  text text,
  url text,
  storage_path text,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, job_id) references public.jobs (workspace_id, id) on delete cascade
);
create index job_inputs_job_idx on public.job_inputs (job_id);

create table public.fit_checks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  job_id uuid not null,
  score smallint not null check (score between 0 and 100),
  verdict public.fit_verdict not null,
  reasons jsonb not null default '[]',
  red_flags jsonb not null default '[]',
  model text,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, job_id) references public.jobs (workspace_id, id) on delete cascade
);
create index fit_checks_job_idx on public.fit_checks (job_id, created_at desc);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  job_id uuid not null,
  stage public.application_stage not null default 'drafted',
  lost_reason text,
  platform text,
  connects smallint check (connects >= 0),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, job_id) references public.jobs (workspace_id, id) on delete cascade,
  check (stage <> 'lost' or lost_reason is not null)
);
create index applications_workspace_stage_idx on public.applications (workspace_id, stage, updated_at desc);

create table public.stage_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  from_stage public.application_stage,
  to_stage public.application_stage not null,
  source text not null default 'user' check (source in ('user', 'bot', 'system', 'client')),
  at timestamptz not null default now(),
  foreign key (workspace_id, application_id) references public.applications (workspace_id, id) on delete cascade
);
create index stage_events_application_idx on public.stage_events (application_id, at);

-- Drafts are versioned and never edited in place; a change is a new version.
create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  version integer not null check (version >= 1),
  kind text not null,
  channel text not null,
  content jsonb not null,
  quality jsonb not null default '[]',
  instruction text,
  model text,
  created_at timestamptz not null default now(),
  unique (application_id, version),
  foreign key (workspace_id, application_id) references public.applications (workspace_id, id) on delete cascade
);

create table public.followups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  application_id uuid not null,
  sequence smallint not null check (sequence >= 1),
  due_at timestamptz not null,
  status public.followup_status not null default 'scheduled',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, sequence),
  foreign key (workspace_id, application_id) references public.applications (workspace_id, id) on delete cascade
);
create index followups_due_idx on public.followups (due_at) where status = 'scheduled';

-- Telegram ------------------------------------------------------------------------------------

create table public.telegram_links (
  workspace_id uuid not null,
  user_id uuid not null,
  chat_id bigint not null unique,
  telegram_user_id bigint not null unique,
  linked_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

-- One-time deep-link tokens. Only the SHA-256 hash is stored; the bot redeems them.
create table public.telegram_link_tokens (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  workspace_id uuid not null,
  user_id uuid not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

-- Which bot message belongs to which application, so a reply or button press finds it.
create table public.telegram_messages (
  chat_id bigint not null,
  message_id bigint not null,
  workspace_id uuid not null,
  application_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (chat_id, message_id),
  foreign key (workspace_id, application_id) references public.applications (workspace_id, id) on delete cascade
);

-- System table for the bot: Telegram can deliver an update twice. No workspace; no user access.
create table public.processed_updates (
  update_id bigint primary key,
  at timestamptz not null default now()
);

-- Observability and audit ---------------------------------------------------------------------

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  task text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_micro_usd bigint not null default 0,
  first_token_ms integer,
  latency_ms integer not null,
  status text not null check (status in ('ok', 'error', 'cancelled')),
  error_kind text,
  created_at timestamptz not null default now()
);
create index ai_runs_workspace_idx on public.ai_runs (workspace_id, created_at desc);
create index ai_runs_task_idx on public.ai_runs (task, created_at desc);

-- Written by the server only, so users cannot forge or erase their own history.
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  ip inet,
  user_agent text,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index audit_events_workspace_idx on public.audit_events (workspace_id, at desc);

-- updated_at ---------------------------------------------------------------------------------

create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();
create trigger workspace_settings_touch before update on public.workspace_settings
  for each row execute function app.touch_updated_at();
create trigger voice_profiles_touch before update on public.voice_profiles
  for each row execute function app.touch_updated_at();
create trigger portfolio_items_touch before update on public.portfolio_items
  for each row execute function app.touch_updated_at();
create trigger brand_kits_touch before update on public.brand_kits
  for each row execute function app.touch_updated_at();
create trigger jobs_touch before update on public.jobs
  for each row execute function app.touch_updated_at();
create trigger applications_touch before update on public.applications
  for each row execute function app.touch_updated_at();
create trigger followups_touch before update on public.followups
  for each row execute function app.touch_updated_at();

-- Row-level security -------------------------------------------------------------------------

alter table public.profiles enable row level security;
create policy "members read" on public.profiles
  for select to authenticated using (app.is_member(workspace_id));
create policy "users edit their own profile" on public.profiles
  for update to authenticated
  using (app.is_member(workspace_id) and user_id = (select auth.uid()))
  with check (app.is_member(workspace_id) and user_id = (select auth.uid()));

alter table public.workspace_settings enable row level security;
create policy "members read" on public.workspace_settings
  for select to authenticated using (app.is_member(workspace_id));
create policy "owners change settings" on public.workspace_settings
  for update to authenticated using (app.has_role(workspace_id, array['owner', 'admin']::public.member_role[])) with check (app.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

alter table public.workspace_flags enable row level security;
create policy "members read" on public.workspace_flags
  for select to authenticated using (app.is_member(workspace_id));

alter table public.voice_samples enable row level security;
create policy "members read" on public.voice_samples
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.voice_samples
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.voice_samples
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.voice_samples
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.voice_profiles enable row level security;
create policy "members read" on public.voice_profiles
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.voice_profiles
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.voice_profiles
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.voice_profiles
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.portfolio_items enable row level security;
create policy "members read" on public.portfolio_items
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.portfolio_items
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.portfolio_items
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.portfolio_items
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.reviews enable row level security;
create policy "members read" on public.reviews
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.reviews
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.reviews
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.reviews
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.brand_kits enable row level security;
create policy "members read" on public.brand_kits
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.brand_kits
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.brand_kits
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.brand_kits
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.jobs enable row level security;
create policy "members read" on public.jobs
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.jobs
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.jobs
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.jobs
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.job_inputs enable row level security;
create policy "members read" on public.job_inputs
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.job_inputs
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.job_inputs
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.job_inputs
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.fit_checks enable row level security;
create policy "members read" on public.fit_checks
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.fit_checks
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.fit_checks
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.fit_checks
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.applications enable row level security;
create policy "members read" on public.applications
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.applications
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.applications
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.applications
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.stage_events enable row level security;
create policy "members read" on public.stage_events
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.stage_events
  for insert to authenticated with check (app.is_member(workspace_id));

alter table public.drafts enable row level security;
create policy "members read" on public.drafts
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.drafts
  for insert to authenticated with check (app.is_member(workspace_id));

alter table public.followups enable row level security;
create policy "members read" on public.followups
  for select to authenticated using (app.is_member(workspace_id));
create policy "members add" on public.followups
  for insert to authenticated with check (app.is_member(workspace_id));
create policy "members change" on public.followups
  for update to authenticated using (app.is_member(workspace_id)) with check (app.is_member(workspace_id));
create policy "members remove" on public.followups
  for delete to authenticated using (app.is_member(workspace_id));

alter table public.telegram_links enable row level security;
create policy "users see their own link" on public.telegram_links
  for select to authenticated using (app.is_member(workspace_id) and user_id = (select auth.uid()));
create policy "users unlink themselves" on public.telegram_links
  for delete to authenticated using (app.is_member(workspace_id) and user_id = (select auth.uid()));

alter table public.telegram_link_tokens enable row level security;

alter table public.telegram_messages enable row level security;
create policy "members read" on public.telegram_messages
  for select to authenticated using (app.is_member(workspace_id));

alter table public.processed_updates enable row level security;

alter table public.ai_runs enable row level security;
create policy "members read" on public.ai_runs
  for select to authenticated using (app.is_member(workspace_id));

alter table public.audit_events enable row level security;
create policy "members read" on public.audit_events
  for select to authenticated using (app.is_member(workspace_id));

-- Table privileges match the policies, so a forbidden write is refused outright, not just
-- filtered to zero rows.
revoke all on all tables in schema public from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, update on public.workspace_settings to authenticated;
grant select on public.workspace_flags to authenticated;
grant select, insert, update, delete on public.voice_samples to authenticated;
grant select, insert, update, delete on public.voice_profiles to authenticated;
grant select, insert, update, delete on public.portfolio_items to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.brand_kits to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, update, delete on public.job_inputs to authenticated;
grant select, insert, update, delete on public.fit_checks to authenticated;
grant select, insert, update, delete on public.applications to authenticated;
grant select, insert on public.stage_events to authenticated;
grant select, insert on public.drafts to authenticated;
grant select, insert, update, delete on public.followups to authenticated;
grant select, delete on public.telegram_links to authenticated;
grant select on public.telegram_messages to authenticated;
grant select on public.ai_runs to authenticated;
grant select on public.audit_events to authenticated;
grant select, update (name) on public.workspaces to authenticated;
grant select on public.members to authenticated;
revoke all on all sequences in schema public from anon;

-- New accounts ---------------------------------------------------------------------------------

-- Every new user gets a workspace they own, with a profile and default settings.
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  name text := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), ''), 80);
begin
  insert into public.workspaces (name) values (coalesce(nullif(name, ''), 'My workspace'))
    returning id into ws;
  insert into public.members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  insert into public.profiles (workspace_id, user_id, display_name) values (ws, new.id, name);
  insert into public.workspace_settings (workspace_id) values (ws);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();
