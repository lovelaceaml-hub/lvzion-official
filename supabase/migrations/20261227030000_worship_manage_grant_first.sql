-- Worship Duty: ask "does this member hold the manager grant" before "does this member manage the department".
--
-- app_private.worship_can_manage needs both, for everyone but the owner. It asked the costly one first (who
-- manages a department, several helper calls) and the cheap one second (one row in the grants table), so every
-- ordinary member paid for the costly question on every duty, only to be refused by the cheap one. The Talk dot
-- on every page, Talk's lists, the board and search all go through it. Only the order of the two questions
-- changes; both must still hold, so the answer is the same for everyone.
-- Undo: scripts/rollback/worship-manage-grant-first.sql.
begin;
set local lock_timeout='5s';

do $guard$
declare current text:=regexp_replace(pg_get_functiondef('app_private.worship_can_manage(uuid,text)'::regprocedure),'\s+','','g');
begin
 if position('and(app_private.is_owner(p_actor)or(exists(select1fromapp_private.worship_dutiesdjoinapp_private.worship_departmentswdonwd.department_key=d.department_keywhered.id=p_dutyandapp_private.manages_department(p_actor,wd.department_id))andexists(select1fromapp_private.module_access_grantsgwhereg.member_id=p_actorandg.module_id=app_private.worship_module_id()andg.permission=''manager''andg.ended_atisnullandg.granted_at<=now())))' in current)=0
  or position('selectp_actorisnotnullandapp_private.module_allowed(p_actor,app_private.worship_module_id())andexists(select1fromapp_private.worship_dutiesdwhered.id=p_duty)and(' in current)=0 then
  raise exception 'worship_manage_grant_first: worship_can_manage is not the function this change was written for';
 end if;
end $guard$;

create or replace function app_private.worship_can_manage(p_actor uuid,p_duty text) returns boolean
language sql stable set search_path='' as $$
 select p_actor is not null and app_private.module_allowed(p_actor,app_private.worship_module_id()) and exists(select 1 from app_private.worship_duties d where d.id=p_duty)
 and (app_private.is_owner(p_actor) or (exists(select 1 from app_private.module_access_grants g where g.member_id=p_actor and g.module_id=app_private.worship_module_id() and g.permission='manager' and g.ended_at is null and g.granted_at<=now())
 and exists(
  select 1 from app_private.worship_duties d join app_private.worship_departments wd on wd.department_key=d.department_key
  where d.id=p_duty and app_private.manages_department(p_actor,wd.department_id)
 )))
$$;

commit;
