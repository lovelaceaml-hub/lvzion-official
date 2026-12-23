-- Work Mission Morning Prayer: the schedule stays open to every signed-in member, while the people on it
-- (who hosts a date) and joining the gathering are for members who belong to a group, as Worship Duty already
-- does for names. Members who are placed, lead, host, or hold a grant here keep everything they have.
begin;

create function mpg_private.sees_people(p_series uuid,p_member uuid) returns boolean
language sql stable set search_path='' as $$
 select p_member is not null and (
  app_private.is_owner(p_member)
  or (exists(select 1 from public.members m where m.id=p_member and m.status in ('intake','active')) and (
   exists(select 1 from public.member_placements p where p.member_id=p_member and p.ended_at is null and p.started_at<=now())
   or exists(select 1 from app_private.role_assignments r where r.member_id=p_member and r.ended_at is null and r.appointed_at<=now())
   or exists(select 1 from mpg_private.grants g where g.series_id=p_series and g.member_id=p_member and g.ended_at is null and g.granted_at<=now())
   or exists(select 1 from mpg_private.team_leaders t where t.series_id=p_series and t.member_id=p_member and t.ended_at is null and t.appointed_at<=statement_timestamp())
   or exists(select 1 from mpg_private.occurrences o where o.series_id=p_series and o.host_id=p_member and o.ends_at>now()))))
$$;
revoke all on function mpg_private.sees_people(uuid,uuid) from public,anon,authenticated,service_role;

-- Joining now needs the same standing. Everything else in the rule is unchanged.
create or replace function mpg_private.allowed(p_series uuid,p_cap text,p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and exists(select 1 from mpg_private.series s
 where s.id=p_series and s.enabled and app_private.module_allowed(p_member,s.module_id)
 and (app_private.is_owner(p_member)
  or p_cap in ('view_schedule','view_materials','volunteer_host')
  or (p_cap='join_gathering' and mpg_private.sees_people(s.id,p_member))
  or exists(select 1 from mpg_private.grants g where g.series_id=s.id and g.member_id=p_member and g.capability=p_cap and g.ended_at is null and g.granted_at<=now())
  or (s.team_key is not null and p_cap in ('manage_schedule','review_requests','edit_materials','publish_materials')
   and app_private.has_member_account(p_member) and mpg_private.team_leader_placed(p_member)
   and exists(select 1 from mpg_private.team_leaders t where t.series_id=s.id and t.member_id=p_member
    and t.ended_at is null and t.appointed_at<=statement_timestamp()))))
$$;

-- The schedule read: a date still shows that it has a host, without the name, to a member with no group.
do $patch$
declare
 fn constant regprocedure:='mpg_private.workspace(uuid,date,date)'::regprocedure;
 edit record;definition text:=pg_get_functiondef(fn);found integer;
begin
 for edit in select * from (values
  ('when o.host_id is null and o.host_label is not null then o.host_label when',
   'when o.host_id is null and o.host_label is not null then case when mpg_private.sees_people(p_series,actor) then o.host_label else ''Host assigned'' end when'),
  ('else m.display_name end,''hostIsName'',o.host_id is null and o.host_label is not null',
   'when not mpg_private.sees_people(p_series,actor) then ''Host assigned'' else m.display_name end,''hostIsName'',o.host_id is null and o.host_label is not null and mpg_private.sees_people(p_series,actor)')
 ) as e(old,new) loop
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>1 then raise exception 'work_mission_names_for_placed: % of the expected text, not 1',found;end if;
  definition:=replace(definition,edit.old,edit.new);
 end loop;
 execute definition;
end $patch$;

commit;
