-- Talk: a quicker "which spaces are mine". The answer does not change.
--
-- The rule was asked for every one of the 80 spaces, about 3 ms each, on every Talk list, Talk settings
-- and Little's Talk search. Now the spaces a member could possibly have are picked first with plain lookups
-- (their own group and unit, the groups and units they lead, their departments), and the unchanged rule
-- app_private.talk_my_space is asked only for those. The first step only ever leaves out spaces the rule
-- would refuse.
begin;

do $guard$ begin
 if position('where app_private.talk_my_space(p_member,s)' in pg_get_functiondef('app_private.talk_my_spaces(uuid)'::regprocedure))=0
 then raise exception 'talk_my_spaces_fast: the current function is not the one this change was written for';end if;
end $guard$;

create or replace function app_private.talk_my_spaces(p_member uuid) returns setof app_private.talk_spaces
language sql stable set search_path='' as $$
 with placed as (select p.group_id,p.unit_id from public.member_placements p where p.member_id=p_member and p.ended_at is null),
 led as (select r.role_key,coalesce(r.unit_id,r.group_id,r.department_id) scope from app_private.role_assignments r
  where r.member_id=p_member and r.ended_at is null and r.role_key in ('group_leader','unit_leader')),
 may_manage as (select app_private.is_owner(p_member) or exists(select 1 from app_private.module_access_grants g
  where g.member_id=p_member and g.permission='manager' and g.ended_at is null) yes)
 select (q.s).* from (select s from app_private.talk_spaces s where case s.kind
   when 'group' then s.group_id in (select group_id from placed) or s.group_id in (select scope from led where role_key='group_leader')
   when 'unit' then s.unit_id in (select unit_id from placed) or s.unit_id in (select scope from led where role_key='unit_leader')
    or exists(select 1 from public.church_units u where u.id=s.unit_id and u.group_id in (select scope from led where role_key='group_leader'))
   when 'group_leaders' then exists(select 1 from led)
   when 'department' then (select yes from may_manage) or exists(select 1 from app_private.worship_departments w
    join public.department_memberships dm on dm.department_id=w.department_id and dm.member_id=p_member and dm.ended_at is null
    where w.department_key=s.department_key)
   else true end
  offset 0) q
 where app_private.talk_my_space(p_member,q.s)
$$;

commit;
