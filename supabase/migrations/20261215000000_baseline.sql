-- ═══════════════════════════════════════════════════════════════════════════
-- Baseline — exact snapshot of the LIVE production schema on 2026-12-15.
-- Captured from the database itself (not from the old schema.sql, which had
-- drifted). Running this against production is a no-op: every statement is
-- IF NOT EXISTS / OR REPLACE. Its purpose is to let a fresh database (local,
-- staging, Supabase branch) be rebuilt to match production exactly.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.profiles (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  name             text not null,
  experience_level text not null check (experience_level in ('beginner','intermediate','advanced')),
  goal             text not null check (goal in ('strength','hypertrophy','endurance')),
  created_at       timestamptz not null default now(),
  workout_duration int not null default 60,
  include_cardio   boolean not null default false,
  workout_style    text default 'split',
  week_start_at    timestamptz
);

create table if not exists public.gyms (
  id      uuid primary key default gen_random_uuid(),
  name    text not null,
  address text
);

create table if not exists public.user_gyms (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  gym_id         uuid not null references public.gyms(id) on delete cascade,
  equipment_list jsonb not null default '[]',
  created_at     timestamptz not null default now(),
  constraint user_gyms_user_id_gym_id_key unique (user_id, gym_id)
);

create table if not exists public.workout_plans (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  split_type text not null,
  plan_data  jsonb not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.workout_sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  plan_day       text not null,
  started_at     timestamptz not null default now(),
  completed_at   timestamptz,
  exercises_data jsonb,
  session_type   text not null default 'workout',
  cardio_data    jsonb,
  muscle_focus   text,
  free_format    text,
  cancelled_at   timestamptz,
  cancel_reason  text
);

create table if not exists public.exercise_logs (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_name  text not null,
  sets_completed int not null default 0,
  reps_per_set   jsonb not null default '[]',
  weight_per_set jsonb not null default '[]',
  notes          text,
  logged_at      timestamptz not null default now(),
  felt           int,
  user_added     boolean default false,
  created_at     timestamptz default now()
);

create table if not exists public.plan_suggestions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  suggested_plan jsonb not null,
  reason         text not null,
  accepted       boolean,
  created_at     timestamptz not null default now()
);

create table if not exists public.user_exercise_preferences (
  user_id         uuid not null references auth.users(id) on delete cascade,
  exercise_name   text not null,
  skip_count      int not null default 1,
  do_not_suggest  boolean not null default false,
  last_skipped_at timestamptz not null default now(),
  primary key (user_id, exercise_name)
);

create table if not exists public.user_exercise_pool (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  day_type         text not null,
  exercise_name    text not null,
  sets             int default 3,
  rep_range        text default '8-12',
  rest_seconds     int default 60,
  coaching_note    text default '',
  last_included_at timestamptz,
  created_at       timestamptz default now(),
  unique (user_id, day_type, exercise_name)
);

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.profiles                  enable row level security;
alter table public.gyms                      enable row level security;
alter table public.user_gyms                 enable row level security;
alter table public.workout_plans             enable row level security;
alter table public.workout_sessions          enable row level security;
alter table public.exercise_logs             enable row level security;
alter table public.plan_suggestions          enable row level security;
alter table public.user_exercise_preferences enable row level security;
alter table public.user_exercise_pool        enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename='profiles' and policyname='Users can view and edit their own profile') then
    create policy "Users can view and edit their own profile" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='gyms' and policyname='Authenticated users can read gyms') then
    create policy "Authenticated users can read gyms" on public.gyms for select using (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='gyms' and policyname='Authenticated users can insert gyms') then
    create policy "Authenticated users can insert gyms" on public.gyms for insert with check (auth.role() = 'authenticated');
  end if;
  if not exists (select 1 from pg_policies where tablename='user_gyms' and policyname='Users manage their own gym links') then
    create policy "Users manage their own gym links" on public.user_gyms for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='workout_plans' and policyname='Users manage their own plans') then
    create policy "Users manage their own plans" on public.workout_plans for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='workout_sessions' and policyname='Users manage their own sessions') then
    create policy "Users manage their own sessions" on public.workout_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='exercise_logs' and policyname='Users manage their own exercise logs') then
    create policy "Users manage their own exercise logs" on public.exercise_logs for all
      using (exists (select 1 from public.workout_sessions ws where ws.id = exercise_logs.session_id and ws.user_id = auth.uid()))
      with check (exists (select 1 from public.workout_sessions ws where ws.id = exercise_logs.session_id and ws.user_id = auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where tablename='plan_suggestions' and policyname='Users manage their own suggestions') then
    create policy "Users manage their own suggestions" on public.plan_suggestions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='user_exercise_preferences' and policyname='Users manage their own exercise preferences') then
    create policy "Users manage their own exercise preferences" on public.user_exercise_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='user_exercise_pool' and policyname='Users can manage their own exercise pool') then
    create policy "Users can manage their own exercise pool" on public.user_exercise_pool for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

-- ── Functions & triggers ────────────────────────────────────────────────────
create or replace function public.get_table_columns(p_table text)
returns table(column_name text) language sql security definer as $$
  select column_name::text from information_schema.columns
  where table_schema = 'public' and table_name = p_table;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (user_id, name, experience_level, goal)
  values (new.id, '', 'beginner', 'strength')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
