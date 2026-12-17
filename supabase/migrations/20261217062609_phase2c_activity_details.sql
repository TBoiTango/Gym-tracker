-- Phase 2C: the heart-rate trace and laps a device recorded during a workout,
-- and the athlete's own max heart rate for zones.
-- Additive only. Rollback: supabase/rollback/20261217062609_phase2c_activity_details.down.sql
-- Backup taken before applying: schema backup_20261217_2c (profiles).
--
-- activity_details holds per-workout series that are too big for activities:
--   hr    [[seconds from start, bpm], ...] averaged into buckets (max 720 points)
--   laps  [{"start_s":..,"duration_s":..,"distance_m":..}, ...]
-- One row per activity. `source`/`external_id` say which import supplied it,
-- so undoing a merge removes it too. Private: owner only, never shared with groups.
create table if not exists public.activity_details (
  activity_id uuid primary key references public.activities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  source      text not null check (char_length(source) between 1 and 40),
  external_id text check (external_id is null or char_length(external_id) between 1 and 128),
  hr          jsonb check (hr is null or (jsonb_typeof(hr) = 'array' and jsonb_array_length(hr) <= 720)),
  laps        jsonb check (laps is null or (jsonb_typeof(laps) = 'array' and jsonb_array_length(laps) <= 200)),
  created_at  timestamptz not null default now()
);
create index if not exists activity_details_user_idx on public.activity_details (user_id);

alter table public.activity_details enable row level security;
drop policy if exists activity_details_owner on public.activity_details;
create policy activity_details_owner on public.activity_details
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Max heart rate the athlete enters (from a test or a race). NULL = not set;
-- the app never guesses one from age.
alter table public.profiles add column if not exists hr_max int
  check (hr_max is null or (hr_max between 120 and 230));
