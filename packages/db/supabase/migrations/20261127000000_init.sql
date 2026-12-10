create type job_status as enum (
  'drafted', 'sent', 'replied', 'interview', 'offer', 'rejected', 'no_reply'
);

create type application_channel as enum (
  'linkedin_note', 'linkedin_message', 'email', 'upwork', 'chat', 'form'
);

create type draft_kind as enum ('application', 'followup', 'reply');

create type input_kind as enum ('post', 'reply');

create type sample_source as enum ('seed', 'addsample', 'final');

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table settings (
  id smallint primary key default 1 check (id = 1),
  followup_days integer not null default 5 check (followup_days between 1 and 60),
  connection_note_limit integer not null default 200 check (connection_note_limit between 50 and 300),
  default_tone text not null default 'neutral',
  timezone text not null default 'Africa/Addis_Ababa',
  followups_last_run date,
  updated_at timestamptz not null default now()
);

insert into settings (id) values (1);

create trigger settings_updated_at before update on settings
  for each row execute function set_updated_at();

create table jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company text,
  role text,
  channel application_channel,
  channel_overridden boolean not null default false,
  contact_name text,
  contact_email text,
  source_url text,
  notes text,
  deadline date,
  extraction jsonb,
  status job_status not null default 'drafted',
  sent_at timestamptz,
  followup_due_at timestamptz,
  followup_prompted_at timestamptz,
  gmail_draft_id text
);

create index jobs_created_at_idx on jobs (created_at desc);
create index jobs_followup_due_idx on jobs (followup_due_at)
  where status = 'sent' and followup_prompted_at is null;

create trigger jobs_updated_at before update on jobs
  for each row execute function set_updated_at();

create table job_inputs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs (id) on delete cascade,
  kind input_kind not null,
  storage_path text,
  text text,
  telegram_file_unique_id text,
  created_at timestamptz not null default now(),
  check (storage_path is not null or text is not null)
);

create index job_inputs_job_idx on job_inputs (job_id);

create table drafts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs (id) on delete cascade,
  version integer not null check (version > 0),
  kind draft_kind not null default 'application',
  channel application_channel not null,
  subject text,
  body text not null,
  plan jsonb,
  claims jsonb,
  checks jsonb,
  check_rounds integer not null default 0,
  unresolved_notes text[] not null default '{}',
  instruction text,
  parent_draft_id uuid references drafts (id) on delete set null,
  opening text,
  is_final boolean not null default false,
  created_at timestamptz not null default now(),
  unique (job_id, version)
);

create index drafts_created_at_idx on drafts (created_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  telegram_message_id bigint not null,
  text text,
  created_at timestamptz not null default now()
);

create index messages_job_idx on messages (job_id, created_at);
create index messages_telegram_idx on messages (telegram_message_id);

create table status_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs (id) on delete cascade,
  from_status job_status,
  to_status job_status not null,
  at timestamptz not null default now()
);

create index status_events_at_idx on status_events (at);

create table style_samples (
  id uuid primary key default gen_random_uuid(),
  channel application_channel,
  text text not null,
  source sample_source not null,
  job_id uuid references jobs (id) on delete set null,
  created_at timestamptz not null default now()
);

create table style_guides (
  id uuid primary key default gen_random_uuid(),
  guide jsonb not null,
  sample_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create table profile_docs (
  name text primary key check (name in ('me', 'proofs', 'banned_phrases', 'style')),
  content text not null,
  content_hash text not null,
  synced_at timestamptz not null default now()
);

create table ai_calls (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs (id) on delete set null,
  stage text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  latency_ms integer,
  stop_reason text,
  created_at timestamptz not null default now()
);

create index ai_calls_created_at_idx on ai_calls (created_at);

create table processed_updates (
  update_id bigint primary key,
  at timestamptz not null default now()
);

alter table settings enable row level security;
alter table jobs enable row level security;
alter table job_inputs enable row level security;
alter table drafts enable row level security;
alter table messages enable row level security;
alter table status_events enable row level security;
alter table style_samples enable row level security;
alter table style_guides enable row level security;
alter table profile_docs enable row level security;
alter table ai_calls enable row level security;
alter table processed_updates enable row level security;

insert into storage.buckets (id, name, public)
values ('private', 'private', false)
on conflict (id) do nothing;
