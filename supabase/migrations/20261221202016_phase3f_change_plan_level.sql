-- Phase 3F — Change the level of a running plan.
-- Additive only: one new function, no table changes.
-- Rollback: supabase/rollback/<this version>_phase3f_change_plan_level.down.sql
--
-- plan_replace_workouts swaps a plan's unfinished workouts for new ones in one
-- transaction, so a failure can never leave a half-changed calendar. It runs
-- as the caller (RLS applies), only ever deletes workouts still 'planned',
-- and refuses if the plan's template key changed since it was read (which
-- also makes a double tap harmless).
create or replace function public.plan_replace_workouts(
  p_plan uuid, p_from_key text, p_to_key text, p_name text,
  p_remove uuid[], p_rows jsonb, p_set_aside jsonb, p_phases jsonb)
returns int language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  perform 1 from training_plans
   where id = p_plan and user_id = auth.uid() and status in ('active','paused') and template_key = p_from_key
   for update;
  if not found then raise exception 'plan changed'; end if;

  delete from planned_workouts
   where plan_id = p_plan and user_id = auth.uid() and status = 'planned' and id = any(p_remove);

  insert into planned_workouts (plan_id, user_id, plan_week, scheduled_date, original_date, discipline, title, instructions,
                                duration_s, distance_m, intensity, environment, required, steps, sort, block_id, before_block)
  select p_plan, auth.uid(), r.plan_week, r.scheduled_date, r.original_date, r.discipline, r.title, r.instructions,
         r.duration_s, r.distance_m, r.intensity, r.environment, r.required, nullif(r.steps, 'null'::jsonb), r.sort,
         r.block_id, nullif(r.before_block, 'null'::jsonb)
    from jsonb_to_recordset(p_rows) as r(plan_week int, scheduled_date date, original_date date, discipline text, title text,
         instructions text, duration_s int, distance_m numeric, intensity text, environment text, required boolean,
         steps jsonb, sort int, block_id uuid, before_block jsonb);
  get diagnostics n = row_count;

  update plan_blocks b set removed = s.removed
    from jsonb_to_recordset(p_set_aside) as s(id uuid, removed jsonb)
   where b.id = s.id and b.plan_id = p_plan and b.user_id = auth.uid();

  update plan_phases f set hours_min = s.hours_min, hours_max = s.hours_max
    from jsonb_to_recordset(p_phases) as s(id uuid, hours_min numeric, hours_max numeric)
   where f.id = s.id and f.plan_id = p_plan and f.user_id = auth.uid();

  update training_plans set template_key = p_to_key, name = p_name, updated_at = now()
   where id = p_plan and user_id = auth.uid();
  return n;
end;
$$;
revoke execute on function public.plan_replace_workouts(uuid, text, text, text, uuid[], jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.plan_replace_workouts(uuid, text, text, text, uuid[], jsonb, jsonb, jsonb) to authenticated;
