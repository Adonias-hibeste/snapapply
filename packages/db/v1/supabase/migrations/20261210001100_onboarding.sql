-- Onboarding (M2 step 6): new accounts are walked through a short setup. profiles.onboarded_at
-- (already in the schema) marks it finished or skipped.

-- Accounts made before onboarding existed have already set themselves up: they are not sent to
-- the welcome screen.
update public.profiles set onboarded_at = coalesce(onboarded_at, created_at);

alter table public.profiles
  add constraint profiles_skills_count check (cardinality(skills) <= 50);

-- The brand logo lives in the private portfolio bucket, in the workspace's folder.
alter table public.brand_kits
  add constraint brand_kits_logo_in_workspace check (
    logo_path is null or starts_with(logo_path, workspace_id::text || '/'));
