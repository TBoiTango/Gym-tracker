-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 3B — Health metrics: daily values read from Apple Health (resting
-- heart rate, HRV, VO2 max, sleep, respiratory rate, blood oxygen, active
-- energy, exercise minutes, and — only if the athlete turns it on — weight
-- and body fat), plus opt-in weight tracking.
--
-- Additive only. Rollback: supabase/rollback/<this version>_phase3b_health_metrics.down.sql
--
--  • health_daily: one value per athlete, day and metric. Owner-only RLS, like
--    every other health table. Nothing here is shared with groups.
--  • profiles.track_weight (off by default) and weight_goal_kg.
--  • health_connections.metrics_synced_at: when metrics were last read, kept
--    apart from workouts so the first metrics sync can look back 90 days.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.health_daily (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  metric     text not null check (metric in (
               'resting_hr','hrv','vo2max','respiratory_rate','spo2',
               'active_kcal','exercise_min',
               'sleep_min','sleep_deep_min','sleep_rem_min','sleep_core_min','sleep_awake_min','sleep_in_bed_min',
               'weight_kg','body_fat_pct')),
  value      numeric not null check (value >= 0 and value < 100000),
  source     text not null default 'import:apple_health' check (source in ('import:apple_health','manual')),
  updated_at timestamptz not null default now(),
  primary key (user_id, day, metric)
);
create index if not exists health_daily_metric_idx on public.health_daily (user_id, metric, day);

alter table public.health_daily enable row level security;
drop policy if exists health_daily_owner on public.health_daily;
create policy health_daily_owner on public.health_daily for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.profiles
  add column if not exists track_weight boolean not null default false,
  add column if not exists weight_goal_kg numeric check (weight_goal_kg is null or weight_goal_kg between 30 and 300);

alter table public.health_connections
  add column if not exists metrics_synced_at timestamptz;
