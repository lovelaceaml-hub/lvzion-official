-- Historical roster labels occupy their original duty without identifying a member.
begin;
alter table app_private.worship_assignments add column legacy_held boolean not null default false,
 add constraint worship_hold_has_no_member check (not legacy_held or member_id is null);
create table app_private.worship_roster_hold_services (
 source_day date not null, source_period text not null,
 service_id uuid not null unique references app_private.worship_services(id) on delete restrict,
 primary key(source_day,source_period)
);
create table app_private.worship_roster_holds (
 service_id uuid not null, duty_id text not null,
 source_name text not null check(length(source_name) between 2 and 120),
 match_key text not null,
 attached_member_id uuid references public.members(id) on delete restrict,
 attached_at timestamptz,
 approval_id uuid references app_private.onboarding_match_approvals(id) on delete restrict,
 match_row_id uuid,
 match_version integer,
 primary key(service_id,duty_id),
 foreign key(service_id,duty_id) references app_private.worship_assignments(service_id,duty_id) on delete restrict,
 foreign key(service_id) references app_private.worship_roster_hold_services(service_id) on delete restrict,
 check ((attached_member_id is null) = (attached_at is null)),
 check ((attached_at is null and approval_id is null and match_row_id is null and match_version is null) or
        (attached_at is not null and approval_id is not null and match_row_id is not null and match_version is not null))
);
create index worship_roster_hold_match on app_private.worship_roster_holds(match_key);
alter table app_private.worship_roster_hold_services enable row level security;
alter table app_private.worship_roster_holds enable row level security;
revoke all on app_private.worship_roster_hold_services,app_private.worship_roster_holds from public,anon,authenticated,service_role;

-- All assignment writers share this guard, including older import and batch entry points.
create function app_private.worship_roster_hold_guard() returns trigger
 language plpgsql set search_path='' as $$
begin
 if not old.legacy_held then
  if tg_op='DELETE' then return old; end if;
  return new;
 end if;
 if tg_op='UPDATE' and not new.legacy_held and new.member_id is null
    and (new.service_id,new.duty_id)=(old.service_id,old.duty_id)
    and exists(select 1 from app_private.worship_roster_holds h where h.service_id=old.service_id and h.duty_id=old.duty_id and h.attached_at is not null) then
  return new;
 end if;
 raise exception 'This legacy assignment is waiting for a match.' using errcode='23514';
end $$;
create trigger worship_roster_hold_guard before update or delete on app_private.worship_assignments
 for each row execute function app_private.worship_roster_hold_guard();

-- Service changes cannot make a held position disappear under a different service type.
create function app_private.worship_roster_hold_service_guard() returns trigger
 language plpgsql set search_path='' as $$
begin
 if (new.worship_type,new.period) is distinct from (old.worship_type,old.period) and
    exists(select 1 from app_private.worship_assignments a where a.service_id=old.id and a.legacy_held
      and not app_private.worship_has_duty(new.worship_type,new.period,a.duty_id)) then
  raise exception 'Service has an inapplicable legacy assignment.' using errcode='23514';
 end if;
 return new;
end $$;
create trigger worship_roster_hold_service_guard before update of worship_type,period on app_private.worship_services
 for each row execute function app_private.worship_roster_hold_service_guard();

