-- My Week: "I can't make it" in one step, open duties that need cover, and this week's follow-ups.
-- Additive only. It adds two private tables and a few functions; no existing table, rule or row changes.
-- Asking off still goes through worship_command('request') and the leader still decides with
-- worship_command('resolve'), so no duty ever moves without the leader.
-- Nothing here sends email, text or push: leaders get the same generic in-app notice other changes make.
begin;

-- What the member added when asking off. Kept apart from worship_requests so the reason never enters
-- the request audit and the plain "Request change" in Worship Duty stays between member and leader.
create table app_private.worship_cover_requests (
 request_id uuid primary key references app_private.worship_requests on delete restrict,
 cover_open boolean not null,
 reason text check(reason in ('work','travel','unwell','family','other')),
 created_at timestamptz not null default clock_timestamp()
);
-- An offer belongs to one exact opening: the same request, or the same version of an empty duty.
-- Once the leader changes the duty the offer no longer matches and simply stops showing.
create table app_private.worship_cover_offers (
 id uuid primary key default gen_random_uuid(),
 service_id uuid not null references app_private.worship_services on delete restrict,
 duty_id text not null references app_private.worship_duties on delete restrict,
 member_id uuid not null references public.members on delete restrict,
 request_id uuid references app_private.worship_requests on delete restrict,
 assignment_version integer not null check(assignment_version>=0),
 offered_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz,
 unique nulls not distinct (service_id,duty_id,member_id,assignment_version,request_id)
);
create index worship_cover_offers_member on app_private.worship_cover_offers(member_id);
create index worship_cover_offers_duty on app_private.worship_cover_offers(duty_id);
create index worship_cover_offers_request on app_private.worship_cover_offers(request_id);
alter table app_private.worship_cover_requests enable row level security;
alter table app_private.worship_cover_offers enable row level security;
revoke all on app_private.worship_cover_requests,app_private.worship_cover_offers from public,anon,authenticated,service_role;

-- WHO MAY COVER. Anthony's choice (December 2026): only people trained for the duty. To change who sees
-- open duties, change this one function. "Trained" is the Worship Duty qualification plus current
-- department membership; the person must also be free and not already on a duty that cannot be paired.
create function app_private.worship_can_cover(p_member uuid,p_service uuid,p_duty text) returns boolean
language sql stable set search_path='' as $$
 select app_private.worship_eligible(p_member,p_duty) and app_private.worship_available(p_member,p_service)
  and app_private.worship_allowed_together(coalesce((select array_agg(a.duty_id) from app_private.worship_assignments a
   where a.service_id=p_service and a.member_id=p_member and a.duty_id<>p_duty),'{}'::text[])||array[p_duty])
$$;

-- Duties that need someone: empty, or the member on them asked off and offered the duty for cover.
create function app_private.worship_cover_cells(p_from timestamptz,p_to timestamptz)
returns table(service_id uuid,duty_id text,worship_type text,period text,begins_at timestamptz,ends_at timestamptz,
 sort_order smallint,holder_id uuid,request_id uuid,assignment_version integer)
language sql stable set search_path='' as $$
 select s.id,d.id,s.worship_type,s.period,s.begins_at,s.ends_at,d.sort_order,a.member_id,r.id,coalesce(a.version,0)
 from app_private.worship_services s cross join app_private.worship_duties d
 left join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=d.id
 left join app_private.worship_requests r on r.service_id=s.id and r.duty_id=d.id and r.status='pending'
  and r.requested_by=a.member_id and r.assignment_version=a.version
  and exists(select 1 from app_private.worship_cover_requests c where c.request_id=r.id and c.cover_open)
 where s.status='published' and s.begins_at>now() and s.begins_at>=p_from and s.begins_at<p_to
  and (a.member_id is null or r.id is not null)
  and app_private.worship_has_duty(s.worship_type,s.period,d.id)
$$;

