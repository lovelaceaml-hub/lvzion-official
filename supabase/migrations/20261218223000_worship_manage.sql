-- Worship Duty rebuilt in lvz.app, Slice 2: Manage (one app plan, thread A1, December 18, 2026).
-- Fill runs in the leader's browser from one read (worship_plan_data) with the duty app's own rules
-- (lib/worship-duty/fill.ts); its proposals are saved through worship_batch, which checks every rule again.
-- This file adds: duty defaults (Opening Prayer to the overseer, wd-d10 a), a version per department roster,
-- the plan read and the leaders' roster command (who takes which duty, Manual only, defaults) and the
-- owner's pairs that are always OK together. Needs 20261218190000 and 20261218200000. No real people.
begin;

create table app_private.worship_duty_defaults (
 duty_id text primary key references app_private.worship_duties on delete restrict,
 member_id uuid not null references public.members on delete restrict,
 set_by uuid not null references public.members on delete restrict,
 set_at timestamptz not null default clock_timestamp()
);
create table app_private.worship_roster_versions (
 department_key text primary key references app_private.worship_departments on delete restrict,
 version integer not null default 0 check(version>=0)
);
insert into app_private.worship_roster_versions(department_key) select department_key from app_private.worship_departments on conflict do nothing;
create table app_private.worship_pair_versions (singleton boolean primary key default true check(singleton),version integer not null default 0 check(version>=0));
insert into app_private.worship_pair_versions default values;
alter table app_private.worship_duty_defaults enable row level security;
alter table app_private.worship_roster_versions enable row level security;
alter table app_private.worship_pair_versions enable row level security;
revoke all on app_private.worship_duty_defaults,app_private.worship_roster_versions,app_private.worship_pair_versions from public,anon,authenticated;

-- A department the actor schedules: the owner, or a manager of one of its duties.
create function app_private.worship_manages(p_actor uuid,p_department text) returns boolean language sql stable set search_path='' as $$
 select p_actor is not null and exists(select 1 from app_private.worship_duties d where d.department_key=p_department and app_private.worship_can_manage(p_actor,d.id))
$$;

-- Everything Fill, Checks and the roster need for one department over up to 62 days, plus 70 days before
-- for habits, turns and load. Names only for the department's own list; other duties appear as member ids,
-- so "one duty a day" and "the usher who prays" can be worked out without showing other departments' names.
create function app_private.worship_plan_data(p_department text,p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_dept app_private.worship_departments;v_start timestamptz;v_end timestamptz;v_hist timestamptz;
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into v_dept from app_private.worship_departments where department_key=p_department;
 if not found then raise exception 'Choose a department' using errcode='22023';end if;
 if not app_private.worship_manages(v_actor,p_department) then raise exception 'Department authority required' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>62 then raise exception 'Choose up to two months' using errcode='22023';end if;
 v_start:=(p_from::timestamp) at time zone 'America/Los_Angeles';v_end:=((p_to+1)::timestamp) at time zone 'America/Los_Angeles';v_hist:=v_start-interval '70 days';
 return jsonb_build_object(
  'now',clock_timestamp(),'department',p_department,'from',p_from,'to',p_to,
  'version',(select version from app_private.worship_roster_versions where department_key=p_department),
  'pairVersion',(select version from app_private.worship_pair_versions),
  'owner',app_private.is_owner(v_actor),
  'duties',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label,'kind',d.kind,'active',d.active) order by d.sort_order) from app_private.worship_duties d where d.department_key=p_department),'[]'::jsonb),
  'defaults',coalesce((select jsonb_object_agg(x.duty_id,x.member_id) from app_private.worship_duty_defaults x join app_private.worship_duties d on d.id=x.duty_id where d.department_key=p_department),'{}'::jsonb),
  'pairs',coalesce((select jsonb_agg(p.duty_a||'|'||p.duty_b order by p.duty_a,p.duty_b) from app_private.worship_approved_pairs p where p.ended_at is null and p.approved_at<=now()),'[]'::jsonb),
  'roster',coalesce((select jsonb_agg(jsonb_build_object('memberId',m.id,'name',m.display_name,
    'active',m.status='active' and app_private.module_allowed(m.id,app_private.worship_module_id()),
    'duties',coalesce((select jsonb_agg(q.duty_id order by d.sort_order) from app_private.worship_qualifications q join app_private.worship_duties d on d.id=q.duty_id where q.member_id=m.id and q.enabled and d.department_key=p_department),'[]'::jsonb),
    'manualOnly',coalesce((select manual_only from app_private.worship_roster_preferences r where r.member_id=m.id and r.department_key=p_department),false),
    'weeklyAway',coalesce((select jsonb_agg(w.period order by w.period) from app_private.worship_weekly_unavailable w where w.member_id=m.id),'[]'::jsonb),
    'unavailable',coalesce((select jsonb_agg(s.id) from app_private.worship_services s where s.status<>'cancelled' and s.begins_at>=v_start and s.begins_at<v_end+interval '56 days' and not app_private.worship_available(m.id,s.id)),'[]'::jsonb)
   ) order by m.display_name,m.id)
   from public.members m where exists(select 1 from public.department_memberships dm where dm.member_id=m.id and dm.department_id=v_dept.department_id and dm.ended_at is null and dm.started_at<=now())),'[]'::jsonb),
  -- The duties each kind of service has had filled in the past year (Fill's usual duties), beyond the 70 days of workload history.
  'usual',coalesce((select jsonb_object_agg(k.kind,k.duties) from (select lower(btrim(s.worship_type))||'|'||s.period kind,jsonb_agg(distinct a.duty_id) duties
    from app_private.worship_services s join app_private.worship_assignments a on a.service_id=s.id and a.member_id is not null
    join app_private.worship_duties d on d.id=a.duty_id and d.department_key=p_department
    where s.status<>'cancelled' and s.begins_at>=clock_timestamp()-interval '365 days' and s.begins_at<clock_timestamp()
    group by 1) k),'{}'::jsonb),
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'worship',s.worship_type,'period',s.period,'startsAt',s.begins_at,'status',s.status,'version',s.version,
    'date',(s.begins_at at time zone 'America/Los_Angeles')::date,'inRange',s.begins_at>=v_start,
    'applies',coalesce((select jsonb_agg(d.id order by d.sort_order) from app_private.worship_duties d where d.department_key=p_department and app_private.worship_has_duty(s.worship_type,s.period,d.id)),'[]'::jsonb),
    'assignments',coalesce((select jsonb_object_agg(a.duty_id,a.member_id) from app_private.worship_assignments a where a.service_id=s.id and a.member_id is not null),'{}'::jsonb)) order by s.begins_at,s.id)
   from app_private.worship_services s where s.status<>'cancelled' and s.begins_at>=v_hist and s.begins_at<v_end+interval '56 days'),'[]'::jsonb)
 );