create function app_private.worship_roster_hold_load(p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare item jsonb;cell jsonb;svc app_private.worship_services;start_at timestamptz;
 day date;v_period text;kind text;duty text;label text;dry boolean;
 previous app_private.worship_roster_holds; registered uuid; existing integer;
 seen_days text[]:='{}'; seen_duties text[];
 created integer:=0; reused integer:=0; stages integer:=0; kept integer:=0;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8388608
   or exists(select 1 from jsonb_object_keys(p) k where k not in ('dryRun','services'))
   or jsonb_typeof(p->'services') is distinct from 'array'
   or (p?'dryRun' and jsonb_typeof(p->'dryRun') is distinct from 'boolean') then
  raise exception 'Invalid roster import.' using errcode='22023';
 end if;
 if jsonb_array_length(p->'services') not between 1 and 600 then
  raise exception 'Invalid service count.' using errcode='22023';
 end if;
 dry:=coalesce((p->>'dryRun')::boolean,true);
 perform pg_advisory_xact_lock(741085);
 if not exists(select 1 from app_private.app_modules m where m.id=app_private.worship_module_id() and m.status='approved' and m.approved_at is not null) then
  raise exception 'Worship Duty is unavailable.' using errcode='42501';
 end if;
 begin
  -- The history flag only permits past source cells, never a new upcoming inapplicable duty.
  perform set_config('lvz.worship_history_import','on',true);
  for item in select value from jsonb_array_elements(p->'services') loop
   if jsonb_typeof(item) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(item) k where k not in ('date','time','label','worship','duties'))
      or coalesce(item->>'date','')!~'^\d{4}-\d{2}-\d{2}$'
      or coalesce(item->>'label','') not in ('Early Morning','Morning','Afternoon','Evening','Commemoration')
      or length(btrim(coalesce(item->>'worship',''))) not between 2 and 80
      or jsonb_typeof(item->'duties') is distinct from 'array' then
    raise exception 'Invalid roster service.' using errcode='22023';
   end if;
   day:=(item->>'date')::date; v_period:=item->>'label'; kind:=btrim(item->>'worship');
   if (day::text||'|'||v_period)=any(seen_days) then raise exception 'Duplicate source service.' using errcode='22023'; end if;
   seen_days:=array_append(seen_days,day::text||'|'||v_period);
   start_at:=app_private.church_local_instant(day,item->>'time');
   if start_at is null then raise exception 'Missing service time.' using errcode='22023'; end if;
   select h.service_id into registered from app_private.worship_roster_hold_services h where h.source_day=day and h.source_period=v_period;
   select count(*) into existing from app_private.worship_services s
    where s.begins_at >= (day::timestamp at time zone 'America/Los_Angeles')
      and s.begins_at < ((day+1)::timestamp at time zone 'America/Los_Angeles') and s.period=v_period;
   if existing>1 then raise exception 'Ambiguous target service.' using errcode='23514'; end if;
   select * into svc from app_private.worship_services s where s.begins_at=start_at and s.period=v_period;
   if existing>0 and not found then raise exception 'Target service time differs.' using errcode='23514'; end if;
   if registered is not null and (svc.id is distinct from registered or svc.status<>'published') then
    raise exception 'Previously imported service changed.' using errcode='23514';
   end if;
   if svc.id is not null and (svc.worship_type<>kind or svc.status<>'published') then
    raise exception 'Target service details differ.' using errcode='23514';
   end if;
   if svc.id is null then
    -- Do not implicitly adopt an existing shared service with a different time or duration.
    if exists(select 1 from app_private.church_services c where c.starts_at=start_at and c.place='Main Sanctuary') then
      raise exception 'Review the existing shared service first.' using errcode='23514';
    end if;
    insert into app_private.worship_services(worship_type,period,begins_at,ends_at,status)
     values(kind,v_period,start_at,start_at+interval '120 minutes','published') returning * into svc;
    created:=created+1;
   else reused:=reused+1;
   end if;
   insert into app_private.worship_roster_hold_services(source_day,source_period,service_id)
    values(day,v_period,svc.id) on conflict(source_day,source_period) do nothing;
   seen_duties:='{}'; existing:=0;
   for cell in select value from jsonb_array_elements(item->'duties') loop
    if jsonb_typeof(cell) is distinct from 'object'
      or exists(select 1 from jsonb_object_keys(cell) k where k not in ('duty','name'))
      or jsonb_typeof(cell->'duty') is distinct from 'string' or jsonb_typeof(cell->'name') is distinct from 'string' then
     raise exception 'Invalid roster cell.' using errcode='22023';
    end if;
    duty:=app_private.worship_import_duty(cell->>'duty'); label:=btrim(cell->>'name');
    if duty is null or length(label) not between 2 and 120 or label~'[[:cntrl:]]' then
     raise exception 'Invalid roster duty or label.' using errcode='22023';
    end if;
    if duty=any(seen_duties) then raise exception 'Duplicate source duty.' using errcode='22023'; end if;
    seen_duties:=array_append(seen_duties,duty);
    select * into previous from app_private.worship_roster_holds h where h.service_id=svc.id and h.duty_id=duty;
    if found then
     if previous.source_name<>label then raise exception 'Previously imported roster label changed.' using errcode='23514'; end if;
     kept:=kept+1; continue;
    end if;
    insert into app_private.worship_assignments(service_id,duty_id,legacy_held) values(svc.id,duty,true)
     on conflict(service_id,duty_id) do update set legacy_held=true,version=app_private.worship_assignments.version+1,updated_at=clock_timestamp()
     where app_private.worship_assignments.member_id is null and not app_private.worship_assignments.legacy_held;
    if not found then raise exception 'Target duty is already occupied.' using errcode='23514'; end if;
    insert into app_private.worship_roster_holds(service_id,duty_id,source_name,match_key)
     values(svc.id,duty,label,app_private.onboarding_name_key(label));
    stages:=stages+1; existing:=existing+1;
   end loop;
   if exists(select 1 from app_private.worship_roster_holds h where h.service_id=svc.id and not(h.duty_id=any(seen_duties))) then
    raise exception 'Previously imported source duty is missing.' using errcode='23514';
   end if;
   if existing>0 then update app_private.worship_services set version=version+1 where id=svc.id; end if;
  end loop;
  perform set_config('lvz.worship_history_import','',true);
  if dry then raise exception 'roster_hold_preview' using errcode='P0001'; end if;
 exception when sqlstate 'P0001' then
  if sqlerrm<>'roster_hold_preview' then raise; end if;
 end;
 return jsonb_build_object('dryRun',dry,'servicesCreated',created,'servicesReused',reused,'holdsCreated',stages,'holdsKept',kept);
