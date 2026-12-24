-- Undo of supabase/migrations/20261227010000_sign_in_refuses_banned.sql.
-- Takes the ban condition out of the sign-in check again and changes nothing else. No member record is touched.
-- Afterwards, mark the migration as reverted in the ledger.
begin;
set local lock_timeout='5s';
do $undo$
declare
 added constant text:=' and (u.banned_until is null or u.banned_until<=now())';
 definition text:=pg_get_functiondef('app_private.own_account_member_id()'::regprocedure);
begin
 if (length(definition)-length(replace(definition,added,'')))/length(added)<>1 then
  raise exception 'sign-in-refuses-banned undo: the condition is not there exactly once';
 end if;
 execute replace(definition,added,'');
end $undo$;
commit;
