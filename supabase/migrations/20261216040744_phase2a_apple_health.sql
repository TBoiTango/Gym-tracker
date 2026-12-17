-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 2A — Apple Health import (iPhone app).
--
-- Additive only. Rollback: supabase/rollback/<this version>_phase2a_apple_health.down.sql
--
--  • activities.external_id: the provider's own id for an imported workout
--    (the HealthKit UUID). Unique per user + source, so syncing the same
--    workout twice never creates a second row. Manual rows keep NULL, and
--    NULLs never collide.
--  • activity_import_skips: workouts the athlete deleted after import, so a
--    later sync does not bring them back.
--  • health_connections: which health source an athlete has connected and
--    when it last synced. Owner-only, like every other health table.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.activities add column if not exists external_id text
  check (external_id is null or char_length(external_id) between 1 and 128);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'activities_user_source_external_key') then
    alter table public.activities
      add constraint activities_user_source_external_key unique (user_id, source, external_id);
  end if;
end $$;

create table if not exists public.activity_import_skips (
  user_id     uuid not null references auth.users(id) on delete cascade,
  source      text not null check (char_length(source) between 1 and 40),
  external_id text not null check (char_length(external_id) between 1 and 128),
  created_at  timestamptz not null default now(),
  primary key (user_id, source, external_id)
);

create table if not exists public.health_connections (
  user_id         uuid not null references auth.users(id) on delete cascade,
  provider        text not null check (provider in ('apple_health')),
  connected_at    timestamptz not null default now(),
  last_synced_at  timestamptz,
  last_imported   int check (last_imported is null or last_imported >= 0),
  primary key (user_id, provider)
);

alter table public.activity_import_skips enable row level security;
alter table public.health_connections enable row level security;

drop policy if exists activity_import_skips_owner on public.activity_import_skips;
create policy activity_import_skips_owner on public.activity_import_skips
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists health_connections_owner on public.health_connections;
create policy health_connections_owner on public.health_connections
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
