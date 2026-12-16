-- Rollback for Phase 2A account deletion. Removes the function only.
drop function if exists public.delete_my_account(text);
