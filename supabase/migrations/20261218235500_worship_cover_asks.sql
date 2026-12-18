-- Worship Duty rebuilt in lvz.app, Slice 4: asking members to cover (one app plan, thread A1, December 18, 2026).
-- The duty app's "Ask to cover" ported rule for rule: a leader asks one member, or up to five in order ("ask the
-- next best"); each has a day to answer, never later than 2 hours before the service and at least an hour. A
-- decline, a timeout or a member who can no longer take it moves to the next; accepting hands the duty over with
-- the asking leader's current rights (the assignment guard checks every duty rule again) and approves the member's
-- request when there was one. An ask closes by itself when the duty changes another way or the service starts.
-- Reminders, My Week and the calendar link already follow every assignment (module_activities), so a duty taken
-- here reaches them with no more work. Notices are the generic in-app kind. Needs 20261218190000 to 20261218233000.
-- Where pg_cron is available, a sweep every 5 minutes moves on asks that ran out of time; every command also sweeps.
begin;

create table app_private.worship_cover_asks (
 id uuid primary key default gen_random_uuid(),
 service_id uuid not null references app_private.worship_services on delete restrict,
 duty_id text not null references app_private.worship_duties on delete restrict,
 request_id uuid references app_private.worship_requests on delete restrict,
 holder_id uuid references public.members on delete restrict,
 assignment_version integer not null check(assignment_version>=0),
 mode text not null check(mode in ('one','next')),
 queue uuid[] not null default '{}' check(cardinality(queue)<=4),
 asked_id uuid not null references public.members on delete restrict,
 asked_at timestamptz not null,
 expires_at timestamptz not null,
 status text not null default 'asking' check(status in ('asking','accepted','declined','expired','stopped','closed')),
 closed_reason text check(closed_reason is null or length(closed_reason)<=60),
 tried jsonb not null default '[]'::jsonb check(jsonb_typeof(tried)='array'),
 created_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create unique index worship_cover_ask_one_open on app_private.worship_cover_asks(service_id,duty_id) where status='asking';
create index worship_cover_asks_asked on app_private.worship_cover_asks(asked_id) where status='asking';
create index worship_cover_asks_expiry on app_private.worship_cover_asks(expires_at) where status='asking';
alter table app_private.worship_cover_asks enable row level security;
revoke all on app_private.worship_cover_asks from public,anon,authenticated,service_role;

-- When the member asked stops being waited for: a day, never later than 2 hours before the start, at least an hour.
create function app_private.worship_cover_expiry(p_start timestamptz,p_at timestamptz) returns timestamptz language sql immutable set search_path='' as $$
 select greatest(p_at+interval '1 hour',least(p_at+interval '24 hours',p_start-interval '2 hours'))
$$;

create function app_private.worship_cover_tell(p_member uuid,p_reference text,p_action boolean) returns void language sql volatile set search_path='' as $$
 insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
 values(app_private.worship_module_id(),p_member,p_action,left(p_reference,128))
 on conflict(module_id,external_reference) where external_reference is not null do nothing
$$;

-- Does the ask still describe the duty? (the same holder, version and request; the service not started)
create function app_private.worship_cover_ask_current(p_ask app_private.worship_cover_asks) returns text language sql stable set search_path='' as $$
 select case
  when s.id is null or s.status<>'published' then 'service changed'
  when s.begins_at<=now() then 'service started'
  when coalesce(a.version,0)<>p_ask.assignment_version or a.member_id is distinct from p_ask.holder_id then 'duty changed'
  when p_ask.request_id is not null and not exists(select 1 from app_private.worship_requests r where r.id=p_ask.request_id and r.status='pending') then 'request answered'
  when not app_private.worship_can_manage(p_ask.created_by,p_ask.duty_id) then 'leader changed'
  else null end
 from (select 1) one
 left join app_private.worship_services s on s.id=p_ask.service_id
 left join app_private.worship_assignments a on a.service_id=p_ask.service_id and a.duty_id=p_ask.duty_id
$$;

-- Moves an open ask on: the next member in order (skipping anyone who can no longer take it), or ends it.
create function app_private.worship_cover_move_on(p_id uuid,p_outcome text) returns app_private.worship_cover_asks language plpgsql volatile set search_path='' as $$
declare v app_private.worship_cover_asks;v_start timestamptz;v_next uuid;v_tried jsonb;v_queue uuid[];v_closed text;
begin
 select * into v from app_private.worship_cover_asks where id=p_id for update;
 if not found or v.status<>'asking' then return v;end if;
 v_tried:=v.tried||jsonb_build_array(jsonb_build_object('memberId',v.asked_id,'outcome',p_outcome,'at',clock_timestamp()));
 v_closed:=app_private.worship_cover_ask_current(v);
 if v_closed is not null then
  update app_private.worship_cover_asks set status='closed',closed_reason=v_closed,tried=v_tried,updated_at=clock_timestamp() where id=p_id returning * into v;
  return v;
 end if;
 select begins_at into v_start from app_private.worship_services where id=v.service_id;
 v_queue:=v.queue;
 while v.mode='next' and cardinality(v_queue)>0 loop
  v_next:=v_queue[1];v_queue:=v_queue[2:];
  if app_private.worship_can_cover(v_next,v.service_id,v.duty_id) then exit;end if;
  v_tried:=v_tried||jsonb_build_array(jsonb_build_object('memberId',v_next,'outcome','could-not','at',clock_timestamp()));
  v_next:=null;
 end loop;
 if v_next is not null then
  update app_private.worship_cover_asks set asked_id=v_next,asked_at=clock_timestamp(),expires_at=app_private.worship_cover_expiry(v_start,clock_timestamp()),
   queue=v_queue,tried=v_tried,updated_at=clock_timestamp() where id=p_id returning * into v;
  perform app_private.worship_cover_tell(v_next,'cover-ask:'||v.id||':'||v_next,true);
 else
  update app_private.worship_cover_asks set status=case when p_outcome='timeout' then 'expired' else 'declined' end,queue='{}',tried=v_tried,updated_at=clock_timestamp()
   where id=p_id returning * into v;
  perform app_private.worship_cover_tell(v.created_by,'cover-end:'||v.id,false);
 end if;
 return v;
end $$;

-- Asks that ran out of time move on; asks whose duty changed close. Returns how many changed.
create function app_private.worship_cover_sweep() returns integer language plpgsql volatile security definer set search_path='' as $$
declare v app_private.worship_cover_asks;v_n integer:=0;v_reason text;
begin
 for v in select * from app_private.worship_cover_asks where status='asking' order by expires_at for update skip locked loop
  v_reason:=app_private.worship_cover_ask_current(v);
  if v_reason is not null then
   update app_private.worship_cover_asks set status='closed',closed_reason=v_reason,updated_at=clock_timestamp() where id=v.id;v_n:=v_n+1;
  elsif v.expires_at<=now() then perform app_private.worship_cover_move_on(v.id,'timeout');v_n:=v_n+1;
  end if;
 end loop;
 return v_n;
end $$;

-- Leaders: ask {serviceId,dutyId,requestId|null,memberIds[1..5],expectedVersion} and stop {askId}.
-- Members: answer {askId,decision:'accept'|'decline'}.
create function app_private.worship_cover_ask_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_service app_private.worship_services;v_duty text;v_holder uuid;v_version integer;v_request uuid;
 v_ids uuid[];v_id uuid;v_ask app_private.worship_cover_asks;v_reason text;v_after jsonb;
begin
 perform pg_advisory_xact_lock(741085);
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>2048 then raise exception 'Invalid input' using errcode='22023';end if;
 perform app_private.worship_cover_sweep();
 v_op:=p_command->>'op';
 if v_op='ask' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','serviceId','dutyId','requestId','memberIds','expectedVersion'))
   or jsonb_typeof(p_command->'memberIds') is distinct from 'array' or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number'
   or coalesce(p_command->>'expectedVersion','')!~'^[0-9]{1,9}$' then raise exception 'Invalid fields' using errcode='22023';end if;
  v_duty:=p_command->>'dutyId';
  select * into v_service from app_private.worship_services where id=(p_command->>'serviceId')::uuid for update;
  if not found or v_service.status<>'published' then raise exception 'Choose a published service' using errcode='22023';end if;
  if not app_private.worship_can_manage(v_actor,v_duty) then raise exception 'Department authority required' using errcode='42501';end if;
  if v_service.begins_at<=now() then raise exception 'That service has already started' using errcode='23514';end if;
  select member_id,version into v_holder,v_version from app_private.worship_assignments where service_id=v_service.id and duty_id=v_duty;
  if coalesce(v_version,0)<>(p_command->>'expectedVersion')::integer then raise exception 'Someone changed this duty. Reload and try again' using errcode='40001';end if;
  if jsonb_typeof(p_command->'requestId')='string' then
   v_request:=(p_command->>'requestId')::uuid;
   if not exists(select 1 from app_private.worship_requests r where r.id=v_request and r.status='pending' and r.service_id=v_service.id and r.duty_id=v_duty
    and r.requested_by is not distinct from v_holder and r.assignment_version=coalesce(v_version,0)) then raise exception 'That request was already answered' using errcode='23514';end if;
  elsif v_holder is not null then raise exception 'That duty already has someone. Ask from their request, or when it is empty' using errcode='23514';
  end if;
  if exists(select 1 from app_private.worship_cover_asks where service_id=v_service.id and duty_id=v_duty and status='asking') then raise exception 'Someone is already being asked for this duty. Stop asking first' using errcode='23505';end if;
  select array_agg(x::uuid order by o) into v_ids from jsonb_array_elements_text(p_command->'memberIds') with ordinality t(x,o);
  if coalesce(cardinality(v_ids),0) not between 1 and 5 or (select count(distinct x) from unnest(v_ids) x)<>cardinality(v_ids) then raise exception 'Choose 1 to 5 members, in order' using errcode='22023';end if;
  foreach v_id in array v_ids loop
   if v_id is not distinct from v_holder then raise exception 'Ask someone other than the member on the duty' using errcode='23514';end if;
   if not app_private.worship_can_cover(v_id,v_service.id,v_duty) then raise exception 'Someone you chose cannot take that duty then' using errcode='23514';end if;
  end loop;
  insert into app_private.worship_cover_asks(service_id,duty_id,request_id,holder_id,assignment_version,mode,queue,asked_id,asked_at,expires_at,created_by)
   values(v_service.id,v_duty,v_request,v_holder,coalesce(v_version,0),case when cardinality(v_ids)>1 then 'next' else 'one' end,v_ids[2:],v_ids[1],clock_timestamp(),
    app_private.worship_cover_expiry(v_service.begins_at,clock_timestamp()),v_actor) returning * into v_ask;
  perform app_private.worship_cover_tell(v_ids[1],'cover-ask:'||v_ask.id||':'||v_ids[1],true);
  v_after:=jsonb_build_object('askId',v_ask.id,'mode',v_ask.mode);
 elsif v_op='stop' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','askId')) then raise exception 'Invalid fields' using errcode='22023';end if;
  select * into v_ask from app_private.worship_cover_asks where id=(p_command->>'askId')::uuid for update;
  if not found or not app_private.worship_can_manage(v_actor,v_ask.duty_id) then raise exception 'Department authority required' using errcode='42501';end if;
  if v_ask.status<>'asking' then raise exception 'That ask already ended' using errcode='23514';end if;
  update app_private.worship_cover_asks set status='stopped',closed_reason='stopped by a leader',updated_at=clock_timestamp() where id=v_ask.id;
  v_after:=jsonb_build_object('askId',v_ask.id,'status','stopped');
 elsif v_op='answer' then
  if exists(select 1 from jsonb_object_keys(p_command) k where k not in ('op','askId','decision')) or p_command->>'decision' not in ('accept','decline') then raise exception 'Invalid fields' using errcode='22023';end if;
  select * into v_ask from app_private.worship_cover_asks where id=(p_command->>'askId')::uuid for update;
  if not found or (v_ask.asked_id<>v_actor and not exists(select 1 from jsonb_array_elements(v_ask.tried) t where t->>'memberId'=v_actor::text))
   then raise exception 'You were not asked to cover this duty' using errcode='42501';end if;
  -- Ended already for this member (answered, stopped, out of time, moved on to the next member by the sweep, or the duty changed):
  -- say so without an error, so the sweep that ran first in this call is kept.
  if v_ask.status<>'asking' or v_ask.asked_id<>v_actor then return jsonb_build_object('askId',v_ask.id,'outcome','ended','status',v_ask.status);end if;
  if p_command->>'decision'='decline' then
   v_ask:=app_private.worship_cover_move_on(v_ask.id,'declined');
   v_after:=jsonb_build_object('askId',v_ask.id,'outcome','declined');
  else
   v_reason:=app_private.worship_cover_ask_current(v_ask);
   if v_reason is not null then
    update app_private.worship_cover_asks set status='closed',closed_reason=v_reason,updated_at=clock_timestamp() where id=v_ask.id;
    v_after:=jsonb_build_object('askId',v_ask.id,'outcome','closed');
   elsif not app_private.worship_can_cover(v_actor,v_ask.service_id,v_ask.duty_id) then
    v_ask:=app_private.worship_cover_move_on(v_ask.id,'could-not');
    v_after:=jsonb_build_object('askId',v_ask.id,'outcome','could-not');
   else
    -- The hand-over, with the asking leader's current rights; the assignment guard checks every rule again.
    perform app_private.worship_set_assignment(v_ask.created_by,v_ask.service_id,v_ask.duty_id,v_actor);
    update app_private.worship_services set version=version+1 where id=v_ask.service_id;
    if v_ask.request_id is not null then
     update app_private.worship_requests set status='approved',resolved_at=clock_timestamp(),resolved_by=v_ask.created_by where id=v_ask.request_id and status='pending';
    end if;
    update app_private.worship_cover_asks set status='accepted',tried=tried||jsonb_build_array(jsonb_build_object('memberId',v_actor,'outcome','accepted','at',clock_timestamp())),
     queue='{}',updated_at=clock_timestamp() where id=v_ask.id;
    perform app_private.worship_cover_tell(v_ask.created_by,'cover-end:'||v_ask.id,false);
    v_after:=jsonb_build_object('askId',v_ask.id,'outcome','accepted');
   end if;
  end if;
 else raise exception 'Unknown operation' using errcode='22023';
 end if;
 insert into app_private.worship_audit(actor_id,operation,service_id,before_data,after_data)
  values(v_actor,'cover.'||v_op,coalesce(v_service.id,v_ask.service_id),case when v_ask.id is null then null else jsonb_build_object('askId',v_ask.id,'dutyId',v_ask.duty_id) end,v_after);
 return v_after;
end $$;

-- What waits on this member, and the asks a leader started for duties they schedule (last 30 days).
create function app_private.worship_cover_asks_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 return jsonb_build_object('now',clock_timestamp(),
  'forMe',coalesce((select jsonb_agg(jsonb_build_object('askId',k.id,'serviceId',s.id,'dutyId',k.duty_id,'worship',s.worship_type,'period',s.period,'startsAt',s.begins_at,'expiresAt',k.expires_at) order by s.begins_at)
   from app_private.worship_cover_asks k join app_private.worship_services s on s.id=k.service_id
   where k.status='asking' and k.asked_id=v_actor and k.expires_at>now() and app_private.worship_cover_ask_current(k) is null),'[]'::jsonb),
  'led',coalesce((select jsonb_agg(jsonb_build_object('askId',k.id,'serviceId',k.service_id,'dutyId',k.duty_id,'startsAt',s.begins_at,'status',k.status,'closedReason',k.closed_reason,
    'asked',(select display_name from public.members where id=k.asked_id),'expiresAt',k.expires_at,'waiting',cardinality(k.queue),
    'tried',coalesce((select jsonb_agg(jsonb_build_object('name',m.display_name,'outcome',t->>'outcome') order by o) from jsonb_array_elements(k.tried) with ordinality x(t,o) join public.members m on m.id=(t->>'memberId')::uuid),'[]'::jsonb))
   order by s.begins_at,k.created_at)
   from app_private.worship_cover_asks k join app_private.worship_services s on s.id=k.service_id
   where k.updated_at>now()-interval '30 days' and app_private.worship_can_manage(v_actor,k.duty_id)),'[]'::jsonb),
  -- Duties a leader may ask someone to cover in the next 4 weeks: empty ones, and ones whose member asked off.
  'needs',coalesce((select jsonb_agg(n.j order by n.begins_at,n.sort_order) from (
    select s.begins_at,d.sort_order,jsonb_build_object('serviceId',s.id,'dutyId',d.id,'worship',s.worship_type,'period',s.period,'startsAt',s.begins_at,
     'version',coalesce(a.version,0),'requestId',r.id,'holder',case when a.member_id is null then null else (select display_name from public.members where id=a.member_id) end,
     'asking',exists(select 1 from app_private.worship_cover_asks k where k.service_id=s.id and k.duty_id=d.id and k.status='asking')) as j
    from app_private.worship_services s cross join app_private.worship_duties d
    left join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=d.id
    left join app_private.worship_requests r on r.service_id=s.id and r.duty_id=d.id and r.status='pending' and r.requested_by=a.member_id and r.assignment_version=a.version
    where s.status='published' and s.begins_at>now() and s.begins_at<now()+interval '28 days' and d.active
     and (a.member_id is null or r.id is not null) and app_private.worship_has_duty(s.worship_type,s.period,d.id) and app_private.worship_can_manage(v_actor,d.id)
    order by s.begins_at,d.sort_order limit 80) n),'[]'::jsonb));
end $$;

-- Who a leader may ask for one duty, best first: free and trained, fewest duties in the 4 weeks around the service.
create function app_private.worship_cover_candidates(p_service uuid,p_duty text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_start timestamptz;v_holder uuid;
begin
 if v_actor is null or not app_private.worship_can_manage(v_actor,p_duty) then raise exception 'Department authority required' using errcode='42501';end if;
 select begins_at into v_start from app_private.worship_services where id=p_service;
 if v_start is null then raise exception 'Choose a service' using errcode='22023';end if;
 select member_id into v_holder from app_private.worship_assignments where service_id=p_service and duty_id=p_duty;
 return jsonb_build_object('serviceId',p_service,'dutyId',p_duty,
  'version',coalesce((select version from app_private.worship_assignments where service_id=p_service and duty_id=p_duty),0),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('memberId',c.id,'name',c.display_name,'load',c.load) order by c.load,c.last nulls first,c.display_name,c.id)
   from (select m.id,m.display_name,
     (select count(*) from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id where a.member_id=m.id and s.status<>'cancelled' and s.begins_at between v_start-interval '14 days' and v_start+interval '14 days') as load,
     (select max(s.begins_at) from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id where a.member_id=m.id and a.duty_id=p_duty and s.begins_at<v_start) as last
    from public.members m where m.id is distinct from v_holder and m.status='active' and app_private.worship_can_cover(m.id,p_service,p_duty) order by m.display_name limit 60) c),'[]'::jsonb));
