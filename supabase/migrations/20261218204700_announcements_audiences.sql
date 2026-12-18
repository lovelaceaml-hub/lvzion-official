-- Announcements with audiences (one app plan, Announcements tab, steps an-p01, an-p03, an-p04 and an-p05).
-- Anthony's an-d01 to an-d04 were unanswered on 2026-12-18, so the plan's recommended options are built:
--  an-d01 a: new notices start members only, in the database as well as the screen. "Also show publicly" is
--            a separate, deliberate choice.
--  an-d02 a: a notice is for everyone, one group, one unit or one department. Public and TV are extra switches
--            that only a notice for everyone can carry.
--  an-d03 a: named managers (and the owner) post to anyone; a group leader posts to their own group and its
--            units, never publicly and never to the TV.
--  an-d04 a: the church TV reads its own list of notices marked for the TV (tv_announcements).
-- Every read checks the reader's placement, leadership and department membership in the database. The public
-- widget feed and the TV list each read only notices for everyone that carry their own switch, so a group,
-- unit, department or members-only notice can never reach either.
-- Production held 0 announcements on 2026-12-18 (step an-p02); repeat that count just before release.
-- Rollback: create or replace the four functions from 20261216140000_announcements.sql, drop
-- app_private.announcement_visible, app_private.announcement_poster, app_private.tv_announcements and
-- public.tv_announcements, then drop the added columns (only while every row is audience 'everyone').
begin;

alter table app_private.announcements alter column public set default false;
alter table app_private.announcements
 add column audience text not null default 'everyone' check(audience in ('everyone','group','unit','department')),
 add column group_id uuid references public.church_groups on delete restrict,
 add column unit_id uuid references public.church_units on delete restrict,
 add column department_id uuid references public.departments on delete restrict,
 add column on_tv boolean not null default false,
 add column pinned boolean not null default false,
 add column pinned_at timestamptz,
 add column pinned_by uuid references public.members on delete restrict,
 add column starts_on date,
 add constraint announcements_audience_target check(
  (audience='everyone' and group_id is null and unit_id is null and department_id is null)
  or (audience='group' and group_id is not null and unit_id is null and department_id is null)
  or (audience='unit' and unit_id is not null and group_id is null and department_id is null)
  or (audience='department' and department_id is not null and group_id is null and unit_id is null)),
 add constraint announcements_wide_only check(audience='everyone' or (not public and not on_tv)),
 add constraint announcements_dates check(starts_on is null or ends_on is null or ends_on>=starts_on);
create index announcements_group_idx on app_private.announcements(group_id) where group_id is not null and removed_at is null;
create index announcements_unit_idx on app_private.announcements(unit_id) where unit_id is not null and removed_at is null;
create index announcements_department_idx on app_private.announcements(department_id) where department_id is not null and removed_at is null;

-- Who reads one notice: a manager reads them all (to look after them); the author reads their own; otherwise
-- everyone-notices go to every allowed member, a group notice to members placed in that group and the group's
-- leaders, a unit notice to members placed in that unit and its unit or group leaders, a department notice to
-- the department's current members and its managers.
create function app_private.announcement_visible(p_actor uuid,p_manager boolean,p_audience text,p_group uuid,p_unit uuid,p_department uuid,p_author uuid)
returns boolean language sql stable set search_path='' as $$
 select p_manager or p_author=p_actor or case p_audience
  when 'everyone' then true
  when 'group' then exists(select 1 from public.member_placements p where p.member_id=p_actor and p.ended_at is null and p.started_at<=now() and p.group_id=p_group)
   or app_private.actor_has(p_actor,'group_leader',p_group)
  when 'unit' then exists(select 1 from public.member_placements p where p.member_id=p_actor and p.ended_at is null and p.started_at<=now() and p.unit_id=p_unit)
   or app_private.actor_has(p_actor,'unit_leader',p_unit)
   or exists(select 1 from public.church_units u where u.id=p_unit and app_private.actor_has(p_actor,'group_leader',u.group_id))
  when 'department' then exists(select 1 from public.department_memberships d where d.member_id=p_actor and d.ended_at is null and d.started_at<=now() and d.department_id=p_department)
   or app_private.actor_has(p_actor,'department_manager',p_department)
  else false end
$$;