end $$;

create function app_private.worship_roster_hold_attach(p_match_id uuid,p_expected_version int,p_dry_run boolean default true)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare picked app_private.onboarding_matches; approval app_private.onboarding_match_approvals;
 cell app_private.worship_roster_holds; svc app_private.worship_services; dry boolean:=coalesce(p_dry_run,true);
 past integer:=0; future integer:=0; kept integer:=0;
begin
 perform pg_advisory_xact_lock(741085);
 select * into approval from app_private.onboarding_match_approvals where source='worship-duty' and withdrawn_at is null;
 if not found or approval.list_digest is distinct from app_private.onboarding_digest('worship-duty')
    or not app_private.is_owner(approval.approved_by)
    or not app_private.module_allowed(approval.approved_by,app_private.worship_module_id()) then
  raise exception 'A current owner-approved Worship Duty match list is required.' using errcode='42501';
 end if;
 select * into picked from app_private.onboarding_matches where id=p_match_id and source='worship-duty' and state='confirmed';
 if not found or picked.version is distinct from p_expected_version then
  raise exception 'The confirmed match changed. Review it again.' using errcode='40001';
 end if;
 begin
  for cell in select * from app_private.worship_roster_holds h where h.match_key=picked.name_key order by h.service_id,h.duty_id for update loop
   if cell.attached_at is not null then
    if cell.attached_member_id<>picked.member_id then raise exception 'This legacy duty already has a different verified match.' using errcode='23514'; end if;
    kept:=kept+1;continue;
   end if;
   select * into svc from app_private.worship_services where id=cell.service_id for update;
   if svc.status<>'published' then raise exception 'The legacy service is no longer published.' using errcode='23514'; end if;
   if svc.begins_at>clock_timestamp() and exists(
    select 1 from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id
    where a.member_id=picked.member_id and s.id<>svc.id and s.status<>'cancelled' and s.begins_at<svc.ends_at and s.ends_at>svc.begins_at
   ) then raise exception 'The verified member already serves at an overlapping service.' using errcode='23514'; end if;
   update app_private.worship_roster_holds set attached_member_id=picked.member_id,attached_at=clock_timestamp(),
    approval_id=approval.id,match_row_id=picked.id,match_version=picked.version
    where service_id=cell.service_id and duty_id=cell.duty_id;
   update app_private.worship_assignments set legacy_held=false
    where service_id=cell.service_id and duty_id=cell.duty_id and legacy_held and member_id is null;
   if not found then raise exception 'The held duty changed.' using errcode='40001'; end if;
   if svc.begins_at<=clock_timestamp() then
    perform set_config('lvz.worship_history_import','on',true);
    update app_private.worship_assignments set member_id=picked.member_id,version=version+1,updated_at=clock_timestamp()
     where service_id=cell.service_id and duty_id=cell.duty_id;
    perform set_config('lvz.worship_history_import','',true);
    past:=past+1;
   else
    perform app_private.worship_set_assignment(approval.approved_by,cell.service_id,cell.duty_id,picked.member_id);
    future:=future+1;
   end if;
   update app_private.worship_services set version=version+1 where id=cell.service_id;
  end loop;
  if dry then raise exception 'roster_hold_preview' using errcode='P0001'; end if;
 exception when sqlstate 'P0001' then
  if sqlerrm<>'roster_hold_preview' then raise;end if;
 end;
 return jsonb_build_object('dryRun',dry,'pastAttached',past,'upcomingAttached',future,'alreadyAttached',kept);
