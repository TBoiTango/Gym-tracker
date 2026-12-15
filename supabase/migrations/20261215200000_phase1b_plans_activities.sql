-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 1B — training plans, planned workouts, universal activity log.
-- Additive only. Existing strength tables are untouched except for one new
-- nullable column (workout_sessions.planned_workout_id). Completed strength
-- sessions are mirrored into `activities` by trigger and by a one-off backfill.
-- Rollback: supabase/rollback/20261215200000_phase1b_plans_activities.down.sql
-- Units: distances in metres, durations in seconds. NULL = not recorded.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Plans ───────────────────────────────────────────────────────────────────
create table if not exists public.training_plans (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users(id) on delete cascade,
  name                  text not null,
  template_key          text,                       -- which template it was created from, if any
  start_date            date not null,
  race_name             text,
  race_date             date,
  race_date_provisional boolean not null default false,
  status                text not null default 'active' check (status in ('active','paused','archived')),
  paused_at             timestamptz,
  week_override         int check (week_override is null or week_override >= 1),
  week_override_from    date,                       -- the Monday the override was set for
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists training_plans_user_idx on public.training_plans (user_id, status);

create table if not exists public.plan_phases (
  id         uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references public.training_plans(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  start_date date not null,
  end_date   date not null,
  hours_min  numeric,
  hours_max  numeric,
  notes      text,
  sort       int not null default 0
);
create index if not exists plan_phases_plan_idx on public.plan_phases (plan_id, start_date);

create table if not exists public.plan_weeks (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.training_plans(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  week_number int not null,
  label       text,
  is_recovery boolean not null default false,
  notes       text,
  unique (plan_id, week_number)
);

create table if not exists public.milestones (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid references public.training_plans(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  target_month  date not null,                      -- first day of the month
  discipline    text not null check (discipline in ('swim','bike','run','strength','brick','other')),
  target_text   text not null,                      -- e.g. "75–90 min", "4 mi"
  target_metres numeric,
  target_seconds int,
  status        text not null default 'pending' check (status in ('pending','done','skipped')),
  completed_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists milestones_user_idx on public.milestones (user_id, target_month);

-- ── Planned workouts (the plan) ─────────────────────────────────────────────
create table if not exists public.planned_workouts (
  id                    uuid primary key default gen_random_uuid(),
  plan_id               uuid references public.training_plans(id) on delete cascade,
  user_id               uuid not null references auth.users(id) on delete cascade,
  plan_week             int,                        -- content week from the plan ("Week 5")
  scheduled_date        date not null,
  original_date         date not null,              -- where the plan first put it
  discipline            text not null check (discipline in ('swim','bike','run','strength','brick','recovery','other')),
  title                 text not null,
  instructions          text,
  duration_s            int check (duration_s is null or duration_s >= 0),
  distance_m            numeric check (distance_m is null or distance_m >= 0),
  intensity             text,
  environment           text check (environment is null or environment in ('indoor','outdoor','pool','open_water')),
  required              boolean not null default true,
  steps                 jsonb,                      -- swim sets / strength exercises / intervals
  status                text not null default 'planned' check (status in ('planned','completed','partial','skipped')),
  status_changed_at     timestamptz,
  completed_activity_id uuid,
  sort                  int not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists planned_workouts_user_date_idx on public.planned_workouts (user_id, scheduled_date);
create index if not exists planned_workouts_plan_idx      on public.planned_workouts (plan_id, scheduled_date);

-- Change history for a planned workout (moves, edits, status changes).
create table if not exists public.planned_workout_events (
  id                 bigint generated always as identity primary key,
  planned_workout_id uuid not null references public.planned_workouts(id) on delete cascade,
  user_id            uuid not null references auth.users(id) on delete cascade,
  kind               text not null check (kind in ('created','moved','edited','status','deleted')),
  detail             jsonb,
  created_at         timestamptz not null default now()
);
create index if not exists planned_workout_events_pw_idx on public.planned_workout_events (planned_workout_id, created_at);

-- ── Activities (what actually happened) ─────────────────────────────────────
create table if not exists public.activities (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  type                text not null check (type in ('swim','bike','run','strength','brick','walk','hike','soccer','mobility','recovery','other')),
  environment         text check (environment is null or environment in ('indoor','outdoor','pool','open_water')),
  title               text,
  started_at          timestamptz not null,
  ended_at            timestamptz,
  duration_s          int check (duration_s is null or duration_s >= 0),
  distance_m          numeric check (distance_m is null or distance_m >= 0),
  elevation_m         numeric,
  avg_hr              int,
  max_hr              int,
  avg_power_w         int,
  avg_cadence         int,
  rpe                 smallint check (rpe is null or rpe between 1 and 10),
  notes               text,
  source              text not null default 'manual',   -- manual | strength_session | import:<provider>
  planned_workout_id  uuid references public.planned_workouts(id) on delete set null,
  strength_session_id uuid unique references public.workout_sessions(id) on delete cascade,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists activities_user_started_idx on public.activities (user_id, started_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'planned_workouts_completed_activity_fkey') then
    alter table public.planned_workouts
      add constraint planned_workouts_completed_activity_fkey
      foreign key (completed_activity_id) references public.activities(id) on delete set null;
  end if;
end $$;

-- Multi-discipline sessions (brick) and transitions. Segment distances are the
-- source of truth for bricks so mileage is never double-counted.
create table if not exists public.activity_segments (
  id            uuid primary key default gen_random_uuid(),
  activity_id   uuid not null references public.activities(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  seq           int not null,
  type          text not null check (type in ('swim','bike','run','transition','other')),
  duration_s    int check (duration_s is null or duration_s >= 0),
  distance_m    numeric check (distance_m is null or distance_m >= 0),
  notes         text,
  unique (activity_id, seq)
);

-- Link a strength session to the planned workout it fulfils.
alter table public.workout_sessions add column if not exists planned_workout_id uuid references public.planned_workouts(id) on delete set null;

-- ── RLS: owner-only on every new table ──────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['training_plans','plan_phases','plan_weeks','milestones','planned_workouts','planned_workout_events','activities','activity_segments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Owner full access" on public.%I', t);
    execute format('create policy "Owner full access" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

-- ── Strength sessions → activities ──────────────────────────────────────────
-- Maps the legacy cardio_data JSON (written by /workout/cardio) to activity
-- fields. Distances: run "miles"/"km", bike always miles, swim "yards"/"meters".
-- A distance of 0 means "not entered" and becomes NULL.
create or replace function public.cardio_activity_fields(cd jsonb, started timestamptz, completed timestamptz,
  out a_type text, out a_env text, out a_dur int, out a_dist numeric)
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  t text := lower(coalesce(cd->>'type', ''));
  raw numeric;
  unit text := lower(coalesce(cd->>'unit', ''));
begin
  a_type := case t when 'run' then 'run' when 'treadmill' then 'run' when 'bike' then 'bike'
                   when 'swim' then 'swim' else 'other' end;
  a_env := case t when 'treadmill' then 'indoor' when 'swim' then 'pool' else null end;

  if (cd->>'duration_minutes') ~ '^[0-9]+(\.[0-9]+)?$' and (cd->>'duration_minutes')::numeric > 0 then
    a_dur := round((cd->>'duration_minutes')::numeric * 60);
  elsif (cd->>'total_seconds') ~ '^[0-9]+(\.[0-9]+)?$' and (cd->>'total_seconds')::numeric > 0 then
    a_dur := round((cd->>'total_seconds')::numeric);
  else
    a_dur := least(greatest(extract(epoch from (completed - started))::int, 0), 6 * 3600);
  end if;

  raw := case when coalesce(cd->>'total_distance', cd->>'distance') ~ '^[0-9]+(\.[0-9]+)?$'
              then coalesce(cd->>'total_distance', cd->>'distance')::numeric end;
  if raw is null or raw <= 0 then
    a_dist := null;
  else
    a_dist := raw * case
      when unit in ('mi', 'mile', 'miles') then 1609.344
      when unit in ('km', 'kms') then 1000
      when unit in ('yd', 'yard', 'yards') then 0.9144
      when unit in ('m', 'meter', 'meters', 'metre', 'metres') then 1
      when t = 'bike' then 1609.344              -- the bike form is labelled "Distance (mi)"
      else null end;
  end if;
end;
$$;

-- Runs as the caller (SECURITY INVOKER), so RLS still applies.
create or replace function public.sync_session_activity()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v_type text := 'strength';
  v_env  text;
  v_dur  int;
  v_dist numeric;
  v_activity uuid;
begin
  if new.completed_at is null or new.cancelled_at is not null
     or coalesce(new.session_type, 'workout') in ('rest', 'cancelled') then
    return new;
  end if;

  if new.session_type = 'cardio' and new.cardio_data is not null then
    select a_type, a_env, a_dur, a_dist into v_type, v_env, v_dur, v_dist
      from public.cardio_activity_fields(new.cardio_data, new.started_at, new.completed_at);
  else
    v_dur := least(greatest(extract(epoch from (new.completed_at - new.started_at))::int, 0), 6 * 3600);
  end if;

  insert into public.activities (user_id, type, environment, title, started_at, ended_at, duration_s, distance_m, source, planned_workout_id, strength_session_id)
  values (new.user_id, v_type, v_env, new.plan_day, new.started_at, new.completed_at, v_dur, v_dist, 'strength_session', new.planned_workout_id, new.id)
  on conflict (strength_session_id) do update
    set ended_at = excluded.ended_at, duration_s = excluded.duration_s, planned_workout_id = excluded.planned_workout_id, updated_at = now()
  returning id into v_activity;

  if new.planned_workout_id is not null then
    update public.planned_workouts
       set status = 'completed', completed_activity_id = v_activity, status_changed_at = now(), updated_at = now()
     where id = new.planned_workout_id and user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists workout_sessions_sync_activity on public.workout_sessions;
create trigger workout_sessions_sync_activity
  after insert or update of completed_at, cancelled_at, planned_workout_id on public.workout_sessions
  for each row execute function public.sync_session_activity();

-- ── Plan operations (atomic, run as caller) ─────────────────────────────────
-- Repeat a week: push every unfinished workout from the following Monday on
-- back by 7 days, then copy this week's workouts into the freed week.
create or replace function public.plan_repeat_week(p_plan uuid, p_week_start date)
returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if extract(isodow from p_week_start) <> 1 then raise exception 'week must start on a Monday'; end if;
  if not exists (select 1 from training_plans where id = p_plan and user_id = auth.uid()) then
    raise exception 'plan not found';
  end if;

  update planned_workouts
     set scheduled_date = scheduled_date + 7, updated_at = now()
   where plan_id = p_plan and scheduled_date >= p_week_start + 7 and status = 'planned';

  insert into planned_workouts (plan_id, user_id, plan_week, scheduled_date, original_date, discipline, title, instructions,
                                duration_s, distance_m, intensity, environment, required, steps, sort)
  select plan_id, user_id, plan_week, scheduled_date + 7, scheduled_date + 7, discipline, title, instructions,
         duration_s, distance_m, intensity, environment, required, steps, sort
    from planned_workouts
   where plan_id = p_plan and scheduled_date between p_week_start and p_week_start + 6;
end;
$$;

-- Shift every unfinished workout on/after a date by N days (travel, illness,
-- moving the start date). Completed/skipped history never moves.
create or replace function public.plan_shift_from(p_plan uuid, p_from date, p_days int)
returns int language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  if not exists (select 1 from training_plans where id = p_plan and user_id = auth.uid()) then
    raise exception 'plan not found';
  end if;
  update planned_workouts
     set scheduled_date = scheduled_date + p_days, updated_at = now()
   where plan_id = p_plan and scheduled_date >= p_from and status = 'planned';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.plan_repeat_week(uuid, date) from public, anon;
revoke execute on function public.plan_shift_from(uuid, date, int) from public, anon;
grant execute on function public.plan_repeat_week(uuid, date) to authenticated;
grant execute on function public.plan_shift_from(uuid, date, int) to authenticated;
revoke execute on function public.sync_session_activity() from public, anon, authenticated;

-- ── Backfill: every completed session becomes an activity (idempotent) ──────
insert into public.activities (user_id, type, environment, title, started_at, ended_at, duration_s, distance_m, source, strength_session_id)
select ws.user_id,
       case when ws.session_type = 'cardio' and ws.cardio_data is not null then f.a_type else 'strength' end,
       case when ws.session_type = 'cardio' then f.a_env end,
       ws.plan_day, ws.started_at, ws.completed_at,
       case when ws.session_type = 'cardio' and ws.cardio_data is not null then f.a_dur
            else least(greatest(extract(epoch from (ws.completed_at - ws.started_at))::int, 0), 6 * 3600) end,
       case when ws.session_type = 'cardio' then f.a_dist end,
       'strength_session', ws.id
  from public.workout_sessions ws
  left join lateral public.cardio_activity_fields(coalesce(ws.cardio_data, '{}'::jsonb), ws.started_at, ws.completed_at) f on true
 where ws.completed_at is not null
   and ws.cancelled_at is null
   and coalesce(ws.session_type, 'workout') not in ('rest', 'cancelled')
on conflict (strength_session_id) do nothing;
