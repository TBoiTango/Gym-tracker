-- Phase 3G: daily calorie estimate (TDEE). Additive only.
-- Rollback: supabase/rollback/20261227072719_phase3g_energy_profile.down.sql
-- Backup taken first: backup.profiles_20261226.
--
-- Details the estimate needs, all optional and owner-only like the rest of
-- profiles. The goal weight reuses profiles.weight_goal_kg. Never shared with groups.
alter table public.profiles
  add column if not exists height_cm numeric check (height_cm is null or height_cm between 100 and 250),
  add column if not exists birth_year smallint check (birth_year is null or birth_year between 1900 and 2020),
  add column if not exists sex text check (sex is null or sex in ('male','female')),
  add column if not exists weight_pace_kg numeric check (weight_pace_kg is null or weight_pace_kg between 0.1 and 1.5);
alter table backup.profiles_20261226 enable row level security;
