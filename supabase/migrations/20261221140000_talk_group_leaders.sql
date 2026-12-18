-- Prepare private group-leaders' rooms. They stay closed until separately enabled.
begin;

create table app_private.talk_group_leaders_settings(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
alter table app_private.talk_group_leaders_settings enable row level security;
revoke all on app_private.talk_group_leaders_settings from public,anon,authenticated,service_role;
insert into app_private.talk_group_leaders_settings default values;

alter table app_private.talk_spaces drop constraint talk_spaces_kind_check,drop constraint talk_spaces_check;
alter table app_private.talk_spaces
 add constraint talk_spaces_kind_check check(kind in ('group','unit','department','group_leaders')),
 add constraint talk_spaces_check check(
  (kind in ('group','group_leaders') and group_id is not null and unit_id is null and department_key is null)
  or (kind='unit' and unit_id is not null and group_id is null and department_key is null)
  or (kind='department' and department_key is not null and group_id is null and unit_id is null)
 );
create unique index talk_spaces_group_leaders_idx on app_private.talk_spaces(group_id) where kind='group_leaders';

insert into app_private.talk_spaces(kind,group_id)
 select 'group_leaders',id from public.church_groups on conflict do nothing;

create or replace function app_private.talk_space_follow() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='church_groups' then
  insert into app_private.talk_spaces(kind,group_id)
   values('group',new.id),('group_leaders',new.id) on conflict do nothing;
 else
  insert into app_private.talk_spaces(kind,unit_id) values('unit',new.id) on conflict do nothing;
 end if;
 return new;
end $$;

create or replace function app_private.talk_space_open(s app_private.talk_spaces) returns boolean
language sql stable set search_path='' as $$
 select case s.kind
  when 'group' then exists(select 1 from public.church_groups g where g.id=s.group_id and g.is_active)
  when 'group_leaders' then exists(
   select 1 from public.church_groups g cross join app_private.talk_group_leaders_settings settings
   where g.id=s.group_id and g.is_active and settings.enabled
  )
  when 'unit' then exists(select 1 from public.church_units u join public.church_groups g on g.id=u.group_id
   where u.id=s.unit_id and u.is_active and g.is_active)
  when 'department' then exists(select 1 from app_private.worship_departments w where w.department_key=s.department_key and w.active)
  else false end
$$;

create or replace function app_private.talk_reads_space(p_member uuid,s app_private.talk_spaces) returns boolean
language sql stable set search_path='' as $$
 select coalesce(p_member is not null and app_private.talk_space_open(s) and case s.kind
  when 'group' then app_private.gg_sees_group(p_member,s.group_id)
  when 'group_leaders' then app_private.gg_leads_in_group(p_member,s.group_id)
  when 'unit' then app_private.gg_sees_unit(p_member,app_private.talk_group_of(s),s.unit_id)
  when 'department' then app_private.module_allowed(p_member,app_private.worship_module_id())
   and (app_private.talk_department_member(p_member,s.department_key) or app_private.talk_department_leader(p_member,s.department_key))
  else false end,false)
$$;

create or replace function app_private.talk_moderates(p_member uuid,s app_private.talk_spaces) returns boolean
language sql stable set search_path='' as $$
 select coalesce(case s.kind
  when 'group_leaders' then app_private.talk_space_open(s) and app_private.gg_group_leader(p_member,s.group_id)
  when 'department' then app_private.talk_department_leader(p_member,s.department_key)
  else app_private.gg_group_leader(p_member,app_private.talk_group_of(s))
   or (s.kind='unit' and app_private.gg_unit_leader(p_member,s.unit_id))
 end,false)
$$;

create or replace function app_private.talk_space_name(s app_private.talk_spaces) returns text
language sql stable set search_path='' as $$
 select case s.kind when 'group' then (select name from public.church_groups where id=s.group_id)
  when 'group_leaders' then (select name||' leaders' from public.church_groups where id=s.group_id)
  when 'unit' then (select name from public.church_units where id=s.unit_id)
  else (select label from app_private.worship_departments where department_key=s.department_key) end
$$;

-- Keep these rooms out of the ordinary Our Group board and unit-chat projection.
-- talk_group_of intentionally still returns NULL for this kind.
create or replace function app_private.talk_my_spaces(p_member uuid) returns setof app_private.talk_spaces
language sql stable set search_path='' as $$
 select s.* from app_private.talk_spaces s
 where app_private.talk_reads_space(p_member,s)
  and (s.kind='group' and (s.group_id=(app_private.gg_placement(p_member)).group_id or app_private.gg_group_leader(p_member,s.group_id))
   or s.kind='unit' and exists(select 1 from public.church_units u where u.id=s.unit_id
    and (u.id=(app_private.gg_placement(p_member)).unit_id or app_private.gg_unit_leader(p_member,u.id) or app_private.gg_group_leader(p_member,u.group_id)))
   or s.kind in ('department','group_leaders'))
$$;

do $patch$
declare
 definition text;
 updated text;
begin
 definition:=pg_get_functiondef('app_private.talk_space(uuid,timestamptz)'::regprocedure);
 updated:=replace(definition,$old$'who',case s.kind when 'department'$old$,
  $new$'who',case s.kind when 'group_leaders' then 'Current group and unit leaders appointed in this group can read this.'
    when 'department'$new$);
 if updated=definition then raise exception 'Talk space description changed';end if;
 execute updated;

 -- Forward cards can show their original to other audiences. Keep these rooms outside that flow.
 definition:=pg_get_functiondef('app_private.talk_cmd_forward(uuid,jsonb)'::regprocedure);
 updated:=replace(definition,$old$if s.id=src.space_id then$old$,$new$if s.kind='group_leaders' or exists(
   select 1 from app_private.talk_spaces source where source.id=src.space_id and source.kind='group_leaders'
  ) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  if s.id=src.space_id then$new$);
 if updated=definition then raise exception 'Talk forward access check changed';end if;
 execute updated;

 -- Keep the new private audience out of Little until separately reviewed.
 definition:=pg_get_functiondef('app_private.talk_little(text)'::regprocedure);
 updated:=replace(definition,'from app_private.talk_my_spaces(a) x',
  'from app_private.talk_my_spaces(a) x where x.kind<>''group_leaders''');
 if (length(updated)-length(definition))<>2*length(' where x.kind<>''group_leaders''') then
  raise exception 'Talk Little space queries changed';
 end if;
 execute updated;

 -- The scheduler already rechecks access before sending. Its list also hides private rooms
 -- and their drafts after revocation, while the existing owner-only cancellation still works.
 definition:=pg_get_functiondef('app_private.talk_scheduled_list()'::regprocedure);
 updated:=replace(definition,'where t.author_id=a and t.sent_at is null',
  'where t.author_id=a and t.sent_at is null
   and (s.kind<>''group_leaders'' or app_private.talk_reads_space(a,s))');
 if updated=definition then raise exception 'Talk scheduled list changed';end if;
 execute updated;

 -- A replay can return a file object for signing, so check current room access even on a receipt hit.
 definition:=pg_get_functiondef('app_private.talk_command(jsonb)'::regprocedure);
 updated:=replace(definition,$old$return rc.result;$old$,$new$if exists(
   select 1 from app_private.talk_spaces s where s.kind='group_leaders'
    and (s.id=case when p ? 'spaceId' then app_private.gg_uuid(p->'spaceId') end
     or s.id=(select m.space_id from app_private.talk_messages m
      where m.id=case when p ? 'messageId' then app_private.gg_uuid(p->'messageId') end))
    and not app_private.talk_reads_space(a,s)
  ) then raise exception 'TALK_DENIED' using errcode='42501';end if;
  return rc.result;$new$);
 if updated=definition then raise exception 'Talk command receipt check changed';end if;
 execute updated;
end $patch$;

commit;
