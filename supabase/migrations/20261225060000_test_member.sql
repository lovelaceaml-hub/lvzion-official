-- A made-up member that only the owner's Studio and the Live check sign in as (Anthony, 2026-12-24: "Do it. Complete it").
-- Its status is 'test', which no list, count, duty choice, match or notice asks for, so a new screen leaves it out unless
-- someone adds it on purpose. Its group is archived for everyone else and open only through the member's own placement.
-- The functions below are the current ones with that one condition added. Undo: scripts/rollback/test-member.sql.
begin;
set local lock_timeout='5s';
alter table public.members drop constraint members_status_check;
alter table public.members add constraint members_status_check check(status in ('intake','active','inactive','test'));
alter table public.church_groups add column is_test boolean not null default false;
alter table public.church_groups add constraint church_groups_test_hidden check(not(is_test and is_active));

CREATE OR REPLACE FUNCTION app_private.own_account_member_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select l.member_id from app_private.account_links l join public.members m on m.id=l.member_id
 join auth.users u on u.id=l.auth_user_id
 join auth.sessions s on s.user_id=l.auth_user_id and s.id::text=(auth.jwt()->>'session_id')
 where l.auth_user_id=(select auth.uid()) and u.email_confirmed_at is not null
 and l.enabled and l.technical_enabled and m.status in ('active','intake','test')
 and s.created_at>=l.session_valid_after and (s.not_after is null or s.not_after>now()) limit 1
$function$;

CREATE OR REPLACE FUNCTION app_private.organization_member_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select m.id from public.members m where m.id=app_private.own_account_member_id()
 and (m.status in ('active','test') or (m.status='intake' and exists(select 1 from app_private.bootstrap_receipts b where b.auth_user_id=auth.uid())))
$function$;

