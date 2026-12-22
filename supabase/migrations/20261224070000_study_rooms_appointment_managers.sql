-- sr-d10: current group leaders, unit leaders and pastoral staff manage Study Rooms.
-- Scope this rule to Rooms. The generic module manager check still handles explicit grants and owners.
-- Rollback: restore study_is_manager from 20261024170000 and restore the original canManage expression below.
begin;

create or replace function app_private.study_is_manager(p_actor uuid)
returns boolean language sql stable set search_path='' as $$
 select app_private.has_member_account(p_actor) and exists (
  select 1 from app_private.app_modules m
  where m.module_key='study-rooms' and m.status='approved' and m.approved_at is not null
    and (
     app_private.module_manager(p_actor,m.id)
     or exists (
      select 1 from app_private.role_assignments r
      join public.members actor on actor.id=r.member_id and actor.status='active'
      left join public.church_units u on u.id=r.unit_id and u.is_active
      left join public.church_groups g on g.id=coalesce(r.group_id,u.group_id) and g.is_active
      left join public.age_categories a on a.id=g.age_category_id and a.is_active
      where r.member_id=p_actor and r.appointed_at<=now() and r.ended_at is null
        and (r.role_key='pastoral_staff'
          or (r.role_key in ('group_leader','unit_leader') and a.id is not null))
     )
    )
 )
$$;
revoke all on function app_private.study_is_manager(uuid) from public,anon,authenticated,service_role;

-- Home and Manage share this feed. Keep all other modules on their existing permission rule.
do $home$
declare
 definition text:=pg_get_functiondef('app_private.member_module_home()'::regprocedure);
 old_expression constant text:=$match$'canManage',app_private.module_manager(actor,m.id)$match$;
 new_expression constant text:=$match$'canManage',case when m.module_key='study-rooms' then app_private.study_is_manager(actor)
     else app_private.module_manager(actor,m.id) end$match$;
begin
 if cardinality(string_to_array(definition,old_expression))<>2 then
  raise exception 'Study Rooms manager migration: unexpected Home module permission expression';
 end if;
 execute replace(definition,old_expression,new_expression);
end
$home$;

commit;
