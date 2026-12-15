-- Rollback for Phase 1C. Drops the goals table and the onboarding columns.
drop table if exists public.goals;
alter table public.profiles drop constraint if exists profiles_pool_length_check;
alter table public.profiles drop constraint if exists profiles_strength_per_week_check;
alter table public.profiles drop column if exists onboarded_at;
alter table public.profiles drop column if exists strength_per_week;
alter table public.profiles drop column if exists available_days;
alter table public.profiles drop column if exists pool_length;
alter table public.profiles drop column if exists experience_by_sport;
alter table public.profiles drop column if exists sports;
