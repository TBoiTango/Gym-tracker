-- ═══════════════════════════════════════════════════════════════════════════
-- Phase 2A — Delete my account (Apple App Store guideline 5.1.1(v)).
--
-- Additive only (one function). Rollback:
--   supabase/rollback/<this version>_phase2a_delete_account.down.sql
--
-- delete_my_account(confirm_email) permanently deletes the CALLER's account.
-- Every table holding a user's data references auth.users ON DELETE CASCADE,
-- so deleting the auth user removes profiles, plans, workouts, lifting logs,
-- goals, imports, group memberships, reactions, comments, RSVPs and the
-- sign-in itself. It can only ever act on auth.uid(): no argument names a user.
--
-- Groups other people are still in must survive the owner leaving:
--  • a group the caller owns passes to its longest-standing admin, else its
--    longest-standing member;
--  • groups.created_by (ON DELETE CASCADE) is moved to the current owner so
--    deleting the creator does not delete a group that others still use;
--  • a group with no other members is deleted along with the account.
-- Events the caller created and invites they issued are removed.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.delete_my_account(confirm_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  my_email text;
  g record;
  heir uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select email into my_email from auth.users where id = uid;
  if my_email is null or lower(trim(coalesce(confirm_email, ''))) <> lower(my_email) then
    raise exception 'confirmation does not match' using errcode = '22023';
  end if;

  -- Hand over groups the caller owns, or delete them if nobody else is in them.
  for g in select gm.group_id from group_members gm where gm.user_id = uid and gm.role = 'owner' loop
    select m.user_id into heir
      from group_members m
     where m.group_id = g.group_id and m.user_id <> uid
     order by (m.role = 'admin') desc, m.joined_at asc
     limit 1;
    if heir is null then
      delete from groups where id = g.group_id;
    else
      update group_members set role = 'member' where group_id = g.group_id and user_id = uid;
      update group_members set role = 'owner'  where group_id = g.group_id and user_id = heir;
    end if;
  end loop;

  -- Groups the caller created but no longer owns: point created_by at the owner.
  update groups gr
     set created_by = gm.user_id
    from group_members gm
   where gr.created_by = uid and gm.group_id = gr.id and gm.role = 'owner' and gm.user_id <> uid;

  -- Everything else cascades from the auth user.
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