CREATE OR REPLACE FUNCTION app_private.has_member_account(p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p_member is not null and exists(
  select 1 from app_private.account_links l
  join public.members m on m.id=l.member_id
  join auth.users u on u.id=l.auth_user_id
  where l.member_id=p_member and l.enabled and l.technical_enabled
    and m.status in ('active','intake','test') and u.email_confirmed_at is not null)
$function$;

CREATE OR REPLACE FUNCTION app_private.gg_placement(p_member uuid)
 RETURNS member_placements
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.* from public.member_placements p
 join public.church_groups g on g.id=p.group_id and (g.is_active or g.is_test)
 join public.age_categories c on c.id=g.age_category_id and c.is_active
 left join public.church_units u on u.id=p.unit_id
 where p.member_id=p_member and p.ended_at is null and p.started_at<=now()
   and (p.unit_id is null or (u.group_id=p.group_id and u.is_active))
 limit 1 $function$;

CREATE OR REPLACE FUNCTION app_private.preach_placement(p_member uuid)
 RETURNS member_placements
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.* from public.member_placements p
 join public.church_groups g on g.id=p.group_id and (g.is_active or g.is_test)
 join public.age_categories c on c.id=g.age_category_id and c.is_active
 left join public.church_units u on u.id=p.unit_id
 where p.member_id=p_member and p.ended_at is null and p.started_at<=now() and app_private.preach_access(p_member)
   and (p.unit_id is null or (u.group_id=p.group_id and u.is_active))
 limit 1 $function$;

CREATE OR REPLACE FUNCTION gp_private.placement(p_member uuid)
 RETURNS member_placements
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.* from public.member_placements p
 join public.church_groups g on g.id=p.group_id and (g.is_active or g.is_test)
 join public.age_categories c on c.id=g.age_category_id and c.is_active
 left join public.church_units u on u.id=p.unit_id
 where p.member_id=p_member and p.ended_at is null and p.started_at<=now() and gp_private.has_access(p_member)
   and (p.unit_id is null or (u.group_id=p.group_id and u.is_active))
 limit 1 $function$;

CREATE OR REPLACE FUNCTION app_private.talk_space_open(s app_private.talk_spaces)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case s.kind
  when 'group' then exists(select 1 from public.church_groups g where g.id=s.group_id and (g.is_active or g.is_test))
  when 'group_leaders' then exists(
   select 1 from public.church_groups g cross join app_private.talk_group_leaders_settings settings
   where g.id=s.group_id and g.is_active and settings.enabled
  )
  when 'unit' then exists(select 1 from public.church_units u join public.church_groups g on g.id=u.group_id
   where u.id=s.unit_id and u.is_active and g.is_active)
  when 'department' then exists(select 1 from app_private.worship_departments w where w.department_key=s.department_key and w.active)
  else false end
$function$;

CREATE OR REPLACE FUNCTION mpg_private.sees_people(p_series uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p_member is not null and (
  app_private.is_owner(p_member)
  or (exists(select 1 from public.members m where m.id=p_member and m.status in ('intake','active','test')) and (
   exists(select 1 from public.member_placements p where p.member_id=p_member and p.ended_at is null and p.started_at<=now())
   or exists(select 1 from app_private.role_assignments r where r.member_id=p_member and r.ended_at is null and r.appointed_at<=now())
   or exists(select 1 from mpg_private.grants g where g.series_id=p_series and g.member_id=p_member and g.ended_at is null and g.granted_at<=now())
   or exists(select 1 from mpg_private.team_leaders t where t.series_id=p_series and t.member_id=p_member and t.ended_at is null and t.appointed_at<=statement_timestamp())
   or exists(select 1 from mpg_private.occurrences o where o.series_id=p_series and o.host_id=p_member and o.ends_at>now()))))
$function$;

CREATE OR REPLACE FUNCTION app_private.worship_placed(p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.member_placements p join public.members m on m.id=p.member_id
  where p.member_id=p_member and m.status in ('active','test') and p.ended_at is null and p.started_at<=now())
$function$;

CREATE OR REPLACE FUNCTION app_private.member_workspace()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 declare a uuid:=app_private.organization_member_id(); own_g uuid; own_u uuid; org boolean; any_manager boolean; result_data jsonb;
 begin
 if a is null then raise exception 'Not authorized' using errcode='42501'; end if;
 select group_id,unit_id into own_g,own_u from public.member_placements where member_id=a and ended_at is null;
 org:=app_private.org_authority(a);
 any_manager:=org or app_private.actor_has(a,'group_leader') or app_private.actor_has(a,'unit_leader');
 select jsonb_build_object('self',jsonb_build_object('id',m.id,'name',m.display_name,'groupId',own_g,'unitId',own_u),
 'permissions',jsonb_build_object('organization',org,'memberManagement',any_manager,'departmentAdmin',app_private.actor_has(a,'department_administrator'),'technical',app_private.actor_has(a,'technical_admin')),
 'contacts',coalesce((select jsonb_build_object('email',email,'phone',phone) from app_private.member_private_contacts where member_id=a),'{}'::jsonb),
 'directory',coalesce((select jsonb_agg(jsonb_build_object('id',mm.id,'name',mm.display_name) order by mm.display_name) from public.members mm join public.member_placements p on p.member_id=mm.id and p.ended_at is null where p.group_id=own_g and mm.status='active'),'[]'::jsonb),
 'managedMembers',coalesce((select jsonb_agg(jsonb_build_object('id',mm.id,'name',mm.display_name,'status',mm.status,'unitId',p.unit_id,'groupId',p.group_id) order by mm.display_name) from public.members mm left join public.member_placements p on p.member_id=mm.id and p.ended_at is null where any_manager and mm.status<>'test' and app_private.manages_member(a,mm.id)),'[]'::jsonb),
 'categories',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.sort_order,c.name) from public.age_categories c where c.is_active and (any_manager or exists(select 1 from public.church_groups g where g.id=own_g and g.age_category_id=c.id))),'[]'::jsonb),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'parentId',g.age_category_id,'canManage',app_private.manages_group(a,g.id)) order by g.name) from public.church_groups g where (g.is_active and (any_manager or g.id=own_g)) or (g.is_test and g.id=own_g)),'[]'::jsonb),
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'parentId',u.group_id,'canManage',app_private.manages_unit(a,u.id)) order by u.name) from public.church_units u where u.is_active and (any_manager or u.group_id=own_g)),'[]'::jsonb),
 'departments',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'canManage',app_private.manages_department(a,d.id),
 'members',case when app_private.manages_department(a,d.id) then coalesce((select jsonb_agg(jsonb_build_object('id',dm.member_id,'name',mm.display_name)) from public.department_memberships dm join public.members mm on mm.id=dm.member_id where dm.department_id=d.id and dm.ended_at is null),'[]'::jsonb) else '[]'::jsonb end)) from public.departments d where d.is_active and app_private.can_see_department(d.id)),'[]'::jsonb),
 'appointments',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'memberId',r.member_id,'role',r.role_key,'unitId',r.unit_id,'groupId',r.group_id,'departmentId',r.department_id,'endedAt',r.ended_at,'effective',r.ended_at is null and app_private.actor_has(r.member_id,r.role_key,coalesce(r.unit_id,r.group_id,r.department_id)))) from app_private.role_assignments r where r.member_id=a or (org and r.role_key in ('unit_leader','group_leader','pastoral_staff','member_administrator')) or (app_private.actor_has(a,'department_administrator') and r.role_key in ('department_manager','department_administrator'))),'[]'::jsonb),
 'transfers',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'memberId',t.member_id,'name',mm.display_name,'status',t.status,'groupId',t.destination_group_id,'unitId',t.destination_unit_id,'requestedBy',t.requested_by,'canDecide',(org or (t.requested_by<>a and app_private.actor_has(a,'group_leader',t.destination_group_id))))) from app_private.transfer_requests t join public.members mm on mm.id=t.member_id where t.status='pending' and (any_manager and (app_private.manages_member(a,t.member_id) or app_private.actor_has(a,'group_leader',t.destination_group_id)))),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(row_to_json(e)) from (select id,occurred_at as "at",operation as action,target_member_id as "memberId",reason from app_private.audit_events where actor_member_id=a or (department_id is null and any_manager and app_private.manages_member(a,target_member_id)) or app_private.manages_department(a,department_id) order by id desc limit 30) e),'[]'::jsonb)) into result_data from public.members m where m.id=a;
 return result_data;
 end $function$;

