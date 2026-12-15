-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 1A — security hardening, preferences, AI rate limiting.
-- Additive only. Rollback: supabase/rollback/20261215000100_phase1a_security_prefs.down.sql
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Lock down SECURITY DEFINER functions (Supabase advisor warnings) ─────
-- get_table_columns is only used by /api/health with the service-role key.
alter function public.get_table_columns(text) set search_path = public, pg_temp;
revoke execute on function public.get_table_columns(text) from public, anon, authenticated;
grant  execute on function public.get_table_columns(text) to service_role;

-- handle_new_user only runs as the auth.users trigger; nobody should call it via RPC.
alter function public.handle_new_user() set search_path = public, pg_temp;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ── 2. Indexes on foreign keys used by every RLS check / history query ──────
create index if not exists workout_sessions_user_started_idx on public.workout_sessions (user_id, started_at desc);
create index if not exists exercise_logs_session_idx         on public.exercise_logs (session_id);
create index if not exists workout_plans_user_idx            on public.workout_plans (user_id) where is_active;
create index if not exists plan_suggestions_user_idx         on public.plan_suggestions (user_id);

-- ── 3. Display preferences ──────────────────────────────────────────────────
-- Data is always stored in base units; these only control display.
alter table public.profiles add column if not exists unit_system text not null default 'imperial';
alter table public.profiles add column if not exists theme       text not null default 'dark';
alter table public.profiles add column if not exists timezone    text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_unit_system_check') then
    alter table public.profiles add constraint profiles_unit_system_check check (unit_system in ('imperial','metric'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_theme_check') then
    alter table public.profiles add constraint profiles_theme_check check (theme in ('dark','light','system'));
  end if;
end $$;

-- ── 4. AI request log — per-user rate limiting for /api/* Claude routes ─────
create table if not exists public.ai_requests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  route      text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_requests_user_time_idx on public.ai_requests (user_id, created_at desc);

alter table public.ai_requests enable row level security;

-- Users can see and add their own rows; no update/delete, so the count can't be reset.
drop policy if exists "Users read own ai requests"   on public.ai_requests;
drop policy if exists "Users insert own ai requests" on public.ai_requests;
create policy "Users read own ai requests"   on public.ai_requests for select using (auth.uid() = user_id);
create policy "Users insert own ai requests" on public.ai_requests for insert with check (auth.uid() = user_id);