end $$;

create function public.worship_cover_ask_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_cover_ask_command(p_command)$$;
create function public.worship_cover_asks_read() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_cover_asks_read()$$;
create function public.worship_cover_candidates(p_service uuid,p_duty text) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_cover_candidates(p_service,p_duty)$$;
create function public.worship_cover_sweep() returns integer language sql volatile security invoker set search_path='' as $$select app_private.worship_cover_sweep()$$;
revoke all on function app_private.worship_cover_expiry(timestamptz,timestamptz),app_private.worship_cover_tell(uuid,text,boolean),app_private.worship_cover_ask_current(app_private.worship_cover_asks),
 app_private.worship_cover_move_on(uuid,text),app_private.worship_cover_sweep(),app_private.worship_cover_ask_command(jsonb),app_private.worship_cover_asks_read(),app_private.worship_cover_candidates(uuid,text),
 public.worship_cover_ask_command(jsonb),public.worship_cover_asks_read(),public.worship_cover_candidates(uuid,text),public.worship_cover_sweep() from public,anon,authenticated,service_role;
grant execute on function app_private.worship_cover_ask_command(jsonb),app_private.worship_cover_asks_read(),app_private.worship_cover_candidates(uuid,text),
 public.worship_cover_ask_command(jsonb),public.worship_cover_asks_read(),public.worship_cover_candidates(uuid,text) to authenticated;
grant execute on function app_private.worship_cover_sweep(),public.worship_cover_sweep() to service_role;

-- The 5-minute sweep on the database's own scheduler, where pg_cron exists (not in the PGlite test database).
do $cron$
begin
 if not exists(select 1 from pg_available_extensions where name='pg_cron') then raise notice 'pg_cron is not available; asks move on when someone next uses them';return;end if;
 create extension if not exists pg_cron;
 perform cron.schedule('lvz-worship-cover-sweep','*/5 * * * *','select app_private.worship_cover_sweep()');
end $cron$;
notify pgrst,'reload schema';
commit;