end $$;

-- Private parity read. Current native member changes remain visible as differences.
create function app_private.worship_roster_hold_compare(p_from date,p_to date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result jsonb:=app_private.worship_import_compare(p_from,p_to);
begin
 return jsonb_set(result,'{services}',coalesce((
  select jsonb_agg(entry.value||jsonb_build_object('legacyDuties',coalesce((
   select jsonb_object_agg(h.duty_id,h.source_name)
   from app_private.worship_services s join app_private.worship_assignments a on a.service_id=s.id
   join app_private.worship_roster_holds h on h.service_id=a.service_id and h.duty_id=a.duty_id
   where s.status<>'cancelled' and s.period=entry.value->>'label'
     and to_char(s.begins_at at time zone 'America/Los_Angeles','YYYY-MM-DD')=entry.value->>'date'
     and to_char(s.begins_at at time zone 'America/Los_Angeles','HH24:MI')=entry.value->>'time'
     and (a.legacy_held or a.member_id=h.attached_member_id)
  ),'{}'::jsonb)) order by entry.ordinality)
  from jsonb_array_elements(result->'services') with ordinality entry
 ),'[]'::jsonb));
end $$;

create function public.worship_roster_hold_load(p jsonb) returns jsonb
 language sql volatile security invoker set search_path='' as $$select app_private.worship_roster_hold_load(p)$$;
create function public.worship_roster_hold_attach(p_match_id uuid,p_expected_version int,p_dry_run boolean default true) returns jsonb
 language sql volatile security invoker set search_path='' as $$select app_private.worship_roster_hold_attach(p_match_id,p_expected_version,p_dry_run)$$;
create function public.worship_roster_hold_compare(p_from date,p_to date) returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.worship_roster_hold_compare(p_from,p_to)$$;

revoke all on function app_private.worship_roster_hold_guard(),app_private.worship_roster_hold_service_guard()
 from public,anon,authenticated,service_role;
revoke all on function app_private.worship_roster_hold_load(jsonb),app_private.worship_roster_hold_attach(uuid,int,boolean),app_private.worship_roster_hold_compare(date,date),
 public.worship_roster_hold_load(jsonb),public.worship_roster_hold_attach(uuid,int,boolean),public.worship_roster_hold_compare(date,date)
 from public,anon,authenticated,service_role;
grant execute on function app_private.worship_roster_hold_load(jsonb),app_private.worship_roster_hold_attach(uuid,int,boolean),app_private.worship_roster_hold_compare(date,date),
 public.worship_roster_hold_load(jsonb),public.worship_roster_hold_attach(uuid,int,boolean),public.worship_roster_hold_compare(date,date)
 to service_role;

-- Keep the current visibility policies and wrappers. Fail migration if the expected
-- query text changed, rather than silently leaving an ungated vacancy path.
create function app_private.patch_worship_roster_holds(p_function regprocedure,p_old text,p_new text) returns void
 language plpgsql set search_path='' as $$
declare definition text:=pg_get_functiondef(p_function);
begin
 if (length(definition)-length(replace(definition,p_old,'')))<>length(p_old) then
  raise exception 'Unexpected Worship Duty function definition: %',p_function;
 end if;
 execute replace(definition,p_old,p_new);
end $$;
-- Source occupancy can represent a legacy slot that today's applicability rules would decline.
-- The normal invariants still apply when it is attached to a real upcoming member.
select app_private.patch_worship_roster_holds('app_private.worship_assignment_guard()',
 $old$  select * into s from app_private.worship_services$old$,
 $new$  if new.legacy_held then return new; end if;
  select * into s from app_private.worship_services$new$);
select app_private.patch_worship_roster_holds('app_private.worship_board(date,date)',
 $old$'name',case when a.member_id is null then null$old$,
 $new$'filled',a.member_id is not null or coalesce(a.legacy_held,false),
      'matchPending',coalesce(a.legacy_held,false),
      'name',case when a.legacy_held then case when v_placed or app_private.worship_can_manage(v_actor,d.id)
       then (select h.source_name from app_private.worship_roster_holds h where h.service_id=s.id and h.duty_id=d.id)
       else 'Assigned member' end when a.member_id is null then null$new$);
select app_private.patch_worship_roster_holds('app_private.worship_board(date,date)',
 $old$or a.member_id is not null))$old$, $new$or a.member_id is not null or a.legacy_held))$new$);
