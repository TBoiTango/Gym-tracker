-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 1D — Groups: private training groups, invites, per-member sharing
-- settings, activity feed with reactions/comments, consistency leaderboard,
-- group calendar with RSVPs.
--
-- Additive only. Rollback: supabase/rollback/<this version>_phase1d_groups.down.sql
--
-- Privacy model
--  • Members never get RLS access to each other's activities, plans or profiles.
--    The feed / leaderboard / member list come from SECURITY DEFINER functions
--    that first check the caller is a member, then return ONLY the categories
--    each athlete has switched on for that group (share_* flags). Turning a
--    flag off hides that data immediately — nothing is copied anywhere.
--  • Joining a group is an explicit consent step: the join call records the
--    athlete's chosen flags and consented_at.
--  • Being a group owner/admin gives no extra access to anyone's data.
--  • Provider restrictions win over consent: Strava-sourced activities are
--    never shown to other people.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  description text check (description is null or char_length(description) <= 300),
  race_name   text check (race_name is null or char_length(race_name) <= 80),
  race_date   date,
  created_by  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id       uuid not null references public.groups(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  role           text not null default 'member' check (role in ('owner','admin','member')),
  joined_at      timestamptz not null default now(),
  consented_at   timestamptz not null default now(),
  share_workouts boolean not null default true,   -- workouts appear in feed + leaderboard at all
  share_distance boolean not null default true,   -- distance and pace
  share_duration boolean not null default true,   -- time
  share_heart    boolean not null default true,   -- heart rate and power
  share_plan     boolean not null default true,   -- plan name, race date, key workouts done
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);
create unique index if not exists group_members_one_owner on public.group_members (group_id) where role = 'owner';

create table if not exists public.group_invites (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  token_hash  text not null unique,               -- sha256 of the link token; the token itself is never stored
  created_by  uuid not null references auth.users(id) on delete cascade,
  expires_at  timestamptz not null,
  max_uses    int check (max_uses is null or max_uses > 0),
  uses        int not null default 0,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists group_invites_group_idx on public.group_invites (group_id);

create table if not exists public.group_reactions (
  group_id    uuid not null references public.groups(id) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('clap','fire','strong')),
  created_at  timestamptz not null default now(),
  primary key (group_id, activity_id, user_id, kind)
);
create index if not exists group_reactions_activity_idx on public.group_reactions (group_id, activity_id);

create table if not exists public.group_comments (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists group_comments_activity_idx on public.group_comments (group_id, activity_id, created_at);

create table if not exists public.group_events (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  created_by  uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 80),
  discipline  text check (discipline is null or discipline in ('swim','bike','run','strength','brick','other')),
  starts_at   timestamptz not null,
  location    text check (location is null or char_length(location) <= 120),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_at  timestamptz not null default now()
);
create index if not exists group_events_group_idx on public.group_events (group_id, starts_at);