end $$;

-- Leaders' roster changes (owner or a manager of the department), one versioned and audited change each:
--  qualify  {memberId,dutyId,enabled}     who takes which duty (department members only)
--  manual   {memberId,department,enabled} Manual only: Fill never proposes them
--  default  {dutyId,memberId|null}        the duty's default (must take the duty); null clears it
--  pair     {dutyA,dutyB,enabled,reason?} owner: two duties always OK together (pairVersion)
create function app_private.worship_manage_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_dept text;v_member uuid;v_duty text;v_before jsonb;v_version integer;v_keys text[];v_a text;v_b text;
begin
 perform pg_advisory_xact_lock(741085);
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>2048 then raise exception 'Invalid input' using errcode='22023';end if;
 v_op:=p_command->>'op';
 v_keys:=case v_op when 'qualify' then array['op','memberId','dutyId','enabled','expectedVersion'] when 'manual' then array['op','memberId','department','enabled','expectedVersion']
  when 'default' then array['op','dutyId','memberId','expectedVersion'] when 'pair' then array['op','dutyA','dutyB','enabled','reason','expectedVersion'] end;
 if v_keys is null then raise exception 'Unknown operation' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p_command) k where k<>all(v_keys)) or not(p_command?'expectedVersion') or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number'
  or coalesce(p_command->>'expectedVersion','')!~'^[0-9]{1,9}$' then raise exception 'Invalid fields' using errcode='22023';end if;
 if v_op in ('qualify','manual','pair') and jsonb_typeof(p_command->'enabled') is distinct from 'boolean' then raise exception 'Invalid fields' using errcode='22023';end if;

 if v_op='pair' then
  if not app_private.is_owner(v_actor) then raise exception 'Only the owner allows pairs' using errcode='42501';end if;
  v_a:=least(p_command->>'dutyA',p_command->>'dutyB');v_b:=greatest(p_command->>'dutyA',p_command->>'dutyB');
  if v_a is null or v_a=v_b or v_a='opening_prayer' or v_b='opening_prayer' or (select count(*) from app_private.worship_duties where id in (v_a,v_b))<>2 then raise exception 'Choose two different duties; Opening Prayer never pairs' using errcode='22023';end if;
  select version into v_version from app_private.worship_pair_versions where singleton for update;
  if v_version<>(p_command->>'expectedVersion')::integer then raise exception 'Someone changed the pairs. Reload and try again' using errcode='40001';end if;
  select to_jsonb(p) into v_before from app_private.worship_approved_pairs p where duty_a=v_a and duty_b=v_b;
  if (p_command->>'enabled')::boolean then
   if length(btrim(coalesce(p_command->>'reason','')))<5 then raise exception 'Say why in a few words' using errcode='22023';end if;
   insert into app_private.worship_approved_pairs(duty_a,duty_b,approved_by,reason) values(v_a,v_b,v_actor,btrim(p_command->>'reason'))
    on conflict(duty_a,duty_b) do update set approved_by=excluded.approved_by,reason=excluded.reason,approved_at=clock_timestamp(),ended_at=null;
  else update app_private.worship_approved_pairs set ended_at=clock_timestamp() where duty_a=v_a and duty_b=v_b and ended_at is null;end if;
  update app_private.worship_pair_versions set version=version+1 where singleton;
  insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'manage.pair',v_before,p_command-'expectedVersion');
  return jsonb_build_object('ok',true);
 end if;

 if v_op='manual' then v_dept:=p_command->>'department';
 else
  v_duty:=p_command->>'dutyId';
  select department_key into v_dept from app_private.worship_duties where id=v_duty;
  if v_dept is null then raise exception 'Choose a duty' using errcode='22023';end if;
 end if;
 if not exists(select 1 from app_private.worship_departments where department_key=v_dept) then raise exception 'Choose a department' using errcode='22023';end if;
 if not app_private.worship_manages(v_actor,v_dept) then raise exception 'Department authority required' using errcode='42501';end if;
 select version into v_version from app_private.worship_roster_versions where department_key=v_dept for update;
 if v_version is null then insert into app_private.worship_roster_versions(department_key) values(v_dept);v_version:=0;end if;
 if v_version<>(p_command->>'expectedVersion')::integer then raise exception 'Someone changed this list. Reload and try again' using errcode='40001';end if;
 if jsonb_typeof(p_command->'memberId')='string' then
  v_member:=(p_command->>'memberId')::uuid;
  if not exists(select 1 from public.department_memberships dm join app_private.worship_departments w on w.department_id=dm.department_id
   where dm.member_id=v_member and w.department_key=v_dept and dm.ended_at is null and dm.started_at<=now()) then raise exception 'Only members of this department' using errcode='23514';end if;
 elsif v_op<>'default' or jsonb_typeof(p_command->'memberId') is distinct from 'null' then raise exception 'Invalid fields' using errcode='22023';end if;

 if v_op='qualify' then
  select to_jsonb(q) into v_before from app_private.worship_qualifications q where member_id=v_member and duty_id=v_duty;
  if not (p_command->>'enabled')::boolean and exists(select 1 from app_private.worship_duty_defaults where duty_id=v_duty and member_id=v_member) then raise exception 'Clear the default for this duty first' using errcode='23514';end if;
  insert into app_private.worship_qualifications(member_id,duty_id,enabled) values(v_member,v_duty,(p_command->>'enabled')::boolean)
   on conflict(member_id,duty_id) do update set enabled=excluded.enabled;
 elsif v_op='manual' then
  select to_jsonb(r) into v_before from app_private.worship_roster_preferences r where member_id=v_member and department_key=v_dept;
  insert into app_private.worship_roster_preferences(member_id,department_key,manual_only) values(v_member,v_dept,(p_command->>'enabled')::boolean)
   on conflict(member_id,department_key) do update set manual_only=excluded.manual_only;
 else
  select to_jsonb(x) into v_before from app_private.worship_duty_defaults x where duty_id=v_duty;
  if v_member is null then delete from app_private.worship_duty_defaults where duty_id=v_duty;
  else
   if not app_private.worship_eligible(v_member,v_duty) then raise exception 'The default must take this duty' using errcode='23514';end if;
   insert into app_private.worship_duty_defaults(duty_id,member_id,set_by) values(v_duty,v_member,v_actor)
    on conflict(duty_id) do update set member_id=excluded.member_id,set_by=excluded.set_by,set_at=clock_timestamp();
  end if;
 end if;
 update app_private.worship_roster_versions set version=version+1 where department_key=v_dept;
 insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'manage.'||v_op,v_before,p_command-'expectedVersion');
 return jsonb_build_object('ok',true);
end $$;

create function public.worship_plan_data(p_department text,p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_plan_data(p_department,p_from,p_to)$$;
create function public.worship_manage_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_manage_command(p_command)$$;
revoke all on function app_private.worship_manages(uuid,text),app_private.worship_plan_data(text,date,date),app_private.worship_manage_command(jsonb),
 public.worship_plan_data(text,date,date),public.worship_manage_command(jsonb) from public,anon,authenticated;
grant execute on function app_private.worship_plan_data(text,date,date),app_private.worship_manage_command(jsonb),public.worship_plan_data(text,date,date),public.worship_manage_command(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
