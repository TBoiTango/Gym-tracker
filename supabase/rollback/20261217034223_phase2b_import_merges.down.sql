-- Rollback for Phase 2B (import merges). Drops only the table that migration created.
-- Values already merged into activities stay; restore them from backup_20261216_2b if needed.
drop table if exists public.activity_merges;