CREATE OR REPLACE FUNCTION app_private.onboarding_workspace()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 declare a uuid:=app_private.current_member_id(); result_data jsonb;
 begin
 if a is null then raise exception 'Not authorized' using errcode='42501'; end if;
 select jsonb_build_object(
 'requests',case when app_private.org_authority(a) then coalesce((select jsonb_agg(row_to_json(r)) from
  (select id,claimed_name as name,requested_email as email,status,matched_member_id as "memberId",created_at as "createdAt",decision_reason as reason from app_private.access_requests order by created_at desc limit 100) r),'[]'::jsonb) else '[]'::jsonb end,
 'invitations',coalesce((select jsonb_agg(row_to_json(i)) from (select id,member_id as "memberId",expected_email as email,delivery_state as delivery,expires_at as "expiresAt",consumed_at as "consumedAt",revoked_at as "revokedAt" from app_private.invitations where (select app_private.org_authority(a) or app_private.actor_has(a,'group_leader') or app_private.actor_has(a,'unit_leader')) and app_private.manages_member(a,member_id) order by created_at desc limit 100) i),'[]'::jsonb),
 'accounts',case when app_private.actor_has(a,'technical_admin') then coalesce((select jsonb_agg(jsonb_build_object('memberId',member_id,'username',username,'enabled',technical_enabled)) from app_private.account_links where member_id not in (select id from public.members where status='test')),'[]'::jsonb) else '[]'::jsonb end,
 'linkedMemberIds',coalesce((select jsonb_agg(member_id) from app_private.account_links where (select app_private.org_authority(a) or app_private.actor_has(a,'group_leader') or app_private.actor_has(a,'unit_leader')) and member_id not in (select id from public.members where status='test') and app_private.manages_member(a,member_id)),'[]'::jsonb)
 ) into result_data;
 return result_data;
 end $function$;

CREATE OR REPLACE FUNCTION app_private.worship_import_people()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('people',coalesce(jsonb_agg(jsonb_build_object('memberId',m.id,'name',m.display_name,'status',m.status,
  'departments',coalesce((select jsonb_agg(w.department_key order by w.sort_order) from app_private.worship_departments w
   join public.department_memberships dm on dm.department_id=w.department_id and dm.member_id=m.id and dm.ended_at is null),'[]'::jsonb)) order by m.display_name,m.id),'[]'::jsonb))
 from public.members m where m.status<>'test'
$function$;

-- A test member never holds a role, a grant, a duty or a department, and stays in a test group.
create function app_private.guard_test_member() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='members' then
  if tg_op='UPDATE' and (old.status='test') is distinct from (new.status='test') then raise exception 'A test member stays a test member' using errcode='23514';end if;
  return new;
 end if;
 if tg_table_name='member_placements' then
  if exists(select 1 from public.members m where m.id=new.member_id and m.status='test')
   is distinct from exists(select 1 from public.church_groups g where g.id=new.group_id and g.is_test)
  then raise exception 'Test members and test groups belong together' using errcode='23514';end if;
  return new;
 end if;
 if exists(select 1 from public.members m where m.id=new.member_id and m.status='test') then raise exception 'A test member holds no role' using errcode='23514';end if;
 return new;
end $$;
revoke all on function app_private.guard_test_member() from public,anon,authenticated,service_role;
create trigger guard_test_member before update of status on public.members for each row execute function app_private.guard_test_member();
create trigger guard_test_member before insert or update of member_id,group_id on public.member_placements for each row execute function app_private.guard_test_member();
create trigger guard_test_member before insert or update of member_id on app_private.role_assignments for each row execute function app_private.guard_test_member();
create trigger guard_test_member before insert or update of member_id on app_private.module_access_grants for each row execute function app_private.guard_test_member();
create trigger guard_test_member before insert or update of member_id on public.department_memberships for each row execute function app_private.guard_test_member();
commit;