-- One member's view of one week. It never names who asked off or why, and lists only duties they may cover.
create function app_private.worship_cover_week(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>6 then raise exception 'Choose one week' using errcode='22023';end if;
 return jsonb_build_object(
  'open',coalesce((select jsonb_agg(jsonb_build_object('serviceId',c.service_id,'dutyId',c.duty_id,'worship',c.worship_type,'period',c.period,
    'startsAt',c.begins_at,'endsAt',c.ends_at,'askedOff',c.request_id is not null,
    'offered',exists(select 1 from app_private.worship_cover_offers o where o.service_id=c.service_id and o.duty_id=c.duty_id and o.member_id=v_actor
     and o.withdrawn_at is null and o.assignment_version=c.assignment_version and o.request_id is not distinct from c.request_id)
   ) order by c.begins_at,c.service_id,c.sort_order)
   from app_private.worship_cover_cells(p_from::timestamp at time zone 'America/Los_Angeles',(p_to+1)::timestamp at time zone 'America/Los_Angeles') c
   where c.holder_id is distinct from v_actor and app_private.worship_can_cover(v_actor,c.service_id,c.duty_id)),'[]'::jsonb),
  'asked',coalesce((select jsonb_agg(jsonb_build_object('requestId',r.id,'reason',n.reason,'coverOpen',n.cover_open) order by r.created_at,r.id)
   from app_private.worship_requests r join app_private.worship_cover_requests n on n.request_id=r.id
   where r.requested_by=v_actor and r.status='pending'),'[]'::jsonb));
end $$;

-- What a leader needs to answer: reasons and offers, only for duties that leader may schedule.
create function app_private.worship_cover_leader() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 return jsonb_build_object(
  'notes',coalesce((select jsonb_agg(jsonb_build_object('requestId',r.id,'reason',n.reason) order by r.created_at,r.id)
   from app_private.worship_requests r join app_private.worship_cover_requests n on n.request_id=r.id
   where r.status='pending' and n.reason is not null and app_private.worship_can_manage(v_actor,r.duty_id)),'[]'::jsonb),
  'offers',coalesce((select jsonb_agg(jsonb_build_object('serviceId',o.service_id,'dutyId',o.duty_id,'memberId',m.id,'name',m.display_name) order by o.offered_at,o.id)
   from app_private.worship_cover_offers o join public.members m on m.id=o.member_id
   join app_private.worship_cover_cells(now(),'infinity') c on c.service_id=o.service_id and c.duty_id=o.duty_id
    and c.assignment_version=o.assignment_version and c.request_id is not distinct from o.request_id
   where o.withdrawn_at is null and app_private.worship_can_manage(v_actor,o.duty_id)
    and app_private.worship_can_cover(o.member_id,o.service_id,o.duty_id)),'[]'::jsonb));
end $$;

-- The generic "new update" notice in Updates for each leader of the duty. Once per request or offer.
create function app_private.worship_cover_notify(p_actor uuid,p_duty text,p_reference text) returns void
language sql volatile set search_path='' as $$
 insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
 select app_private.worship_module_id(),m.id,false,p_reference||':'||m.id::text from public.members m
 where m.id<>p_actor and m.status in ('active','intake') and app_private.worship_can_manage(m.id,p_duty)
 on conflict(module_id,external_reference) where external_reference is not null do nothing
$$;

create function app_private.worship_cover_command(p_command jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid;v_op text;v_service uuid;v_duty text;v_request uuid;v_offer uuid;v_cell record;
begin
 -- Same lock as worship_command: an offer and the leader's answer cannot interleave.
 perform pg_advisory_xact_lock(741085);
 v_actor:=app_private.current_member_id();
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>1024 then raise exception 'Invalid command' using errcode='22023';end if;
 v_op:=p_command->>'op';
 if v_op is null or v_op not in ('ask','offer','take_back') or not(p_command?&array['serviceId','dutyId'])
  or exists(select 1 from jsonb_object_keys(p_command) k where k<>all(case v_op when 'ask' then array['op','serviceId','dutyId','expectedVersion','cover','reason'] else array['op','serviceId','dutyId'] end))
  then raise exception 'Invalid command fields' using errcode='22023';end if;
 v_service:=(p_command->>'serviceId')::uuid;v_duty:=p_command->>'dutyId';
 if v_op='ask' then
  if jsonb_typeof(p_command->'cover') is distinct from 'boolean' or coalesce(jsonb_typeof(p_command->'reason'),'null') not in ('null','string') then raise exception 'Invalid command fields' using errcode='22023';end if;
  -- The existing command proves this is the member's own published, future duty at the version they saw.
  v_request:=(app_private.worship_command(jsonb_build_object('op','request','serviceId',v_service,'dutyId',v_duty,'expectedVersion',p_command->'expectedVersion'))->>'requestId')::uuid;
  insert into app_private.worship_cover_requests(request_id,cover_open,reason) values(v_request,(p_command->>'cover')::boolean,p_command->>'reason');
  perform app_private.worship_cover_notify(v_actor,v_duty,'cover-ask:'||v_request::text);
  return jsonb_build_object('ok',true);
 elsif v_op='offer' then
  if not app_private.worship_can_cover(v_actor,v_service,v_duty) then raise exception 'Not able to cover this duty' using errcode='23514';end if;
  -- No date limit, like the week page: any opening a member can see can be offered for.
  select * into v_cell from app_private.worship_cover_cells(now(),'infinity') c where c.service_id=v_service and c.duty_id=v_duty and c.holder_id is distinct from v_actor;
  if not found then raise exception 'Duty no longer needs cover' using errcode='40001';end if;
  insert into app_private.worship_cover_offers(service_id,duty_id,member_id,request_id,assignment_version)
   values(v_service,v_duty,v_actor,v_cell.request_id,v_cell.assignment_version)
   on conflict(service_id,duty_id,member_id,assignment_version,request_id) do update set withdrawn_at=null returning id into v_offer;
  perform app_private.worship_cover_notify(v_actor,v_duty,'cover-offer:'||v_offer::text);
 else
  update app_private.worship_cover_offers set withdrawn_at=clock_timestamp() where service_id=v_service and duty_id=v_duty and member_id=v_actor and withdrawn_at is null;
  if not found then raise exception 'No offer to take back' using errcode='40001';end if;
 end if;
 insert into app_private.worship_audit(actor_id,operation,service_id,after_data) values(v_actor,'cover.'||v_op,v_service,jsonb_build_object('dutyId',v_duty));
 return jsonb_build_object('ok',true);
end $$;

create function public.worship_cover_week(p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_cover_week(p_from,p_to)$$;
create function public.worship_cover_leader() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_cover_leader()$$;
create function public.worship_cover_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_cover_command(p_command)$$;
revoke all on function app_private.worship_can_cover(uuid,uuid,text),app_private.worship_cover_cells(timestamptz,timestamptz),app_private.worship_cover_notify(uuid,text,text),
 app_private.worship_cover_week(date,date),app_private.worship_cover_leader(),app_private.worship_cover_command(jsonb),
 public.worship_cover_week(date,date),public.worship_cover_leader(),public.worship_cover_command(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.worship_cover_week(date,date),app_private.worship_cover_leader(),app_private.worship_cover_command(jsonb),
 public.worship_cover_week(date,date),public.worship_cover_leader(),public.worship_cover_command(jsonb) to authenticated;

-- People to follow up with: the member's OWN scheduled follow-ups from their private Contacts, overdue or due
-- by the given day. Same owner checks and filters as contacts_private.agenda(); nobody else's records are read.
do $contacts$ begin
 if to_regnamespace('contacts_private') is not null then
  execute $fn$
create function contacts_private.week(p_through date) returns jsonb
language plpgsql stable security definer set search_path='' as $body$
declare a uuid:=contacts_private.actor();begin
 if p_through is null or p_through>current_date+400 then raise exception using errcode='22023',message='Invalid Contacts request';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'contact_id',f.contact_id,'version',f.version,'name',f.display_name,
  'phone',f.phone,'action',f.action,'due',f.due_at) order by f.due_at,f.id)
 from (select f.id,f.contact_id,r.version,r.display_name,r.phone,f.action,f.due_at
  from contacts_private.follow_ups f join contacts_private.records r on r.id=f.contact_id
  where r.owner_member_id=a and f.assigned_member_id=a and f.state='scheduled'
  and r.archived_at is null and not r.do_not_contact and r.lifecycle in ('new','active')
  and f.due_at<(p_through+1)::timestamp at time zone 'America/Los_Angeles'
  order by f.due_at,f.id limit 50) f),'[]'::jsonb);
end$body$;
$fn$;
  execute $fn$
create function public.contacts_week_r1(p_through date) returns jsonb
language sql stable security invoker set search_path='' as $body$select contacts_private.week(p_through)$body$;
$fn$;
  execute 'revoke all on function contacts_private.week(date),public.contacts_week_r1(date) from public,anon,authenticated,service_role';
  execute 'grant execute on function contacts_private.week(date),public.contacts_week_r1(date) to authenticated';
 end if;
end $contacts$;

notify pgrst,'reload schema';
commit;
