-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 3A — Plan blocks (Ramadan, vacation, travel…), daily steps from
-- Apple Health, and a "today" view of each group member.
--
-- Additive only. Rollback: supabase/rollback/<this version>_phase3a_blocks_steps_group_today.down.sql
--
--  • plan_blocks: a period the athlete adds to their own plan. While it exists,
--    the unfinished workouts in it are adapted (lighter, swapped for what's
--    available, or cleared). Each adapted workout keeps its original values in
--    planned_workouts.before_block, so removing the block restores them.
--  • daily_steps: one row per local day, read on the phone from Apple Health.
--    Private like every other health table (owner-only RLS).
--  • group_members gets two more sharing switches: share_routine (today's
--    workout, this week's plan, current block) and share_steps (daily steps).
--    Steps are health data, so they are off unless the member turns them on.
--    Existing members' routine switch follows their existing plan switch.
--  • New *_v2 group functions take the two new switches. The originals stay so
--    the live app keeps working until this release.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Plan blocks ─────────────────────────────────────────────────────────────
create table if not exists public.plan_blocks (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.training_plans(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  kind        text not null check (kind in ('lighter','modified','off')),
  start_date  date not null,
  end_date    date not null,
  volume_pct  int  not null default 100 check (volume_pct between 30 and 100),
  easy_only   boolean not null default false,
  has_pool    boolean not null default true,
  has_bike    boolean not null default true,
  has_gym     boolean not null default true,
  push_days   int  not null default 0 check (push_days between 0 and 120),  -- 'off': rest of plan pushed back by this many days
  removed     jsonb,                                                      -- 'off' without push: the workouts taken out, to put back
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 120)
);
create index if not exists plan_blocks_plan_idx on public.plan_blocks (plan_id, start_date);
create index if not exists plan_blocks_user_idx on public.plan_blocks (user_id);

alter table public.plan_blocks enable row level security;
drop policy if exists plan_blocks_owner on public.plan_blocks;
create policy plan_blocks_owner on public.plan_blocks for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.training_plans t where t.id = plan_id and t.user_id = (select auth.uid())));

alter table public.planned_workouts
  add column if not exists block_id uuid references public.plan_blocks(id) on delete set null,
  add column if not exists before_block jsonb;
create index if not exists planned_workouts_block_idx on public.planned_workouts (block_id) where block_id is not null;

-- ── Daily steps ─────────────────────────────────────────────────────────────
create table if not exists public.daily_steps (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  steps      int  not null check (steps between 0 and 200000),
  source     text not null default 'import:apple_health',
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.daily_steps enable row level security;
drop policy if exists daily_steps_owner on public.daily_steps;
create policy daily_steps_owner on public.daily_steps for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ── Group sharing switches ─────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'group_members' and column_name = 'share_routine') then
    alter table public.group_members add column share_routine boolean not null default true;
    update public.group_members set share_routine = share_plan;
  end if;
end $$;
alter table public.group_members add column if not exists share_steps boolean not null default false;