-- Who may post to an audience: managers to any active target; a group leader to their own group or its units.
create function app_private.announcement_poster(p_actor uuid,p_manager boolean,p_audience text,p_group uuid,p_unit uuid,p_department uuid)
returns boolean language sql stable set search_path='' as $$
 select case p_audience
  when 'everyone' then p_manager
  when 'group' then exists(select 1 from public.church_groups g where g.id=p_group and g.is_active)
   and (p_manager or app_private.actor_has(p_actor,'group_leader',p_group))
  when 'unit' then exists(select 1 from public.church_units u join public.church_groups g on g.id=u.group_id where u.id=p_unit and u.is_active and g.is_active
   and (p_manager or app_private.actor_has(p_actor,'group_leader',u.group_id)))
  when 'department' then p_manager and exists(select 1 from public.departments d where d.id=p_department and d.is_active)
  else false end
$$;

create or replace function app_private.announcements_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();manager boolean;today date;
 groups jsonb;departments jsonb;
begin
 if a is null or not app_private.module_allowed(a,m) then raise exception 'Announcements are not available.' using errcode='42501';end if;
 manager:=app_private.module_manager(a,m);today:=app_private.announcements_today();
 -- The groups and units this member may post to (all active ones for a manager, their own groups for a leader).
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name) order by u.name)
   from public.church_units u where u.group_id=g.id and u.is_active),'[]'::jsonb)) order by c.sort_order,c.name,g.name),'[]'::jsonb) into groups
  from public.church_groups g join public.age_categories c on c.id=g.age_category_id
  where g.is_active and c.is_active and (manager or app_private.actor_has(a,'group_leader',g.id));
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name),'[]'::jsonb) into departments
  from public.departments d where manager and d.is_active;
 return jsonb_build_object('today',to_char(today,'YYYY-MM-DD'),'canPost',manager or jsonb_array_length(groups)>0,'canPostEveryone',manager,
  'groups',groups,'departments',departments,
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,'public',x.public,'onTv',x.on_tv,
    'pinned',x.pinned,'startsOn',to_char(x.starts_on,'YYYY-MM-DD'),'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'createdAt',x.created_at,
    'audience',jsonb_build_object('kind',x.audience,'id',coalesce(x.group_id,x.unit_id,x.department_id),'name',x.target_name),
    'canRemove',manager or x.author_id=a,'canPin',manager or x.author_id=a)
    order by x.upcoming,x.pinned desc,x.created_at desc)
   from (select n.*,(n.starts_on is not null and n.starts_on>today) upcoming,
     case n.audience when 'group' then (select g.name from public.church_groups g where g.id=n.group_id)
      when 'unit' then (select u.name from public.church_units u where u.id=n.unit_id)
      when 'department' then (select d.name from public.departments d where d.id=n.department_id) end target_name
    from app_private.announcements n where n.removed_at is null and (n.ends_on is null or n.ends_on>=today)
     and app_private.announcement_visible(a,manager,n.audience,n.group_id,n.unit_id,n.department_id,n.author_id)
     -- A notice written ahead shows only to the people who look after it until its first day.
     and (n.starts_on is null or n.starts_on<=today or manager or n.author_id=a)
    order by (n.starts_on is not null and n.starts_on>today),n.pinned desc,n.created_at desc limit 80) x),'[]'::jsonb));
end $$;