create table if not exists public.group_event_rsvps (
  event_id    uuid not null references public.group_events(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  status      text not null check (status in ('going','maybe','no')),
  updated_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public.group_role(p_group uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select role from group_members where group_id = p_group and user_id = auth.uid()
$$;

create or replace function public.is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from group_members where group_id = p_group and user_id = auth.uid())
$$;

-- Activities that may be shown inside a group: the athlete shares workouts with
-- that group, it happened from the week they joined onwards, and its source
-- allows showing it to other people.
create or replace function public.group_shareable_source(p_source text)
returns boolean language sql immutable set search_path = public, pg_temp as $$
  select coalesce(p_source, '') not like 'import:strava%'
$$;

create or replace function public.activity_visible_in_group(p_group uuid, p_activity uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_group_member(p_group) and exists (
    select 1
      from activities a
      join group_members m on m.group_id = p_group and m.user_id = a.user_id
     where a.id = p_activity
       and m.share_workouts
       and a.started_at >= date_trunc('week', m.joined_at)
       and public.group_shareable_source(a.source)
  )
$$;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.groups            enable row level security;
alter table public.group_members     enable row level security;
alter table public.group_invites     enable row level security;
alter table public.group_reactions   enable row level security;
alter table public.group_comments    enable row level security;
alter table public.group_events      enable row level security;
alter table public.group_event_rsvps enable row level security;

-- groups: members read; owner/admin edit details; owner deletes. Created via create_group().
drop policy if exists "Members read" on public.groups;
create policy "Members read" on public.groups for select using (public.is_group_member(id));
drop policy if exists "Admins update" on public.groups;
create policy "Admins update" on public.groups for update
  using (public.group_role(id) in ('owner','admin')) with check (public.group_role(id) in ('owner','admin'));
drop policy if exists "Owner deletes" on public.groups;
create policy "Owner deletes" on public.groups for delete using (public.group_role(id) = 'owner');

-- group_members: co-members can see who is in the group, their role and what
-- they share (not the data itself). All changes go through functions.
drop policy if exists "Members read" on public.group_members;
create policy "Members read" on public.group_members for select using (public.is_group_member(group_id));

-- group_invites: owner/admin only. Created / revoked through functions.
drop policy if exists "Admins read" on public.group_invites;
create policy "Admins read" on public.group_invites for select using (public.group_role(group_id) in ('owner','admin'));

-- reactions + comments
drop policy if exists "Members read" on public.group_reactions;
create policy "Members read" on public.group_reactions for select using (public.is_group_member(group_id));
drop policy if exists "React to visible activity" on public.group_reactions;
create policy "React to visible activity" on public.group_reactions for insert
  with check (user_id = (select auth.uid()) and public.activity_visible_in_group(group_id, activity_id));
drop policy if exists "Remove own reaction" on public.group_reactions;
create policy "Remove own reaction" on public.group_reactions for delete using (user_id = (select auth.uid()));

drop policy if exists "Members read" on public.group_comments;
create policy "Members read" on public.group_comments for select using (public.is_group_member(group_id));
drop policy if exists "Comment on visible activity" on public.group_comments;
create policy "Comment on visible activity" on public.group_comments for insert
  with check (user_id = (select auth.uid()) and public.activity_visible_in_group(group_id, activity_id));
drop policy if exists "Delete own or moderate" on public.group_comments;
create policy "Delete own or moderate" on public.group_comments for delete
  using (user_id = (select auth.uid()) or public.group_role(group_id) in ('owner','admin'));

-- events + RSVPs
drop policy if exists "Members read" on public.group_events;
create policy "Members read" on public.group_events for select using (public.is_group_member(group_id));
drop policy if exists "Members create" on public.group_events;
create policy "Members create" on public.group_events for insert
  with check (created_by = (select auth.uid()) and public.is_group_member(group_id));
drop policy if exists "Creator or admin edits" on public.group_events;
create policy "Creator or admin edits" on public.group_events for update
  using (created_by = (select auth.uid()) or public.group_role(group_id) in ('owner','admin'))
  with check (public.is_group_member(group_id));
drop policy if exists "Creator or admin deletes" on public.group_events;
create policy "Creator or admin deletes" on public.group_events for delete
  using (created_by = (select auth.uid()) or public.group_role(group_id) in ('owner','admin'));

drop policy if exists "Members read" on public.group_event_rsvps;
create policy "Members read" on public.group_event_rsvps for select
  using (exists (select 1 from public.group_events e where e.id = event_id and public.is_group_member(e.group_id)));
drop policy if exists "Own RSVP" on public.group_event_rsvps;
create policy "Own RSVP" on public.group_event_rsvps for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.group_events e where e.id = event_id and public.is_group_member(e.group_id)));

-- ── Group lifecycle ─────────────────────────────────────────────────────────
create or replace function public.create_group(
  p_name text, p_description text, p_race_name text, p_race_date date,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (select count(*) from group_members where user_id = auth.uid()) >= 20 then
    raise exception 'group limit reached';
  end if;
  insert into groups (name, description, race_name, race_date, created_by)
  values (btrim(p_name), nullif(btrim(p_description), ''), nullif(btrim(p_race_name), ''), p_race_date, auth.uid())
  returning id into g;
  insert into group_members (group_id, user_id, role, share_workouts, share_distance, share_duration, share_heart, share_plan)
  values (g, auth.uid(), 'owner', p_share_workouts, p_share_distance, p_share_duration, p_share_heart, p_share_plan);
  return g;
end;
$$;

-- Returns the plain token once; only its hash is stored.
create or replace function public.create_group_invite(p_group uuid, p_days int, p_max_uses int)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare tok text;
begin
  if public.group_role(p_group) not in ('owner','admin') then raise exception 'not allowed'; end if;
  if p_days is null or p_days not between 1 and 30 then raise exception 'invalid expiry'; end if;
  if p_max_uses is not null and p_max_uses not between 1 and 50 then raise exception 'invalid uses'; end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into group_invites (group_id, token_hash, created_by, expires_at, max_uses)
  values (p_group, encode(sha256(convert_to(tok, 'UTF8')), 'hex'), auth.uid(), now() + make_interval(days => p_days), p_max_uses);
  return tok;
end;
$$;

create or replace function public.revoke_group_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update group_invites set revoked_at = now()
   where id = p_invite and public.group_role(group_id) in ('owner','admin') and revoked_at is null;
end;
$$;

-- What an invitee may see before joining: the group's name, size and race.
create or replace function public.group_invite_preview(p_token text)
returns table (group_id uuid, name text, description text, race_name text, race_date date,
               member_count int, valid boolean, already_member boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select g.id, g.name, g.description, g.race_name, g.race_date,
         (select count(*)::int from group_members m where m.group_id = g.id),
         (i.revoked_at is null and i.expires_at > now() and (i.max_uses is null or i.uses < i.max_uses)),
         exists (select 1 from group_members m where m.group_id = g.id and m.user_id = auth.uid())
    from group_invites i
    join groups g on g.id = i.group_id
   where auth.uid() is not null
     and i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

create or replace function public.join_group(p_token text,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare inv group_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from group_invites
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
   for update;
  if not found or inv.revoked_at is not null or inv.expires_at <= now()
     or (inv.max_uses is not null and inv.uses >= inv.max_uses) then
    raise exception 'invite invalid';
  end if;
  if exists (select 1 from group_members where group_id = inv.group_id and user_id = auth.uid()) then
    return inv.group_id;
  end if;
  if (select count(*) from group_members where group_id = inv.group_id) >= 50 then
    raise exception 'group full';
  end if;
  insert into group_members (group_id, user_id, role, share_workouts, share_distance, share_duration, share_heart, share_plan)
  values (inv.group_id, auth.uid(), 'member', p_share_workouts, p_share_distance, p_share_duration, p_share_heart, p_share_plan);
  update group_invites set uses = uses + 1 where id = inv.id;
  return inv.group_id;
end;
$$;

create or replace function public.update_group_sharing(p_group uuid,
  p_share_workouts boolean, p_share_distance boolean, p_share_duration boolean,
  p_share_heart boolean, p_share_plan boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update group_members
     set share_workouts = p_share_workouts, share_distance = p_share_distance,
         share_duration = p_share_duration, share_heart = p_share_heart,
         share_plan = p_share_plan, consented_at = now()
   where group_id = p_group and user_id = auth.uid();
  if not found then raise exception 'not a member'; end if;
end;
$$;

-- Leaving removes the athlete's reactions and comments in that group too.
create or replace function public.leave_group(p_group uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r text := public.group_role(p_group);
begin
  if r is null then raise exception 'not a member'; end if;
  if r = 'owner' then
    if exists (select 1 from group_members where group_id = p_group and user_id <> auth.uid()) then
      raise exception 'transfer ownership first';
    end if;
    delete from groups where id = p_group;
    return;
  end if;
  delete from group_reactions where group_id = p_group and user_id = auth.uid();
  delete from group_comments  where group_id = p_group and user_id = auth.uid();
  delete from group_event_rsvps where user_id = auth.uid()
     and event_id in (select id from group_events where group_id = p_group);
  delete from group_members where group_id = p_group and user_id = auth.uid();
end;
$$;

create or replace function public.remove_group_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare me text := public.group_role(p_group);
        them text;
begin
  select role into them from group_members where group_id = p_group and user_id = p_user;
  if them is null then raise exception 'not a member'; end if;
  if p_user = auth.uid() or them = 'owner' or me is null or me = 'member' or (me = 'admin' and them = 'admin') then
    raise exception 'not allowed';
  end if;
  delete from group_reactions where group_id = p_group and user_id = p_user;
  delete from group_comments  where group_id = p_group and user_id = p_user;
  delete from group_event_rsvps where user_id = p_user
     and event_id in (select id from group_events where group_id = p_group);
  delete from group_members where group_id = p_group and user_id = p_user;
end;
$$;

-- Owner only: make someone admin / member, or hand over ownership.
create or replace function public.set_group_role(p_group uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.group_role(p_group) <> 'owner' or p_user = auth.uid() then raise exception 'not allowed'; end if;
  if p_role not in ('owner','admin','member') then raise exception 'invalid role'; end if;
  if not exists (select 1 from group_members where group_id = p_group and user_id = p_user) then
    raise exception 'not a member';
  end if;
  if p_role = 'owner' then
    update group_members set role = 'admin' where group_id = p_group and user_id = auth.uid();
  end if;
  update group_members set role = p_role where group_id = p_group and user_id = p_user;
end;
$$;

-- ── Reading shared data ─────────────────────────────────────────────────────
-- Members, their role, what they share and (if share_plan) their plan/race.
create or replace function public.group_member_list(p_group uuid)
returns table (user_id uuid, name text, role text, joined_at timestamptz, is_me boolean,
               share_workouts boolean, share_distance boolean, share_duration boolean,
               share_heart boolean, share_plan boolean,
               plan_name text, race_name text, race_date date)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.user_id, coalesce(nullif(btrim(p.name), ''), 'Member'), m.role, m.joined_at, m.user_id = auth.uid(),
         m.share_workouts, m.share_distance, m.share_duration, m.share_heart, m.share_plan,
         case when m.share_plan then tp.name end,
         case when m.share_plan then tp.race_name end,
         case when m.share_plan then tp.race_date end
    from group_members m
    left join profiles p on p.user_id = m.user_id
    left join lateral (
      select t.name, t.race_name, t.race_date from training_plans t
       where t.user_id = m.user_id and t.status in ('active','paused')
       order by t.created_at desc limit 1
    ) tp on true
   where m.group_id = p_group and public.is_group_member(p_group)
   order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.joined_at
$$;

-- Feed: newest first, only what each athlete shares. Hidden categories come
-- back as NULL with the share flag false, so the app can say "hidden" instead
-- of showing a blank or a zero.
create or replace function public.group_feed(p_group uuid, p_before timestamptz default null, p_limit int default 30)
returns table (activity_id uuid, user_id uuid, member_name text, is_me boolean,
               type text, environment text, title text, started_at timestamptz,
               duration_s int, distance_m numeric, avg_hr int, max_hr int, avg_power_w int,
               from_plan boolean, segments jsonb,
               shows_distance boolean, shows_duration boolean, shows_heart boolean,
               reactions jsonb, my_reactions text[], comment_count int)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.user_id, coalesce(nullif(btrim(p.name), ''), 'Member'), a.user_id = auth.uid(),
         a.type, a.environment, a.title, a.started_at,
         case when m.share_duration then a.duration_s end,
         case when m.share_distance then a.distance_m end,
         case when m.share_heart then a.avg_hr end,
         case when m.share_heart then a.max_hr end,
         case when m.share_heart then a.avg_power_w end,
         case when m.share_plan then a.planned_workout_id is not null end,
         (select jsonb_agg(jsonb_build_object(
                   'type', s.type,
                   'duration_s', case when m.share_duration then s.duration_s end,
                   'distance_m', case when m.share_distance then s.distance_m end) order by s.seq)
            from activity_segments s where s.activity_id = a.id),
         m.share_distance, m.share_duration, m.share_heart,
         coalesce((select jsonb_object_agg(kind, n) from (
                     select r.kind, count(*) n from group_reactions r
                      where r.group_id = p_group and r.activity_id = a.id group by r.kind) x), '{}'::jsonb),
         coalesce((select array_agg(r.kind) from group_reactions r
                    where r.group_id = p_group and r.activity_id = a.id and r.user_id = auth.uid()), '{}'),
         (select count(*)::int from group_comments c where c.group_id = p_group and c.activity_id = a.id)
    from group_members m
    join activities a on a.user_id = m.user_id
    left join profiles p on p.user_id = m.user_id
   where m.group_id = p_group
     and public.is_group_member(p_group)
     and m.share_workouts
     and a.started_at >= date_trunc('week', m.joined_at)
     and public.group_shareable_source(a.source)
     and (p_before is null or a.started_at < p_before)
   order by a.started_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

-- Consistency leaderboard for [p_from, p_to] (inclusive local dates; each
-- athlete's own time zone, falling back to p_tz). Every member appears; totals
-- they don't share come back NULL.
create or replace function public.group_leaderboard(p_group uuid, p_from date, p_to date, p_tz text)
returns table (user_id uuid, member_name text, is_me boolean, shares_workouts boolean,
               active_days int, sessions int, duration_s bigint,
               swim_m numeric, bike_m numeric, run_m numeric,
               key_done int, key_required int)
language sql stable security definer set search_path = public, pg_temp as $$
  with mem as (
    select m.*, coalesce(nullif(btrim(p.name), ''), 'Member') as member_name,
           coalesce(p.timezone, p_tz, 'UTC') as tz
      from group_members m left join profiles p on p.user_id = m.user_id
     where m.group_id = p_group and public.is_group_member(p_group)
  ),
  acts as (
    select a.*, mem.user_id as uid, (a.started_at at time zone mem.tz)::date as local_day
      from mem join activities a on a.user_id = mem.user_id
     where mem.share_workouts
       and a.started_at >= date_trunc('week', mem.joined_at)
       and public.group_shareable_source(a.source)
       and (a.started_at at time zone mem.tz)::date between p_from and p_to
  ),
  dist as (   -- brick legs count toward their own sport
    select uid, type, distance_m from acts where type in ('swim','bike','run')
    union all
    select acts.uid, s.type, s.distance_m from acts join activity_segments s on s.activity_id = acts.id
     where acts.type = 'brick' and s.type in ('swim','bike','run')
  ),
  plan as (
    select pw.user_id as uid,
           count(*) filter (where pw.status in ('completed','partial'))::int as done,
           count(*)::int as req
      from planned_workouts pw join mem on mem.user_id = pw.user_id
     where mem.share_plan and pw.required
       and pw.scheduled_date between p_from and p_to
       and exists (select 1 from training_plans t where t.id = pw.plan_id and t.status in ('active','paused'))
     group by pw.user_id
  )
  select mem.user_id, mem.member_name, mem.user_id = auth.uid(), mem.share_workouts,
         case when mem.share_workouts then (select count(distinct local_day)::int from acts where acts.uid = mem.user_id) end,
         case when mem.share_workouts then (select count(*)::int from acts where acts.uid = mem.user_id) end,
         case when mem.share_workouts and mem.share_duration
              then (select coalesce(sum(duration_s), 0)::bigint from acts where acts.uid = mem.user_id) end,
         case when mem.share_workouts and mem.share_distance
              then (select sum(distance_m) from dist where dist.uid = mem.user_id and dist.type = 'swim') end,
         case when mem.share_workouts and mem.share_distance
              then (select sum(distance_m) from dist where dist.uid = mem.user_id and dist.type = 'bike') end,
         case when mem.share_workouts and mem.share_distance
              then (select sum(distance_m) from dist where dist.uid = mem.user_id and dist.type = 'run') end,
         plan.done, plan.req
    from mem left join plan on plan.uid = mem.user_id
$$;

-- ── Grants ──────────────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'group_role(uuid)', 'is_group_member(uuid)', 'activity_visible_in_group(uuid, uuid)',
    'create_group(text, text, text, date, boolean, boolean, boolean, boolean, boolean)',
    'create_group_invite(uuid, int, int)', 'revoke_group_invite(uuid)',
    'group_invite_preview(text)',
    'join_group(text, boolean, boolean, boolean, boolean, boolean)',
    'update_group_sharing(uuid, boolean, boolean, boolean, boolean, boolean)',
    'leave_group(uuid)', 'remove_group_member(uuid, uuid)', 'set_group_role(uuid, uuid, text)',
    'group_member_list(uuid)', 'group_feed(uuid, timestamptz, int)',
    'group_leaderboard(uuid, date, date, text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
