-- One app plan, build thread A1, Slice 1 (2026-12-18): what members see and do every week.
-- One read (worship_board) feeds My Duty, Schedule, the service page and Tasks. Every placed member sees the
-- whole schedule with names (Anthony, wd-d12 a); members not yet placed see only their own names.
-- Swaps between teammates are built and switchable, off until the owner turns them on (wd-d03 a).
-- Asking off and covering keep using worship_command and worship_cover_command (released 2026-12-16).
begin;

create table app_private.worship_settings (
 singleton boolean primary key default true check(singleton),
 swaps_enabled boolean not null default false,
 version integer not null default 0 check(version>=0),
 updated_by uuid references public.members on delete restrict,
 updated_at timestamptz
);
insert into app_private.worship_settings default values;

-- A swap: the member on one duty asks a named teammate to take it, optionally taking one of the teammate's
-- duties in return. pending (sent) -> accepted (teammate said yes) -> approved (a leader exchanged them),
-- or partner_declined, declined (leader), withdrawn (the asker, until a leader decides). Started = past.
create table app_private.worship_swaps (
 id uuid primary key default gen_random_uuid(),
 service_id uuid not null references app_private.worship_services on delete restrict,
 duty_id text not null references app_private.worship_duties on delete restrict,
 from_member uuid not null references public.members on delete restrict,
 to_member uuid not null references public.members on delete restrict,
 from_version integer not null check(from_version>=1),
 return_service_id uuid references app_private.worship_services on delete restrict,
 return_duty_id text references app_private.worship_duties on delete restrict,
 return_version integer check(return_version>=1),
 status text not null default 'pending' check(status in ('pending','accepted','approved','partner_declined','declined','withdrawn')),
 created_at timestamptz not null default clock_timestamp(),
 answered_at timestamptz,decided_at timestamptz,decided_by uuid references public.members on delete restrict,
 check(from_member<>to_member),
 check((return_service_id is null)=(return_duty_id is null) and (return_service_id is null)=(return_version is null)),
 foreign key(service_id,duty_id) references app_private.worship_assignments on delete restrict
);
create unique index worship_one_waiting_swap on app_private.worship_swaps(service_id,duty_id) where status in ('pending','accepted');
create index worship_swaps_to on app_private.worship_swaps(to_member,status);
create index worship_swaps_from on app_private.worship_swaps(from_member,status);

-- Placed: a current group placement. Placed members read the whole schedule with names (wd-d12 a).
create function app_private.worship_placed(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.member_placements p join public.members m on m.id=p.member_id
  where p.member_id=p_member and m.status='active' and p.ended_at is null and p.started_at<=now())
$$;
-- The departments a member may see. Everyone sees every department, except a member whose only duty
-- departments are set apart ("separate"): they see only those. Leaders and the owner always see all.
create function app_private.worship_visible_departments(p_member uuid) returns text[] language sql stable set search_path='' as $$
 with mine as (
  select w.department_key,w.separate from app_private.worship_departments w
  join public.department_memberships dm on dm.department_id=w.department_id and dm.member_id=p_member and dm.ended_at is null and dm.started_at<=now()
 )
 select case when app_private.is_owner(p_member) or exists(select 1 from app_private.worship_duties d where app_private.worship_can_manage(p_member,d.id))
   or not exists(select 1 from mine) or exists(select 1 from mine where not separate)
  then (select array_agg(department_key order by sort_order) from app_private.worship_departments where active)
  else (select array_agg(department_key) from mine) end
$$;