select app_private.patch_worship_roster_holds('app_private.worship_workspace()',
 $old$'filled',a.member_id is not null,'isMine'$old$,
 $new$'filled',a.member_id is not null or a.legacy_held,'matchPending',a.legacy_held,'isMine'$new$);
select app_private.patch_worship_roster_holds('app_private.worship_workspace()',
 $old$'name',case when a.member_id is null then 'Not filled'$old$,
 $new$'name',case when a.legacy_held then case when app_private.worship_placed(v_actor) or app_private.worship_can_manage(v_actor,a.duty_id)
      then (select h.source_name from app_private.worship_roster_holds h where h.service_id=a.service_id and h.duty_id=a.duty_id)
      else 'Assigned member' end when a.member_id is null then 'Not filled'$new$);
select app_private.patch_worship_roster_holds('app_private.worship_plan_data(text,date,date)',
 $old$'assignments',coalesce($old$,
 $new$'heldDutyIds',coalesce((select jsonb_agg(a.duty_id order by a.duty_id) from app_private.worship_assignments a where a.service_id=s.id and a.legacy_held),'[]'::jsonb),
    'assignments',coalesce($new$);
select app_private.patch_worship_roster_holds('app_private.worship_plan_data(text,date,date)',
 $old$a.service_id=s.id and a.member_id is not null
    join app_private.worship_duties$old$,
 $new$a.service_id=s.id and (a.member_id is not null or a.legacy_held)
    join app_private.worship_duties$new$);
select app_private.patch_worship_roster_holds('app_private.worship_can_cover(uuid,uuid,text)',
 $old$select app_private.worship_eligible(p_member,p_duty)$old$,
 $new$select not exists(select 1 from app_private.worship_assignments h where h.service_id=p_service and h.duty_id=p_duty and h.legacy_held)
  and app_private.worship_eligible(p_member,p_duty)$new$);
select app_private.patch_worship_roster_holds('app_private.worship_cover_cells(timestamptz,timestamptz)',
 $old$and (a.member_id is null or r.id is not null)$old$,
 $new$and not coalesce(a.legacy_held,false) and (a.member_id is null or r.id is not null)$new$);
select app_private.patch_worship_roster_holds('app_private.worship_cover_asks_read()',
 $old$and (a.member_id is null or r.id is not null)$old$,
 $new$and not coalesce(a.legacy_held,false) and (a.member_id is null or r.id is not null)$new$);
select app_private.patch_worship_roster_holds('app_private.worship_import_load(jsonb)',
 $old$and a.duty_id=v_duty and a.member_id is not null) then c_kept$old$,
 $new$and a.duty_id=v_duty and (a.member_id is not null or a.legacy_held)) then c_kept$new$);
select app_private.patch_worship_roster_holds('app_private.worship_catalog_command(jsonb)',
 $old$where d.department_key=p_command->>'department' and a.member_id is not null$old$,
 $new$where d.department_key=p_command->>'department' and (a.member_id is not null or a.legacy_held)$new$);
select app_private.patch_worship_roster_holds('app_private.worship_catalog_command(jsonb)',
 $old$where a.duty_id=v_id and a.member_id is not null$old$,
 $new$where a.duty_id=v_id and (a.member_id is not null or a.legacy_held)$new$);
drop function app_private.patch_worship_roster_holds(regprocedure,text,text);
commit;
