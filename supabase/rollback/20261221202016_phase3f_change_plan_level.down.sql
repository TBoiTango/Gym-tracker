-- Rollback for phase 3F. Plans already changed keep their new level.
drop function if exists public.plan_replace_workouts(uuid, text, text, text, uuid[], jsonb, jsonb, jsonb);
