-- Rollback for phase 3G. Drops the calorie-estimate details.
alter table public.profiles
  drop column if exists height_cm,
  drop column if exists birth_year,
  drop column if exists sex,
  drop column if exists weight_pace_kg;
