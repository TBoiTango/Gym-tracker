-- Rollback for Phase 2C. Drops only what that migration added.
drop table if exists public.activity_details;
alter table public.profiles drop column if exists hr_max;
