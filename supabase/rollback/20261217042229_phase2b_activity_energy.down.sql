-- Rollback for Phase 2B active calories. Drops only the column that migration added.
alter table public.activities drop column if exists energy_kcal;
