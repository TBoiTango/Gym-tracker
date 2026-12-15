-- Rollback for 20261215171902_phase1a_security_prefs.sql
-- Restores the pre-1A state. Drops only objects that migration created.

drop table if exists public.ai_requests;

alter table public.profiles drop constraint if exists profiles_theme_check;
alter table public.profiles drop constraint if exists profiles_unit_system_check;
alter table public.profiles drop column if exists timezone;
alter table public.profiles drop column if exists theme;
alter table public.profiles drop column if exists unit_system;

drop index if exists public.plan_suggestions_user_idx;
drop index if exists public.workout_plans_user_idx;
drop index if exists public.exercise_logs_session_idx;
drop index if exists public.workout_sessions_user_started_idx;

grant execute on function public.handle_new_user() to public, anon, authenticated;
alter function public.handle_new_user() reset search_path;
grant execute on function public.get_table_columns(text) to public, anon, authenticated;
alter function public.get_table_columns(text) reset search_path;