create function app_private.worship_board(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_placed boolean;v_depts text[];v_from timestamptz;v_to timestamptz;v_manages text[];
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>100 then raise exception 'Choose up to 100 days' using errcode='22023';end if;
 v_placed:=app_private.worship_placed(v_actor);v_depts:=app_private.worship_visible_departments(v_actor);
 v_from:=p_from::timestamp at time zone 'America/Los_Angeles';v_to:=(p_to+1)::timestamp at time zone 'America/Los_Angeles';
 select coalesce(array_agg(distinct d.department_key),'{}') into v_manages from app_private.worship_duties d where app_private.worship_can_manage(v_actor,d.id);
 return jsonb_build_object(
  'now',clock_timestamp(),'from',p_from,'to',p_to,
  'me',jsonb_build_object('memberId',v_actor,'name',(select display_name from public.members where id=v_actor),'placed',v_placed,
   'owner',app_private.is_owner(v_actor),'manages',to_jsonb(v_manages),
   'departments',coalesce((select jsonb_agg(w.department_key order by w.sort_order) from app_private.worship_departments w
    join public.department_memberships dm on dm.department_id=w.department_id and dm.member_id=v_actor and dm.ended_at is null and dm.started_at<=now()),'[]'::jsonb),
   'songEditor',exists(select 1 from app_private.worship_song_editor_grants g where g.member_id=v_actor and g.ended_at is null and g.granted_at<=now())),
  'settings',(select jsonb_build_object('swaps',swaps_enabled,'version',version) from app_private.worship_settings),
  'catalog',app_private.worship_catalog_json(),
  'visibleDepartments',to_jsonb(v_depts),
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'churchServiceId',s.church_service_id,'worship',s.worship_type,'period',s.period,
    'startsAt',s.begins_at,'endsAt',s.ends_at,'place',coalesce(c.place,'Main Sanctuary'),'note',c.note,'status',s.status,'version',s.version,
    'canPlan',app_private.worship_can_plan(v_actor,s.id),
    'duties',coalesce((select jsonb_agg(jsonb_build_object('dutyId',d.id,'department',d.department_key,
      'memberId',case when a.member_id=v_actor or v_placed or app_private.worship_can_manage(v_actor,d.id) then a.member_id end,
      'name',case when a.member_id is null then null when a.member_id=v_actor or v_placed or app_private.worship_can_manage(v_actor,d.id) then (select display_name from public.members where id=a.member_id) else 'Assigned member' end,
      'isMine',coalesce(a.member_id=v_actor,false),'version',coalesce(a.version,0),
      'askedOff',case when a.member_id=v_actor or app_private.worship_can_manage(v_actor,d.id) then exists(select 1 from app_private.worship_requests r where r.service_id=s.id and r.duty_id=d.id and r.status='pending' and r.requested_by=a.member_id and r.assignment_version=a.version) else false end,
      'needsCover',exists(select 1 from app_private.worship_cover_cells(s.begins_at,s.begins_at+interval '1 second') x where x.service_id=s.id and x.duty_id=d.id),
      'canCover',a.member_id is distinct from v_actor and s.status='published' and s.begins_at>now() and app_private.worship_can_cover(v_actor,s.id,d.id)
       and exists(select 1 from app_private.worship_cover_cells(s.begins_at,s.begins_at+interval '1 second') x where x.service_id=s.id and x.duty_id=d.id),
      'offered',exists(select 1 from app_private.worship_cover_offers o where o.service_id=s.id and o.duty_id=d.id and o.member_id=v_actor and o.withdrawn_at is null and o.assignment_version=coalesce(a.version,0)),
      'conflict',case when a.member_id is not null and (a.member_id=v_actor or app_private.worship_can_manage(v_actor,d.id)) then not app_private.worship_available(a.member_id,s.id) else false end
     ) order by w.sort_order,d.sort_order)
     from app_private.worship_duties d join app_private.worship_departments w on w.department_key=d.department_key
     left join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=d.id
     where d.department_key=any(v_depts) and (app_private.worship_has_duty(s.worship_type,s.period,d.id) or a.member_id is not null)),'[]'::jsonb)
   ) order by s.begins_at,s.id)
   from app_private.worship_services s left join app_private.church_services c on c.id=s.church_service_id
   where s.begins_at>=v_from and s.begins_at<v_to and (s.status in ('published','cancelled') or cardinality(v_manages)>0 or app_private.is_owner(v_actor))),'[]'::jsonb),
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'serviceId',r.service_id,'dutyId',r.duty_id,'status',r.status,'createdAt',r.created_at,
    'reason',n.reason,'coverOpen',coalesce(n.cover_open,false),'startsAt',s.begins_at) order by r.created_at desc)
   from (select * from app_private.worship_requests where requested_by=v_actor order by created_at desc limit 60) r
   join app_private.worship_services s on s.id=r.service_id left join app_private.worship_cover_requests n on n.request_id=r.id),'[]'::jsonb),
  'swaps',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'serviceId',w.service_id,'dutyId',w.duty_id,
    'returnServiceId',w.return_service_id,'returnDutyId',w.return_duty_id,'status',case when w.status in ('pending','accepted') and (s.begins_at<=now() or rs.begins_at<=now()) then 'past' else w.status end,
    'fromMe',w.from_member=v_actor,'toMe',w.to_member=v_actor,
    'leader',w.from_member<>v_actor and w.to_member<>v_actor,
    'fromName',(select display_name from public.members where id=w.from_member),'toName',(select display_name from public.members where id=w.to_member),
    'startsAt',s.begins_at,'returnStartsAt',rs.begins_at,'createdAt',w.created_at) order by w.created_at desc)
   from (select * from app_private.worship_swaps x where x.from_member=v_actor or x.to_member=v_actor
     or (x.status='accepted' and app_private.worship_can_manage(v_actor,x.duty_id) and (x.return_duty_id is null or app_private.worship_can_manage(v_actor,x.return_duty_id)))
     order by created_at desc limit 60) w
   join app_private.worship_services s on s.id=w.service_id left join app_private.worship_services rs on rs.id=w.return_service_id),'[]'::jsonb),
  'daysOff',coalesce((select jsonb_agg(day order by day) from app_private.worship_days_off where member_id=v_actor and day>=(now() at time zone 'America/Los_Angeles')::date),'[]'::jsonb),
  'availabilityVersion',coalesce((select version from app_private.worship_availability_versions where member_id=v_actor),0)
 );
