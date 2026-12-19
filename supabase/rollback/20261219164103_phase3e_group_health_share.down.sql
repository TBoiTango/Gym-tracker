-- Rollback for phase 3E. Drops the v3 functions, group_health and the share_health column.
drop function if exists public.group_health(uuid, text);
drop function if exists public.update_group_sharing_v3(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
drop function if exists public.join_group_v3(text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
drop function if exists public.create_group_v3(text, text, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
alter table public.group_members drop column if exists share_health;