create or replace function public.create_group_v2(
  p_name text, p_description text, p_race_name text, p_race_date date,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  g := public.create_group(p_name, p_description, p_race_name, p_race_date,
                           p_share_workouts, p_share_distance, p_share_duration, p_share_heart, p_share_plan);
  update group_members set share_routine = p_share_routine, share_steps = p_share_steps
   where group_id = g and user_id = auth.uid();
  return g;
end;
$$;

create or replace function public.join_group_v2(p_token text,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
        was_member boolean;
begin
  select exists (select 1 from group_invites i join group_members m on m.group_id = i.group_id and m.user_id = auth.uid()
                  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')) into was_member;
  g := public.join_group(p_token, p_share_workouts, p_share_distance, p_share_duration, p_share_heart, p_share_plan);
  if not was_member then
    update group_members set share_routine = p_share_routine, share_steps = p_share_steps
     where group_id = g and user_id = auth.uid();
  end if;
  return g;
end;
$$;

create or replace function public.update_group_sharing_v2(p_group uuid,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update group_members
     set share_workouts = p_share_workouts, share_distance = p_share_distance,
         share_duration = p_share_duration, share_heart = p_share_heart,
         share_plan = p_share_plan, share_routine = p_share_routine, share_steps = p_share_steps,
         consented_at = now()
   where group_id = p_group and user_id = auth.uid();
  if not found then raise exception 'not a member'; end if;
end;
$$;

-- ── Group "today" ───────────────────────────────────────────────────────────
-- One row per member, each in their own time zone: today's planned workouts,
-- their Mon–Sun week, the block they're in, race countdown and steps. Only
-- what that member shares with this group; everything else comes back NULL
-- with the share flag false, so the app can say "not shared" instead of zero.
create or replace function public.group_today(p_group uuid, p_tz text)
returns table (user_id uuid, member_name text, is_me boolean,
               shares_routine boolean, shares_steps boolean, shares_plan boolean,
               local_today date, race_name text, race_date date, block_name text,
               today jsonb, week jsonb,
               steps_today int, steps_week_avg int, steps_days int)
language sql stable security definer set search_path = public, pg_temp as $$
  with mem as (
    select m.*, coalesce(nullif(btrim(p.name), ''), 'Member') as member_name,
           (now() at time zone coalesce(p.timezone, p_tz, 'UTC'))::date as d
      from group_members m left join profiles p on p.user_id = m.user_id
     where m.group_id = p_group and public.is_group_member(p_group)
  )
  select mem.user_id, mem.member_name, mem.user_id = auth.uid(),
         mem.share_routine, mem.share_steps, mem.share_plan, mem.d,
         case when mem.share_plan then tp.race_name end,
         case when mem.share_plan then tp.race_date end,
         case when mem.share_routine then
           (select b.name from plan_blocks b where b.plan_id = tp.id and mem.d between b.start_date and b.end_date
             order by b.start_date limit 1) end,
         case when mem.share_routine then
           coalesce((select jsonb_agg(jsonb_build_object(
                      'discipline', w.discipline, 'title', w.title, 'status', w.status, 'required', w.required,
                      'duration_s', w.duration_s, 'distance_m', w.distance_m) order by w.sort, w.title)
                       from planned_workouts w
                      where w.user_id = mem.user_id and w.scheduled_date = mem.d
                        and (w.plan_id is null or w.plan_id = tp.id)), '[]'::jsonb) end,
         case when mem.share_routine then
           coalesce((select jsonb_agg(jsonb_build_object(
                      'date', w.scheduled_date, 'discipline', w.discipline, 'status', w.status, 'required', w.required)
                      order by w.scheduled_date, w.sort)
                       from planned_workouts w
                      where w.user_id = mem.user_id
                        and w.scheduled_date between date_trunc('week', mem.d)::date and date_trunc('week', mem.d)::date + 6
                        and (w.plan_id is null or w.plan_id = tp.id)), '[]'::jsonb) end,
         case when mem.share_steps then
           (select s.steps from daily_steps s where s.user_id = mem.user_id and s.day = mem.d) end,
         case when mem.share_steps then
           (select round(avg(s.steps))::int from daily_steps s
             where s.user_id = mem.user_id and s.day between date_trunc('week', mem.d)::date and mem.d) end,
         case when mem.share_steps then
           (select count(*)::int from daily_steps s
             where s.user_id = mem.user_id and s.day between date_trunc('week', mem.d)::date and mem.d) end
    from mem
    left join lateral (
      select t.id, t.race_name, t.race_date from training_plans t
       where t.user_id = mem.user_id and t.status in ('active','paused')
       order by t.created_at desc limit 1
    ) tp on true
   order by mem.user_id = auth.uid() desc, mem.member_name
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_group_v2(text, text, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'join_group_v2(text, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'update_group_sharing_v2(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'group_today(uuid, text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
