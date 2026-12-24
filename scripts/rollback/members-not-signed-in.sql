-- Undo of 20261225080000_members_not_signed_in.sql. Nothing else uses it; Manage, Members then says that who has signed in could not load.
begin;
drop function if exists public.members_not_signed_in();
commit;
