-- Sign-in check: the database also refuses an account that is banned in Auth.
--
-- Every member page and route asks public.my_membership_id who the caller is. Since the page no longer asks the
-- Auth server first (the token is checked against the project's signing key instead), this function is the one
-- place that decides. It already refuses a signed-out, ended, disabled, unconfirmed, inactive or unlinked member.
-- A ban was the one thing only the Auth server refused, so it is added here. The app sets no bans and the hosted
-- database held none on 2026-12-24; this only keeps a ban, should one ever be set, working at once.
-- Nothing changes for any member today. Undo: scripts/rollback/sign-in-refuses-banned.sql.
begin;
set local lock_timeout='5s';

do $patch$
declare
 old constant text:='u.email_confirmed_at is not null';
 new constant text:='u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())';
 definition text:=pg_get_functiondef('app_private.own_account_member_id()'::regprocedure);
begin
 if position('banned_until' in definition)>0 or (length(definition)-length(replace(definition,old,'')))/length(old)<>1 then
  raise exception 'sign_in_refuses_banned: own_account_member_id is not the function this change was written for';
 end if;
 execute replace(definition,old,new);
end $patch$;

commit;
