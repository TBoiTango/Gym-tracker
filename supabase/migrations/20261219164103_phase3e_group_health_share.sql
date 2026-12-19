-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 3E — Share recovery and fitness data with a group.
--
-- Additive only. Rollback: supabase/rollback/20261219164103_phase3e_group_health_share.down.sql
-- Backup taken first: backup_20261219_3e.group_members.
--
--  • group_members.share_health: sleep, resting heart rate, HRV and VO2 max
--    from Apple Health. Weight and body fat are never shared.
--    The column defaults to off; the app's create/join screens show every
--    switch (pre-set on) and joining is the member's consent to what is on.
--  • *_v3 group functions take the new switch. v2 stays for older clients.
--  • group_health(): per member, only when that member shares it; otherwise
--    NULLs with shares_health = false so the app says "not shared", not zero.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.group_members add column if not exists share_health boolean not null default false;

create or replace function public.create_group_v3(
  p_name text, p_description text, p_race_name text, p_race_date date,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean,
  p_share_health boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  g := public.create_group_v2(p_name, p_description, p_race_name, p_race_date,
                              p_share_workouts, p_share_distance, p_share_duration, p_share_heart,
                              p_share_plan, p_share_routine, p_share_steps);
  update group_members set share_health = p_share_health where group_id = g and user_id = auth.uid();
  return g;
end;
$$;

create or replace function public.join_group_v3(p_token text,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean,
  p_share_health boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
        was_member boolean;
begin
  select exists (select 1 from group_invites i join group_members m on m.group_id = i.group_id and m.user_id = auth.uid()
                  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')) into was_member;
  g := public.join_group_v2(p_token, p_share_workouts, p_share_distance, p_share_duration, p_share_heart,
                            p_share_plan, p_share_routine, p_share_steps);
  if not was_member then
    update group_members set share_health = p_share_health where group_id = g and user_id = auth.uid();
  end if;
  return g;
end;
$$;

create or replace function public.update_group_sharing_v3(p_group uuid,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean, p_share_routine boolean, p_share_steps boolean,
  p_share_health boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.update_group_sharing_v2(p_group, p_share_workouts, p_share_distance, p_share_duration,
                                         p_share_heart, p_share_plan, p_share_routine, p_share_steps);
  update group_members set share_health = p_share_health where group_id = p_group and user_id = auth.uid();
end;
$$;

-- Latest values in each member's own time zone: last night's sleep and the
-- 7-day average, latest resting HR and HRV (past 7 days) with HRV's 7-day
-- average, and VO2 max from the past 90 days.
create or replace function public.group_health(p_group uuid, p_tz text)
returns table (user_id uuid, member_name text, is_me boolean, shares_health boolean,
               sleep_last_min int, sleep_last_day date, sleep_avg_min int,
               resting_hr int, hrv int, hrv_avg int, vo2max numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with mem as (
    select m.user_id, m.share_health, coalesce(nullif(btrim(p.name), ''), 'Member') as member_name,
           (now() at time zone coalesce(p.timezone, p_tz, 'UTC'))::date as d
      from group_members m left join profiles p on p.user_id = m.user_id
     where m.group_id = p_group and public.is_group_member(p_group)
  ),
  latest as (
    select mem.user_id, h.metric, h.value, h.day,
           row_number() over (partition by mem.user_id, h.metric order by h.day desc) as rn
      from mem join health_daily h on h.user_id = mem.user_id
     where mem.share_health
       and h.metric in ('sleep_min','resting_hr','hrv','vo2max')
       and h.day between mem.d - case when h.metric = 'vo2max' then 90 else 6 end and mem.d
  )
  select mem.user_id, mem.member_name, mem.user_id = auth.uid(), mem.share_health,
         (select round(l.value)::int from latest l where l.user_id = mem.user_id and l.metric = 'sleep_min' and l.rn = 1 and l.day >= mem.d - 1),
         (select l.day from latest l where l.user_id = mem.user_id and l.metric = 'sleep_min' and l.rn = 1 and l.day >= mem.d - 1),
         (select round(avg(l.value))::int from latest l where l.user_id = mem.user_id and l.metric = 'sleep_min'),
         (select round(l.value)::int from latest l where l.user_id = mem.user_id and l.metric = 'resting_hr' and l.rn = 1),
         (select round(l.value)::int from latest l where l.user_id = mem.user_id and l.metric = 'hrv' and l.rn = 1),
         (select round(avg(l.value))::int from latest l where l.user_id = mem.user_id and l.metric = 'hrv'),
         (select round(l.value, 1) from latest l where l.user_id = mem.user_id and l.metric = 'vo2max' and l.rn = 1)
    from mem
   order by mem.user_id = auth.uid() desc, mem.member_name
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_group_v3(text, text, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'join_group_v3(text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'update_group_sharing_v3(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)',
    'group_health(uuid, text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
