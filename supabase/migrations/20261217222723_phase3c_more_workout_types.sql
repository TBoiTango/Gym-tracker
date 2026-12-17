-- More workout types (HYROX, CrossFit & HIIT, rowing, climbing, team sports,
-- Pilates; walks, hikes and yoga can now be planned). Only widens the allowed
-- values: every existing row stays valid. Matches lib/activity-types.ts.
alter table public.activities drop constraint activities_type_check;
alter table public.activities add constraint activities_type_check check (type in (
  'swim','bike','run','strength','brick','hyrox','crossfit','row',
  'walk','hike','climb','sports','mobility','pilates','recovery','soccer','other'));

alter table public.planned_workouts drop constraint planned_workouts_discipline_check;
alter table public.planned_workouts add constraint planned_workouts_discipline_check check (discipline in (
  'swim','bike','run','strength','brick','hyrox','crossfit','row',
  'walk','hike','climb','sports','mobility','pilates','recovery','other'));
