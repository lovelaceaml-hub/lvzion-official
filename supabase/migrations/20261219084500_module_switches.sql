-- Owner module switches (one app plan hm-p03; Anthony's answer to hm-d03, option a: "A switch in the app for the
-- owner. You can open, pause or retire a module yourself, with a logged reason.").
-- Adds a 'paused' status: a paused module is closed to everyone like a draft (module_allowed and module_manager
-- already require 'approved'), and its records stay as they are. Opening it again restores the same access.
-- Only the owner (app_private.is_owner) reads the list or changes a status. Every change records the reason in
-- app_private.audit_events (operation 'module.switch'). Commands are retry safe through command_receipts.
begin;

alter table app_private.app_modules drop constraint if exists app_modules_status_check;
alter table app_private.app_modules add constraint app_modules_status_check
 check(status in ('draft','approved','paused','retired'));

create or replace function public.module_switches() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.organization_member_id();
begin
 if not app_private.is_owner(actor) then raise exception 'Owner required' using errcode='42501';end if;
 return jsonb_build_object(
  'modules',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'key',m.module_key,'name',m.display_name,
    'status',m.status,'route',m.route_path,'updatedAt',m.updated_at) order by m.display_name,m.id)
   from app_private.app_modules m),'[]'::jsonb),
  'log',coalesce((select jsonb_agg(x.item order by x.at desc,x.id desc) from (
    select e.id,e.occurred_at at,jsonb_build_object('id',e.id,'at',e.occurred_at,'module',e.after_state->>'name',
     'from',e.before_state->>'status','to',e.after_state->>'status','reason',e.reason) item
    from app_private.audit_events e where e.operation='module.switch'
    order by e.occurred_at desc,e.id desc limit 30) x),'[]'::jsonb));
end $$;

create or replace function public.module_switch_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid;req uuid;mid uuid;target text;why text;k text;out_data jsonb;
 receipt app_private.command_receipts%rowtype;row_data app_private.app_modules%rowtype;
begin
 actor:=app_private.organization_member_id();
 if not app_private.is_owner(actor) then raise exception 'Owner required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid command' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_command) loop
  if k not in ('requestId','moduleId','status','expectedStatus','reason') then raise exception 'Invalid command fields' using errcode='22023';end if;
 end loop;
 begin req:=(p_command->>'requestId')::uuid;mid:=(p_command->>'moduleId')::uuid;exception when others then raise exception 'Invalid request' using errcode='22023';end;
 if req is null or mid is null then raise exception 'Invalid request' using errcode='22023';end if;
 select * into receipt from app_private.command_receipts r where r.actor_member_id=actor and r.request_id=req;
 if found then
  if receipt.action<>'module.switch' or receipt.payload_hash<>md5((p_command-'requestId')::text) then raise exception 'Request ID reused' using errcode='22023';end if;
  return receipt.result;
 end if;
 target:=p_command->>'status';
 if target is null or target not in ('approved','paused','retired') then raise exception 'Choose open, pause or retire' using errcode='22023';end if;
 why:=regexp_replace(btrim(coalesce(p_command->>'reason','')),'\s+',' ','g');
 if length(why) not between 5 and 300 then raise exception 'Give a reason of 5 to 300 characters' using errcode='22023';end if;
 select * into row_data from app_private.app_modules m where m.id=mid for update;
 if row_data.id is null then raise exception 'Module unavailable' using errcode='22023';end if;
 if row_data.status is distinct from p_command->>'expectedStatus' then
  raise exception 'This module changed since you opened the page. Reload and check it again' using errcode='40001';
 end if;
 if row_data.status=target then raise exception 'The module already has that status' using errcode='22023';end if;
 update app_private.app_modules set status=target,updated_at=clock_timestamp(),
  approved_at=case when target='approved' then coalesce(approved_at,clock_timestamp()) else approved_at end,
  approved_by=case when target='approved' then coalesce(approved_by,actor) else approved_by end
  where id=mid;
 insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
  values(actor,'module.switch',why,jsonb_build_object('module',mid,'name',row_data.display_name,'status',row_data.status),
   jsonb_build_object('module',mid,'name',row_data.display_name,'status',target));
 out_data:=jsonb_build_object('ok',true,'moduleId',mid,'status',target);
 insert into app_private.command_receipts(actor_member_id,request_id,action,payload_hash,result)
  values(actor,req,'module.switch',md5((p_command-'requestId')::text),out_data);
 return out_data;
end $$;

revoke all on function public.module_switches(),public.module_switch_command(jsonb) from public,anon;
grant execute on function public.module_switches(),public.module_switch_command(jsonb) to authenticated;

commit;
