-- Phase 2B: an imported workout that is the same session as one already in
-- the log is merged into it instead of being dropped or duplicated.
-- Additive only. Rollback: supabase/rollback/20261217034223_phase2b_import_merges.down.sql
-- Backup taken before applying: schema backup_20261216_2b (activities,
-- planned_workouts, planned_workout_events).
--
-- activity_merges remembers each imported workout that was merged:
--   * it counts as already imported, so the next sync doesn't check it again;
--   * `fields` holds the values it added, so the merge can be undone (a value
--     the athlete changed since is left alone);
--   * deleting the activity removes the row (cascade); the app first records
--     the import as deleted so it doesn't come back on its own.
create table if not exists public.activity_merges (
  user_id     uuid not null references auth.users(id) on delete cascade,
  source      text not null check (char_length(source) between 1 and 40),
  external_id text not null check (char_length(external_id) between 1 and 128),
  activity_id uuid not null references public.activities(id) on delete cascade,
  fields      jsonb not null default '{}'::jsonb,
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  primary key (user_id, source, external_id)
);
create index if not exists activity_merges_activity_idx on public.activity_merges (activity_id);

alter table public.activity_merges enable row level security;
drop policy if exists activity_merges_owner on public.activity_merges;
create policy activity_merges_owner on public.activity_merges
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
