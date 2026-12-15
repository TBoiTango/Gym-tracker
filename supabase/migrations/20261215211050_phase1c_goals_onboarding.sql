-- Phase 1C: goals and onboarding.
-- Additive only: one new table (goals) and new nullable profile columns.
-- Rollback: supabase/rollback/20261215211050_phase1c_goals_onboarding.down.sql

-- ── Profile fields gathered by the new onboarding ───────────────────────────
alter table public.profiles add column if not exists sports text[];                 -- e.g. {swim,bike,run,strength}
alter table public.profiles add column if not exists experience_by_sport jsonb;     -- {"swim":"new","run":"experienced",…}
alter table public.profiles add column if not exists pool_length text;              -- '25y' | '25m' | '50m'
alter table public.profiles add column if not exists available_days smallint[];     -- 0 = Monday … 6 = Sunday
alter table public.profiles add column if not exists strength_per_week smallint;
alter table public.profiles add column if not exists onboarded_at timestamptz;

do $$ begin
  alter table public.profiles add constraint profiles_pool_length_check check (pool_length is null or pool_length in ('25y','25m','50m'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_strength_per_week_check check (strength_per_week is null or strength_per_week between 0 and 7);
exception when duplicate_object then null; end $$;

-- Everyone who already finished the old setup counts as onboarded, so nobody
-- existing is sent through the new flow.
update public.profiles set onboarded_at = coalesce(created_at, now())
where onboarded_at is null and name is not null and length(trim(name)) > 0;

-- ── Goals ────────────────────────────────────────────────────────────────────
-- A goal is a target the athlete sets themselves; progress is always computed
-- from logged activities, never stored, so it can't drift from reality.
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text,
  sport         text not null check (sport in ('swim','bike','run','strength','any')),
  metric        text not null check (metric in ('distance','sessions','duration')),
  period        text not null check (period in ('week','month','year','custom')),
  target        numeric not null check (target > 0),   -- metres | count | seconds
  starts_on     date,                                   -- custom period only
  ends_on       date,
  status        text not null default 'active' check (status in ('active','archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (period <> 'custom' or (starts_on is not null and ends_on is not null and ends_on >= starts_on)),
  check (metric <> 'distance' or sport in ('swim','bike','run'))
);
create index if not exists goals_user_idx on public.goals (user_id, status);

alter table public.goals enable row level security;
drop policy if exists "Owner full access" on public.goals;
create policy "Owner full access" on public.goals
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