create or replace function app_private.announcements_command(p_command jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();m uuid:=app_private.announcements_module_id();manager boolean;
 op text:=p_command->>'op';req uuid;result jsonb;new_id uuid;target uuid;rec app_private.announcements;
 kind text;target_id uuid;g uuid;u uuid;d uuid;starts date;ends date;today date:=app_private.announcements_today();
 want_public boolean;want_tv boolean;want_pin boolean;
begin
 if a is null or not app_private.module_allowed(a,m) then raise exception 'Announcements are not available.' using errcode='42501';end if;
 manager:=app_private.module_manager(a,m);
 begin req:=(p_command->>'requestId')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
 if req is null then raise exception 'ANN_INVALID' using errcode='22023';end if;
 select r.result into result from app_private.announcement_receipts r where r.actor_id=a and r.request_id=req;
 if found then return result;end if;
 if op='post' then
  if jsonb_typeof(p_command->'public')<>'boolean' then raise exception 'ANN_INVALID' using errcode='22023';end if;
  want_public:=(p_command->>'public')::boolean;
  want_tv:=coalesce((p_command->>'onTv')::boolean,false);
  want_pin:=coalesce((p_command->>'pinned')::boolean,false);
  -- Posts from before audiences existed (no audience field) are for everyone.
  kind:=coalesce(p_command#>>'{audience,kind}','everyone');
  if kind not in ('everyone','group','unit','department') then raise exception 'ANN_INVALID' using errcode='22023';end if;
  if kind<>'everyone' then
   begin target_id:=(p_command#>>'{audience,id}')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
   if target_id is null then raise exception 'ANN_INVALID' using errcode='22023';end if;
  end if;
  g:=case when kind='group' then target_id end;u:=case when kind='unit' then target_id end;d:=case when kind='department' then target_id end;
  if not app_private.announcement_poster(a,manager,kind,g,u,d) then raise exception 'Only an announcements manager can do that.' using errcode='42501';end if;
  if (want_public or want_tv) and (kind<>'everyone' or not manager) then raise exception 'ANN_WIDE_ONLY' using errcode='22023';end if;
  begin starts:=(p_command->>'startsOn')::date;ends:=(p_command->>'endsOn')::date;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
  if starts is not null and starts<today then raise exception 'ANN_PAST' using errcode='22023';end if;
  if ends is not null and ends<coalesce(starts,today) then raise exception 'ANN_PAST' using errcode='22023';end if;
  if starts=today then starts:=null;end if;
  insert into app_private.announcements(title,body,link,public,on_tv,audience,group_id,unit_id,department_id,starts_on,ends_on,pinned,pinned_at,pinned_by,author_id)
   values(btrim(p_command->>'title'),nullif(btrim(coalesce(p_command->>'body','')),''),nullif(btrim(coalesce(p_command->>'link','')),''),
    want_public,want_tv,kind,g,u,d,starts,ends,want_pin,case when want_pin then clock_timestamp() end,case when want_pin then a end,a)
   returning id into new_id;
  result:=jsonb_build_object('ok',true,'id',new_id);
 elsif op in ('remove','pin') then
  begin target:=(p_command->>'id')::uuid;exception when others then raise exception 'ANN_INVALID' using errcode='22023';end;
  select * into rec from app_private.announcements where id=target and removed_at is null for update;
  if not found then raise exception 'ANN_NOT_FOUND' using errcode='P0002';end if;
  if not manager and rec.author_id<>a then raise exception 'Only an announcements manager can do that.' using errcode='42501';end if;
  if op='remove' then
   update app_private.announcements set removed_at=clock_timestamp(),removed_by=a where id=target;
  else
   if jsonb_typeof(p_command->'pinned')<>'boolean' then raise exception 'ANN_INVALID' using errcode='22023';end if;
   want_pin:=(p_command->>'pinned')::boolean;
   update app_private.announcements set pinned=want_pin,pinned_at=case when want_pin then clock_timestamp() end,pinned_by=case when want_pin then a end where id=target;
  end if;
  result:=jsonb_build_object('ok',true,'id',target);
 else
  raise exception 'ANN_INVALID' using errcode='22023';
 end if;
 insert into app_private.announcement_receipts(actor_id,request_id,result) values(a,req,result);
 return result;
end $$;

-- The two outside lists share one shape (plan suggestion an-s05) and read only current notices for everyone
-- that carry their own switch: public for the phone widget feed, on_tv for the church TV. Pinned ones first.
create or replace function app_private.public_announcements() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'postedAt',x.created_at) order by x.pinned desc,x.created_at desc)
   from (select * from app_private.announcements where removed_at is null and public and audience='everyone'
    and (starts_on is null or starts_on<=app_private.announcements_today())
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by pinned desc,created_at desc limit 20) x),'[]'::jsonb))
$$;
create function app_private.tv_announcements() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('today',to_char(app_private.announcements_today(),'YYYY-MM-DD'),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'body',x.body,'link',x.link,
    'endsOn',to_char(x.ends_on,'YYYY-MM-DD'),'postedAt',x.created_at) order by x.pinned desc,x.created_at desc)
   from (select * from app_private.announcements where removed_at is null and on_tv and audience='everyone'
    and (starts_on is null or starts_on<=app_private.announcements_today())
    and (ends_on is null or ends_on>=app_private.announcements_today()) order by pinned desc,created_at desc limit 20) x),'[]'::jsonb))
$$;
create function public.tv_announcements() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.tv_announcements()$$;

revoke all on function app_private.announcement_visible(uuid,boolean,text,uuid,uuid,uuid,uuid),app_private.announcement_poster(uuid,boolean,text,uuid,uuid,uuid),
 app_private.tv_announcements(),public.tv_announcements() from public,anon,authenticated,service_role;
grant execute on function app_private.tv_announcements(),public.tv_announcements() to service_role;
commit;
