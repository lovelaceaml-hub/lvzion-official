-- Undo of supabase/migrations/20261227030000_worship_manage_grant_first.sql.
-- Puts the two questions back in their earlier order. The answer is the same either way; only the speed changes.
-- Afterwards, mark the migration as reverted in the ledger.
begin;
set local lock_timeout='5s';
create or replace function app_private.worship_can_manage(p_actor uuid,p_duty text) returns boolean
language sql stable set search_path='' as $$
 select p_actor is not null and app_private.module_allowed(p_actor,app_private.worship_module_id()) and exists(select 1 from app_private.worship_duties d where d.id=p_duty)
 and (app_private.is_owner(p_actor) or (exists(
  select 1 from app_private.worship_duties d join app_private.worship_departments wd on wd.department_key=d.department_key
  where d.id=p_duty and app_private.manages_department(p_actor,wd.department_id)
 ) and exists(select 1 from app_private.module_access_grants g where g.member_id=p_actor and g.module_id=app_private.worship_module_id() and g.permission='manager' and g.ended_at is null and g.granted_at<=now())))
$$;
commit;
