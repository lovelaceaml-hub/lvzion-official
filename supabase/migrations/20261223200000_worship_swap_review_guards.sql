begin;

-- Preserve existing assignments in one-way eligibility and recheck both locked services on approval.
create or replace function app_private.worship_swap_fits(p_to uuid,p_service uuid,p_duty text,p_rservice uuid,p_rduty text,p_from uuid) returns boolean language sql stable set search_path='' as $$
 select app_private.worship_eligible(p_to,p_duty) and app_private.worship_available(p_to,p_service)
  and app_private.worship_allowed_together(coalesce((select array_agg(a.duty_id) from app_private.worship_assignments a
   where a.service_id=p_service and a.member_id=p_to and (a.service_id,a.duty_id) is distinct from (p_rservice,p_rduty)),'{}'::text[])||array[p_duty])
  and (p_rservice is null or (
   app_private.worship_eligible(p_from,p_rduty) and app_private.worship_available(p_from,p_rservice)
   and app_private.worship_allowed_together(coalesce((select array_agg(a.duty_id) from app_private.worship_assignments a
    where a.service_id=p_rservice and a.member_id=p_from and not (p_rservice=p_service and a.duty_id=p_duty)),'{}'::text[])||array[p_rduty])))
$$;

create or replace function app_private.worship_board_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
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
   if v_service.status is distinct from 'published'
    or (v_swap.return_service_id is not null and v_rservice.status is distinct from 'published')
   then raise exception 'A service in the swap is no longer published' using errcode='40001';end if;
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

commit;
