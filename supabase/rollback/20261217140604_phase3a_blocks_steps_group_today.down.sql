-- Rollback for Phase 3A. Restore adapted workouts first so nothing is lost:
-- every workout still carrying before_block gets its original values back.
update public.planned_workouts w
   set title = coalesce(w.before_block->>'title', w.title),
       discipline = coalesce(w.before_block->>'discipline', w.discipline),
       duration_s = (w.before_block->>'duration_s')::int,
       distance_m = (w.before_block->>'distance_m')::numeric,
       intensity = w.before_block->>'intensity',
       instructions = w.before_block->>'instructions',
       environment = w.before_block->>'environment',
       steps = w.before_block->'steps'
 where w.before_block is not null and w.status = 'planned';

drop function if exists public.group_today(uuid, text);
drop function if exists public.update_group_sharing_v2(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
drop function if exists public.join_group_v2(text, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
drop function if exists public.create_group_v2(text, text, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
alter table public.group_members drop column if exists share_steps;
alter table public.group_members drop column if exists share_routine;
drop table if exists public.daily_steps;
alter table public.planned_workouts drop column if exists before_block;
alter table public.planned_workouts drop column if exists block_id;
drop table if exists public.plan_blocks;
-- Note: workouts removed by an 'off' block without push-back live in
-- plan_blocks.removed; copy them out before dropping the table if any exist.
