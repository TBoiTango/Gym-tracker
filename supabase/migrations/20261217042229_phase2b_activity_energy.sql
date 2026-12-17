-- Phase 2B: active calories recorded by a device (Apple Health, FIT/TCX file).
-- Never estimated by the app. NULL = not recorded.
-- Additive only. Rollback: supabase/rollback/20261217042229_phase2b_activity_energy.down.sql
-- Backup taken before applying: schema backup_20261216_2c (activities).
alter table public.activities add column if not exists energy_kcal int
  check (energy_kcal is null or (energy_kcal >= 0 and energy_kcal <= 20000));
