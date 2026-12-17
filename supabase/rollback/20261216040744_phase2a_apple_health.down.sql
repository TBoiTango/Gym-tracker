-- Rollback for Phase 2A (Apple Health import). Drops only objects that migration created.
-- Imported activities stay; only their external ids and the unique key go.
drop table if exists public.health_connections;
drop table if exists public.activity_import_skips;
alter table public.activities drop constraint if exists activities_user_source_external_key;
alter table public.activities drop column if exists external_id;