end $$;

-- Teammates who could take this duty, and which of their duties the asker could take back (at most 6 each).
create function app_private.worship_swap_options(p_service uuid,p_duty text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_service app_private.worship_services;v_a app_private.worship_assignments;
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if not (select swaps_enabled from app_private.worship_settings) then raise exception 'Swaps are not turned on' using errcode='23514';end if;
 select * into v_service from app_private.worship_services where id=p_service;
 select * into v_a from app_private.worship_assignments where service_id=p_service and duty_id=p_duty;
 if v_service.id is null or v_a.member_id is distinct from v_actor or v_service.status<>'published' or v_service.begins_at<=now() then raise exception 'Only your own upcoming duty can be swapped' using errcode='42501';end if;
 return jsonb_build_object('serviceId',p_service,'dutyId',p_duty,'version',v_a.version,'teammates',coalesce((select jsonb_agg(t order by t->>'name') from (
  select jsonb_build_object('memberId',m.id,'name',m.display_name,
   'oneWay',app_private.worship_swap_fits(m.id,p_service,p_duty,null,null,v_actor),
   'returns',coalesce((select jsonb_agg(jsonb_build_object('serviceId',rs.id,'dutyId',ra.duty_id,'startsAt',rs.begins_at,'version',ra.version) order by rs.begins_at)
     from (select ra.* from app_private.worship_assignments ra join app_private.worship_services rs on rs.id=ra.service_id
      where ra.member_id=m.id and rs.status='published' and rs.begins_at>now() and rs.begins_at<now()+interval '120 days'
       and not (ra.service_id=p_service and ra.duty_id=p_duty)
       and app_private.worship_swap_fits(m.id,p_service,p_duty,ra.service_id,ra.duty_id,v_actor)
      order by rs.begins_at limit 6) ra join app_private.worship_services rs on rs.id=ra.service_id),'[]'::jsonb)) t
  from public.members m
  where m.id<>v_actor and m.status='active' and app_private.worship_eligible(m.id,p_duty)
 ) x(t) where (t->>'oneWay')::boolean or jsonb_array_length(t->'returns')>0),'[]'::jsonb));
end $$;

-- Whether the exchange would satisfy every scheduling rule: the teammate on the asker's duty, and (if given)
-- the asker on the teammate's return duty. Same checks as the assignment trigger, on the state after the swap.
create function app_private.worship_swap_fits(p_to uuid,p_service uuid,p_duty text,p_rservice uuid,p_rduty text,p_from uuid) returns boolean language sql stable set search_path='' as $$
 select app_private.worship_eligible(p_to,p_duty) and app_private.worship_available(p_to,p_service)
  and app_private.worship_allowed_together(coalesce((select array_agg(a.duty_id) from app_private.worship_assignments a
   where a.service_id=p_service and a.member_id=p_to and not (p_rservice=p_service and a.duty_id=p_rduty)),'{}'::text[])||array[p_duty])
  and (p_rservice is null or (
   app_private.worship_eligible(p_from,p_rduty) and app_private.worship_available(p_from,p_rservice)
   and app_private.worship_allowed_together(coalesce((select array_agg(a.duty_id) from app_private.worship_assignments a
    where a.service_id=p_rservice and a.member_id=p_from and not (p_rservice=p_service and a.duty_id=p_duty)),'{}'::text[])||array[p_rduty])))
$$;

create function app_private.worship_board_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid;v_op text;v_keys text[];v_swap app_private.worship_swaps;v_a app_private.worship_assignments;v_r app_private.worship_assignments;
 v_service app_private.worship_services;v_rservice app_private.worship_services;v_to uuid;v_id uuid;v_answer text;v_version integer;
begin
 perform pg_advisory_xact_lock(741085);
 v_actor:=app_private.current_member_id();
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>2048 then raise exception 'Invalid command' using errcode='22023';end if;
 v_op:=p_command->>'op';
 v_keys:=case v_op when 'swap_ask' then array['op','serviceId','dutyId','expectedVersion','memberId','returnServiceId','returnDutyId','returnVersion']
  when 'swap_answer' then array['op','swapId','answer'] when 'swap_withdraw' then array['op','swapId'] when 'swap_decide' then array['op','swapId','answer']
  when 'settings' then array['op','swaps','expectedVersion'] end;
 if v_keys is null or not(p_command?&v_keys) or exists(select 1 from jsonb_object_keys(p_command) k where not k=any(v_keys)) then raise exception 'Invalid command fields' using errcode='22023';end if;
 if v_op='settings' then
  if not app_private.is_owner(v_actor) then raise exception 'Not authorized' using errcode='42501';end if;
  if jsonb_typeof(p_command->'swaps') is distinct from 'boolean' or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number' then raise exception 'Invalid settings' using errcode='22023';end if;
  select version into v_version from app_private.worship_settings for update;
  if v_version<>(p_command->>'expectedVersion')::integer then raise exception 'Settings changed' using errcode='40001';end if;
  update app_private.worship_settings set swaps_enabled=(p_command->>'swaps')::boolean,version=version+1,updated_by=v_actor,updated_at=clock_timestamp();
  insert into app_private.worship_audit(actor_id,operation,after_data) values(v_actor,'settings',p_command-'expectedVersion');
  return jsonb_build_object('version',v_version+1);
 end if;
 if not (select swaps_enabled from app_private.worship_settings) and v_op<>'swap_withdraw' then raise exception 'Swaps are not turned on' using errcode='23514';end if;
 if v_op='swap_ask' then
  select * into v_service from app_private.worship_services where id=(p_command->>'serviceId')::uuid for update;
  select * into v_a from app_private.worship_assignments where service_id=v_service.id and duty_id=p_command->>'dutyId';
  if v_service.id is null or v_a.member_id is distinct from v_actor or v_service.status<>'published' or v_service.begins_at<=clock_timestamp() then raise exception 'Only your own upcoming duty can be swapped' using errcode='42501';end if;
  if jsonb_typeof(p_command->'expectedVersion') is distinct from 'number' or v_a.version<>(p_command->>'expectedVersion')::integer then raise exception 'Duty changed' using errcode='40001';end if;
  v_to:=(p_command->>'memberId')::uuid;
  if jsonb_typeof(p_command->'returnServiceId')='string' then
   select * into v_rservice from app_private.worship_services where id=(p_command->>'returnServiceId')::uuid for update;
   select * into v_r from app_private.worship_assignments where service_id=v_rservice.id and duty_id=p_command->>'returnDutyId';
   if v_rservice.id is null or v_r.member_id is distinct from v_to or v_rservice.status<>'published' or v_rservice.begins_at<=clock_timestamp() then raise exception 'That return duty is not available' using errcode='23514';end if;
   if jsonb_typeof(p_command->'returnVersion') is distinct from 'number' or v_r.version<>(p_command->>'returnVersion')::integer then raise exception 'Duty changed' using errcode='40001';end if;
  elsif jsonb_typeof(p_command->'returnServiceId')<>'null' or jsonb_typeof(p_command->'returnDutyId')<>'null' or jsonb_typeof(p_command->'returnVersion')<>'null' then raise exception 'Invalid return duty' using errcode='22023';
  end if;
  if v_to is null or v_to=v_actor or not exists(select 1 from public.members where id=v_to and status='active') or not app_private.module_allowed(v_to,app_private.worship_module_id())
   or not app_private.worship_swap_fits(v_to,v_service.id,v_a.duty_id,v_rservice.id,v_r.duty_id,v_actor) then raise exception 'That teammate cannot take this duty' using errcode='23514';end if;
  insert into app_private.worship_swaps(service_id,duty_id,from_member,to_member,from_version,return_service_id,return_duty_id,return_version)
   values(v_service.id,v_a.duty_id,v_actor,v_to,v_a.version,v_rservice.id,v_r.duty_id,v_r.version) returning id into v_id;
  insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
   values(app_private.worship_module_id(),v_to,true,'swap-ask:'||v_id::text) on conflict do nothing;
  insert into app_private.worship_audit(actor_id,operation,service_id,after_data) values(v_actor,'swap.ask',v_service.id,jsonb_build_object('swapId',v_id,'dutyId',v_a.duty_id,'to',v_to,'return',p_command->'returnDutyId'));
  return jsonb_build_object('swapId',v_id,'status','pending');
 end if;
 select * into v_swap from app_private.worship_swaps where id=(p_command->>'swapId')::uuid for update;
 if not found then raise exception 'Swap unavailable' using errcode='42501';end if;
 select * into v_service from app_private.worship_services where id=v_swap.service_id for update;
 if v_swap.return_service_id is not null then select * into v_rservice from app_private.worship_services where id=v_swap.return_service_id for update;end if;
 v_answer:=p_command->>'answer';
 if v_op='swap_withdraw' then
  if v_swap.from_member<>v_actor then raise exception 'Not authorized' using errcode='42501';end if;
  if v_swap.status not in ('pending','accepted') then raise exception 'Swap already answered' using errcode='40001';end if;
  update app_private.worship_swaps set status='withdrawn',decided_at=clock_timestamp() where id=v_swap.id;
 elsif v_op='swap_answer' then
  if v_swap.to_member<>v_actor then raise exception 'Not authorized' using errcode='42501';end if;
  if v_answer not in ('accept','decline') then raise exception 'Invalid answer' using errcode='22023';end if;
  if v_swap.status<>'pending' or v_service.begins_at<=clock_timestamp() or v_rservice.begins_at<=clock_timestamp() then raise exception 'Swap already answered or past' using errcode='40001';end if;
  update app_private.worship_swaps set status=case v_answer when 'accept' then 'accepted' else 'partner_declined' end,answered_at=clock_timestamp() where id=v_swap.id;
  if v_answer='accept' then
   insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
   select app_private.worship_module_id(),m.id,true,'swap-accepted:'||v_swap.id::text||':'||m.id::text from public.members m
   where m.status='active' and app_private.worship_can_manage(m.id,v_swap.duty_id) and (v_swap.return_duty_id is null or app_private.worship_can_manage(m.id,v_swap.return_duty_id))
   on conflict do nothing;
  end if;
  insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
   values(app_private.worship_module_id(),v_swap.from_member,false,'swap-answer:'||v_swap.id::text) on conflict do nothing;
 elsif v_op='swap_decide' then
  if not app_private.worship_can_manage(v_actor,v_swap.duty_id) or (v_swap.return_duty_id is not null and not app_private.worship_can_manage(v_actor,v_swap.return_duty_id)) then raise exception 'Not authorized' using errcode='42501';end if;
  if v_answer not in ('approve','decline') then raise exception 'Invalid answer' using errcode='22023';end if;
  if v_swap.status<>'accepted' or v_service.begins_at<=clock_timestamp() or v_rservice.begins_at<=clock_timestamp() then raise exception 'Swap already decided or past' using errcode='40001';end if;
  if v_answer='approve' then
   select * into v_a from app_private.worship_assignments where service_id=v_swap.service_id and duty_id=v_swap.duty_id;
   if v_a.member_id is distinct from v_swap.from_member or v_a.version<>v_swap.from_version then raise exception 'The duty changed since the swap was asked' using errcode='40001';end if;
   if v_swap.return_service_id is not null then
    select * into v_r from app_private.worship_assignments where service_id=v_swap.return_service_id and duty_id=v_swap.return_duty_id;
    if v_r.member_id is distinct from v_swap.to_member or v_r.version<>v_swap.return_version then raise exception 'The return duty changed since the swap was asked' using errcode='40001';end if;
    -- Free the return duty first so a same-service exchange never holds three duties at once.
    perform app_private.worship_set_assignment(v_actor,v_swap.return_service_id,v_swap.return_duty_id,null);
   end if;
   perform app_private.worship_set_assignment(v_actor,v_swap.service_id,v_swap.duty_id,v_swap.to_member);
   if v_swap.return_service_id is not null then perform app_private.worship_set_assignment(v_actor,v_swap.return_service_id,v_swap.return_duty_id,v_swap.from_member);end if;
   update app_private.worship_services set version=version+1 where id in (v_swap.service_id,v_swap.return_service_id);
  end if;
  update app_private.worship_swaps set status=case v_answer when 'approve' then 'approved' else 'declined' end,decided_at=clock_timestamp(),decided_by=v_actor where id=v_swap.id;
  insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
   select app_private.worship_module_id(),x,false,'swap-decided:'||v_swap.id::text||':'||x::text from unnest(array[v_swap.from_member,v_swap.to_member]) x on conflict do nothing;
 end if;
 insert into app_private.worship_audit(actor_id,operation,service_id,after_data) values(v_actor,'swap.'||replace(v_op,'swap_',''),v_swap.service_id,jsonb_build_object('swapId',v_swap.id,'answer',v_answer));
 return jsonb_build_object('swapId',v_swap.id);
end $$;

do $$declare t text;f record;begin
 foreach t in array array['worship_settings','worship_swaps'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated',t);
 end loop;
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and p.proname in ('worship_placed','worship_visible_departments','worship_board','worship_swap_options','worship_swap_fits','worship_board_command') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end$$;
grant execute on function app_private.worship_board(date,date),app_private.worship_swap_options(uuid,text),app_private.worship_board_command(jsonb) to authenticated;
create function public.worship_board(p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_board(p_from,p_to)$$;
create function public.worship_swap_options(p_service uuid,p_duty text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_swap_options(p_service,p_duty)$$;
create function public.worship_board_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_board_command(p_command)$$;
revoke all on function public.worship_board(date,date),public.worship_swap_options(uuid,text),public.worship_board_command(jsonb) from public,anon;
grant execute on function public.worship_board(date,date),public.worship_swap_options(uuid,text),public.worship_board_command(jsonb) to authenticated;
commit;
