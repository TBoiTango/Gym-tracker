-- Rollback for 20261215183547_phase1b_plans_activities.sql
-- Removes only what Phase 1B added. Existing strength sessions and logs are untouched.
drop trigger if exists workout_sessions_sync_activity on public.workout_sessions;
drop function if exists public.sync_session_activity();
drop function if exists public.cardio_activity_fields(jsonb, timestamptz, timestamptz);
drop function if exists public.plan_repeat_week(uuid, date);
drop function if exists public.plan_shift_from(uuid, date, int);
alter table public.workout_sessions drop column if exists planned_workout_id;
drop table if exists public.activity_segments;
alter table public.planned_workouts drop constraint if exists planned_workouts_completed_activity_fkey;
drop table if exists public.activities;
drop table if exists public.planned_workout_events;
drop table if exists public.planned_workouts;
drop table if exists public.milestones;
drop table if exists public.plan_weeks;
drop table if exists public.plan_phases;
drop table if exists public.training_plans;
