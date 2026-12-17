-- Rollback for Phase 3B. Drops synced health metrics (they can be read again
-- from Apple Health) and any weight entered by hand: export first if needed.
alter table public.health_connections drop column if exists metrics_synced_at;
alter table public.profiles drop column if exists weight_goal_kg;
alter table public.profiles drop column if exists track_weight;
drop table if exists public.health_daily;
