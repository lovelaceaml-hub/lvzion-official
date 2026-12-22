-- One app plan, build thread A1, foundation (2026-12-18).
-- 1. The shared church services list: one row per service the church holds (date, local start and end,
--    worship name, service label, place, status). Worship Duty services point at it; other modules may
--    point at it later. Times are stored in UTC and shown in America/Los_Angeles.
-- 2. Departments and duties as settings the owner can edit, loaded with the duty app's 9 departments and
--    31 duties: Children's Teachers (four places) joins as a plain department (Anthony, gt-d01 a, gt-d02 a,
--    gt-d03 b, gt-d04 b). Old stored names ("Sermon", "Prayer of Thanks") map to the shown duty.
-- No member, service or assignment is created. Nothing is imported.
begin;

-- 1. Shared church services list ------------------------------------------------------------------
create table app_private.church_services (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(length(btrim(kind)) between 2 and 80),
 label text not null check(label in ('Early Morning','Morning','Afternoon','Evening','Commemoration')),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 place text not null default 'Main Sanctuary' check(length(btrim(place)) between 2 and 80),
 status text not null default 'scheduled' check(status in ('scheduled','cancelled')),
 note text check(note is null or length(note) between 1 and 300),
 version integer not null default 1 check(version>=1),
 created_by uuid references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 check(ends_at>starts_at),check(ends_at-starts_at<=interval '24 hours')
);
create unique index church_services_one_slot on app_private.church_services(starts_at,place) where status<>'cancelled';
create index church_services_time on app_private.church_services(starts_at,id);
create table app_private.church_services_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references public.members on delete restrict,
 service_id uuid references app_private.church_services on delete restrict,
 operation text not null,before_data jsonb,after_data jsonb,
 created_at timestamptz not null default clock_timestamp()
);
create index church_services_audit_service on app_private.church_services_audit(service_id,created_at desc);

alter table app_private.worship_services add column church_service_id uuid unique references app_private.church_services on delete restrict;

-- A Worship Duty service always has its church service. The older setup path creates worship rows
-- directly, so this keeps the shared list in step with it; the church service command below moves both.
create function app_private.worship_service_link() returns trigger language plpgsql set search_path='' as $$
declare v_id uuid;
begin
 if new.church_service_id is null then
  select id into v_id from app_private.church_services c
   where c.starts_at=new.begins_at and c.place='Main Sanctuary' and c.status='scheduled'
    and not exists(select 1 from app_private.worship_services w where w.church_service_id=c.id);
  if v_id is null then
   insert into app_private.church_services(kind,label,starts_at,ends_at,status,created_by)
   values(new.worship_type,new.period,new.begins_at,new.ends_at,case when new.status='cancelled' then 'cancelled' else 'scheduled' end,app_private.current_member_id())
   returning id into v_id;
  end if;
  new.church_service_id:=v_id;
 elsif tg_op='UPDATE' then
  update app_private.church_services c set kind=new.worship_type,label=new.period,starts_at=new.begins_at,ends_at=new.ends_at,
   status=case when new.status='cancelled' then 'cancelled' else c.status end,version=c.version+1,updated_at=clock_timestamp()
  where c.id=new.church_service_id and (c.kind,c.label,c.starts_at,c.ends_at) is distinct from (new.worship_type,new.period,new.begins_at,new.ends_at)
   or (c.id=new.church_service_id and new.status='cancelled' and c.status<>'cancelled');
 end if;
 return new;
end $$;
create trigger worship_service_link before insert or update of begins_at,ends_at,worship_type,period,status,church_service_id
 on app_private.worship_services for each row execute function app_private.worship_service_link();
-- Existing rows (none in production on 2026-12-18) get their church service too.
update app_private.worship_services set church_service_id=null where church_service_id is null;

create function app_private.church_services_manager(p_actor uuid) returns boolean language sql stable set search_path='' as $$
 select p_actor is not null and (app_private.is_owner(p_actor) or app_private.module_manager(p_actor,app_private.worship_module_id()))
$$;

-- Any signed-in member may read the list: it holds times and places only, never people.
create function app_private.church_services_list(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if v_actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>400 then raise exception 'Invalid range' using errcode='22023';end if;
 return jsonb_build_object('canManage',app_private.church_services_manager(v_actor),'services',coalesce((select jsonb_agg(jsonb_build_object(
   'id',c.id,'date',(c.starts_at at time zone 'America/Los_Angeles')::date,'kind',c.kind,'label',c.label,'startsAt',c.starts_at,'endsAt',c.ends_at,
   'place',c.place,'status',c.status,'note',c.note,'version',c.version,
   'worshipServiceId',(select w.id from app_private.worship_services w where w.church_service_id=c.id)) order by c.starts_at,c.id)
  from app_private.church_services c
  where (c.starts_at at time zone 'America/Los_Angeles')::date between p_from and p_to),'[]'::jsonb));
end $$;

-- Local wall time in Las Vegas, rejecting skipped and repeated daylight-saving times.
create function app_private.church_local_instant(p_date date,p_time text) returns timestamptz language plpgsql stable set search_path='' as $$
declare v_local timestamp;v_at timestamptz;
begin
 if p_date is null or coalesce(p_time,'')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Invalid date or time' using errcode='22023';end if;
 v_local:=p_date+p_time::time;v_at:=v_local at time zone 'America/Los_Angeles';
 if (v_at at time zone 'America/Los_Angeles')<>v_local
  or ((v_at+interval '1 hour') at time zone 'America/Los_Angeles')=v_local or ((v_at-interval '1 hour') at time zone 'America/Los_Angeles')=v_local
  then raise exception 'That time does not exist or repeats in Las Vegas' using errcode='22023';end if;
 return v_at;
end $$;

create function app_private.church_services_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_row app_private.church_services;v_start timestamptz;v_end timestamptz;
 v_id uuid;v_before jsonb;v_after jsonb;v_keys text[];v_label text;v_kind text;v_place text;v_note text;
begin
 perform pg_advisory_xact_lock(741085);
 if not app_private.church_services_manager(v_actor) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid command' using errcode='22023';end if;
 v_op:=p_command->>'op';
 v_keys:=case v_op when 'add' then array['op','date','start','end','kind','label','place','note']
  when 'update' then array['op','serviceId','date','start','end','kind','label','place','note','expectedVersion']
  when 'cancel' then array['op','serviceId','expectedVersion'] end;
 if v_keys is null or exists(select 1 from jsonb_object_keys(p_command) k where not k=any(v_keys)) then raise exception 'Invalid command fields' using errcode='22023';end if;
 if v_op in ('add','update') then
  v_start:=app_private.church_local_instant((p_command->>'date')::date,p_command->>'start');
  v_end:=app_private.church_local_instant((p_command->>'date')::date,p_command->>'end');
  if v_end<=v_start then raise exception 'End must be after start' using errcode='22023';end if;
  v_kind:=btrim(coalesce(p_command->>'kind',''));v_label:=p_command->>'label';v_place:=btrim(coalesce(nullif(p_command->>'place',''),'Main Sanctuary'));v_note:=nullif(btrim(coalesce(p_command->>'note','')),'');
  if v_start<clock_timestamp()-interval '1 day' then raise exception 'Past services are history' using errcode='23514';end if;
 end if;
 if v_op='add' then
  insert into app_private.church_services(kind,label,starts_at,ends_at,place,note,created_by) values(v_kind,v_label,v_start,v_end,v_place,v_note,v_actor) returning * into v_row;
  v_after:=to_jsonb(v_row);
 else
  if coalesce(p_command->>'expectedVersion','')!~'^[0-9]{1,9}$' or jsonb_typeof(p_command->'expectedVersion') is distinct from 'number' then raise exception 'Expected version required' using errcode='22023';end if;
  select * into v_row from app_private.church_services where id=(p_command->>'serviceId')::uuid for update;
  if not found then raise exception 'Service unavailable' using errcode='23514';end if;
  if v_row.version<>(p_command->>'expectedVersion')::integer then raise exception 'Service changed' using errcode='40001';end if;
  if v_row.status='cancelled' or v_row.starts_at<=clock_timestamp() then raise exception 'Started or cancelled services are history' using errcode='23514';end if;
  v_before:=to_jsonb(v_row);
  if v_op='cancel' then
   update app_private.church_services set status='cancelled',version=version+1,updated_at=clock_timestamp() where id=v_row.id returning * into v_row;
   update app_private.worship_services set status='cancelled',version=version+1 where church_service_id=v_row.id and status<>'cancelled';
   update app_private.module_activities a set status='cancelled' from app_private.worship_services w
    where w.church_service_id=v_row.id and a.module_id=app_private.worship_module_id() and a.external_reference like w.id::text||':%';
  else
   -- A linked Worship Duty service moves only under the same rules as the Setup move.
   select w.id into v_id from app_private.worship_services w where w.church_service_id=v_row.id and w.status<>'cancelled'
    and (w.worship_type,w.period,w.begins_at,w.ends_at) is distinct from (v_kind,v_label,v_start,v_end);
   if v_id is not null then
    if exists(select 1 from app_private.worship_programs where service_id=v_id and status='sung') then raise exception 'Historical song plan cannot be moved' using errcode='23514';end if;
    if exists(select 1 from app_private.worship_assignments a where a.service_id=v_id and a.member_id is not null
      and not app_private.worship_has_duty(v_kind,v_label,a.duty_id)) then raise exception 'Service has an inapplicable duty' using errcode='23514';end if;
    if exists(select 1 from app_private.worship_program_items i where i.service_id=v_id
      and ((i.section='thanks' and not app_private.worship_has_thanks(v_kind,v_label)) or (i.section='choir' and not app_private.worship_has_choir(v_kind))))
     then raise exception 'Service has inapplicable song sections' using errcode='23514';end if;
   end if;
   update app_private.church_services set kind=v_kind,label=v_label,starts_at=v_start,ends_at=v_end,place=v_place,note=v_note,version=version+1,updated_at=clock_timestamp()
    where id=v_row.id returning * into v_row;
   update app_private.worship_services set worship_type=v_kind,period=v_label,begins_at=v_start,ends_at=v_end,version=version+1
    where church_service_id=v_row.id and (worship_type,period,begins_at,ends_at) is distinct from (v_kind,v_label,v_start,v_end);
   if v_id is not null and exists(select 1 from app_private.worship_assignments a where a.service_id=v_id and a.member_id is not null
     and (not app_private.worship_eligible(a.member_id,a.duty_id) or not app_private.worship_available(a.member_id,v_id)))
    then raise exception 'Existing assignments unavailable for the new service' using errcode='23514';end if;
   update app_private.module_activities a set begins_at=v_start,ends_at=v_end,context=v_kind||' · '||v_label from app_private.worship_services w
    where w.church_service_id=v_row.id and a.module_id=app_private.worship_module_id() and a.external_reference like w.id::text||':%' and a.status='scheduled';
  end if;
  v_after:=to_jsonb(v_row);
 end if;
 insert into app_private.church_services_audit(actor_id,service_id,operation,before_data,after_data) values(v_actor,v_row.id,v_op,v_before,v_after);
 return jsonb_build_object('id',v_row.id,'version',v_row.version,'status',v_row.status);
end $$;

-- 2. Departments and duties as settings ----------------------------------------------------------
alter table app_private.worship_departments
 add column label text,
 add column sort_order smallint,
 add column separate boolean not null default false,
 add column active boolean not null default true;
update app_private.worship_departments set label=department_key,sort_order=case department_key
 when 'Worship' then 1 when 'Usher Sisters' then 2 when 'Usher Brothers' then 3 when 'Lobby' then 4 when 'Translation' then 5
 when 'Media' then 6 when 'Parking Lot' then 7 when 'Offering' then 8 else 50 end;
insert into app_private.worship_departments(department_key,label,sort_order) values('Children''s Teachers','Children''s Teachers',9) on conflict do nothing;
alter table app_private.worship_departments alter column label set not null,alter column sort_order set not null,
 add constraint worship_departments_label check(length(btrim(label)) between 2 and 60);
create unique index worship_departments_order on app_private.worship_departments(sort_order);
-- The department behind Children's Teachers, like the other eight (activation added theirs).
do $$
begin
 if (select count(*) from public.departments where name='Children''s Teachers')>1 then raise exception 'Duplicate department; manual reconciliation needed';end if;
 if exists(select 1 from app_private.worship_departments where department_id is not null) then
  insert into public.departments(name) select 'Children''s Teachers' where not exists(select 1 from public.departments where name='Children''s Teachers');
  update app_private.worship_departments set department_id=(select id from public.departments where name='Children''s Teachers')
   where department_key='Children''s Teachers' and department_id is null;
 end if;
end $$;

alter table app_private.worship_duties drop constraint worship_duties_kind_check;
alter table app_private.worship_duties
 add constraint worship_duties_kind_check check(kind in ('ordinary','prayer','usher','opening','teacher')),
 add column applies text not null default 'always' check(applies in ('always','thanks','choir')),
 add column active boolean not null default true;
update app_private.worship_duties set applies='thanks' where id='thanks_prayer';
update app_private.worship_duties set applies='choir' where id='closing_prayer';
insert into app_private.worship_duties(id,label,department_key,kind,sort_order) values
 ('teacher_small_1','Small Sanctuary #1','Children''s Teachers','teacher',28),('teacher_small_2','Small Sanctuary #2','Children''s Teachers','teacher',29),
 ('teacher_main_1','Main Sanctuary #1','Children''s Teachers','teacher',30),('teacher_main_2','Main Sanctuary #2','Children''s Teachers','teacher',31);

-- Old and shown names. The import and the song tool match stored names through this table.
create table app_private.worship_duty_names (
 name text primary key check(length(btrim(name)) between 2 and 60 and name=btrim(name)),
 duty_id text not null references app_private.worship_duties on delete restrict
);
create unique index worship_duty_names_lower on app_private.worship_duty_names(lower(name));
insert into app_private.worship_duty_names(name,duty_id) select label,id from app_private.worship_duties;
insert into app_private.worship_duty_names(name,duty_id) values('Sermon','opening_prayer'),('Prayer of Thanks','thanks_prayer');

create table app_private.worship_catalog_versions (
 singleton boolean primary key default true check(singleton),version integer not null default 0 check(version>=0)
);
insert into app_private.worship_catalog_versions default values;

-- Applicability now comes from the catalog row; inactive duties take no new assignments.
create or replace function app_private.worship_has_duty(p_worship text,p_period text,p_duty text) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from app_private.worship_duties d join app_private.worship_departments w on w.department_key=d.department_key
  where d.id=p_duty and d.active and w.active and case d.applies when 'thanks' then app_private.worship_has_thanks(p_worship,p_period)
   when 'choir' then app_private.worship_has_choir(p_worship) else true end)
$$;
-- Pairs: a prayer with an usher duty (as before), and a Children's Teachers place with an usher duty, so a
-- teacher who also ushers is not blocked (plan gt-f12). Opening Prayer never pairs. Three duties never.
create or replace function app_private.worship_allowed_together(p_duties text[]) returns boolean language plpgsql stable set search_path='' as $$
 declare n integer:=cardinality(p_duties);a text;b text;ka text;kb text;
 begin
  if p_duties is null or array_position(p_duties,null) is not null or n>2 or (select count(distinct x) from unnest(p_duties) x)<>n then return false;end if;
  if exists(select 1 from unnest(p_duties) x where not exists(select 1 from app_private.worship_duties where id=x)) then return false;end if;
  if n<2 then return true;end if;
  if 'opening_prayer'=any(p_duties) then return false;end if;
  a:=p_duties[1];b:=p_duties[2];select kind into ka from app_private.worship_duties where id=a;select kind into kb from app_private.worship_duties where id=b;
  if ka='opening' or kb='opening' then return false;end if;
  return (ka in ('prayer','teacher') and kb='usher') or (ka='usher' and kb in ('prayer','teacher'))
   or exists(select 1 from app_private.worship_approved_pairs p where p.duty_a=least(a,b) and p.duty_b=greatest(a,b) and p.ended_at is null and p.approved_at<=now());
 end
$$;

create function app_private.worship_catalog_json() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('version',(select version from app_private.worship_catalog_versions),
  'departments',coalesce((select jsonb_agg(jsonb_build_object('key',w.department_key,'label',w.label,'separate',w.separate,'active',w.active,
   'duties',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label,'kind',d.kind,'applies',d.applies,'active',d.active) order by d.sort_order)
    from app_private.worship_duties d where d.department_key=w.department_key),'[]'::jsonb)) order by w.sort_order)
   from app_private.worship_departments w),'[]'::jsonb),
  'names',coalesce((select jsonb_object_agg(n.name,n.duty_id) from app_private.worship_duty_names n where n.name<>(select label from app_private.worship_duties where id=n.duty_id)),'{}'::jsonb))
$$;
create function app_private.worship_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then raise exception 'Not authorized' using errcode='42501';end if;
 return app_private.worship_catalog_json()||jsonb_build_object('canEdit',app_private.is_owner(v_actor));
end $$;

-- The owner edits the catalog. Keys never change, so history and assignments keep pointing at the same rows.
create function app_private.worship_catalog_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_op text;v_keys text[];v_version integer;v_before jsonb;v_label text;v_key text;v_id text;v_dept uuid;v_n integer;v_item text;
begin
 perform pg_advisory_xact_lock(741085);
 if v_actor is null or not app_private.is_owner(v_actor) then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid command' using errcode='22023';end if;
 v_op:=p_command->>'op';
 v_keys:=case v_op when 'department_add' then array['op','label','expectedVersion']
  when 'department_update' then array['op','department','label','separate','active','expectedVersion']
  when 'department_order' then array['op','departments','expectedVersion']
  when 'duty_add' then array['op','department','label','kind','applies','expectedVersion']
  when 'duty_update' then array['op','dutyId','label','applies','active','expectedVersion']
  when 'duty_order' then array['op','department','duties','expectedVersion']
  when 'name_add' then array['op','name','dutyId','expectedVersion'] end;
 if v_keys is null or not(p_command?&v_keys) or exists(select 1 from jsonb_object_keys(p_command) k where not k=any(v_keys)) then raise exception 'Invalid command fields' using errcode='22023';end if;
 if jsonb_typeof(p_command->'expectedVersion') is distinct from 'number' or (p_command->>'expectedVersion')!~'^[0-9]{1,9}$' then raise exception 'Expected version required' using errcode='22023';end if;
 select version into v_version from app_private.worship_catalog_versions for update;
 if v_version<>(p_command->>'expectedVersion')::integer then raise exception 'Catalog changed' using errcode='40001';end if;
 v_before:=app_private.worship_catalog_json();
 v_label:=btrim(regexp_replace(coalesce(p_command->>'label',''),'\s+',' ','g'));
 if v_op in ('department_add','department_update','duty_add','duty_update') and length(v_label) not between 2 and 60 then raise exception 'Name must be 2 to 60 characters' using errcode='22023';end if;
 if v_op='department_add' then
  if exists(select 1 from app_private.worship_departments where lower(label)=lower(v_label) or lower(department_key)=lower(v_label)) then raise exception 'That department already exists' using errcode='23505';end if;
  insert into public.departments(name) select v_label where not exists(select 1 from public.departments where name=v_label);
  select id into v_dept from public.departments where name=v_label;
  if exists(select 1 from app_private.worship_departments where department_id=v_dept) then raise exception 'That department already exists' using errcode='23505';end if;
  insert into app_private.worship_departments(department_key,department_id,label,sort_order) values(v_label,v_dept,v_label,(select coalesce(max(sort_order),0)+1 from app_private.worship_departments));
 elsif v_op='department_update' then
  if jsonb_typeof(p_command->'separate') is distinct from 'boolean' or jsonb_typeof(p_command->'active') is distinct from 'boolean' then raise exception 'Invalid flags' using errcode='22023';end if;
  if exists(select 1 from app_private.worship_departments where lower(label)=lower(v_label) and department_key<>p_command->>'department') then raise exception 'That name is taken' using errcode='23505';end if;
  if not (p_command->>'active')::boolean and exists(select 1 from app_private.worship_assignments a join app_private.worship_duties d on d.id=a.duty_id join app_private.worship_services s on s.id=a.service_id
   where d.department_key=p_command->>'department' and a.member_id is not null and s.status<>'cancelled' and s.begins_at>clock_timestamp()) then raise exception 'Clear its upcoming duties first' using errcode='23514';end if;
  update app_private.worship_departments set label=v_label,separate=(p_command->>'separate')::boolean,active=(p_command->>'active')::boolean where department_key=p_command->>'department';
  if not found then raise exception 'Department unavailable' using errcode='23514';end if;
 elsif v_op='department_order' then
  if jsonb_typeof(p_command->'departments') is distinct from 'array' or (select count(*) from jsonb_array_elements_text(p_command->'departments'))<>(select count(*) from app_private.worship_departments)
   or (select count(*) from app_private.worship_departments where department_key in (select jsonb_array_elements_text(p_command->'departments')))<>(select count(*) from app_private.worship_departments) then raise exception 'List every department once' using errcode='22023';end if;
  update app_private.worship_departments set sort_order=sort_order+1000;
  v_n:=0;for v_item in select value from jsonb_array_elements_text(p_command->'departments') loop v_n:=v_n+1;update app_private.worship_departments set sort_order=v_n where department_key=v_item;end loop;
 elsif v_op='duty_add' then
  if not exists(select 1 from app_private.worship_departments where department_key=p_command->>'department') then raise exception 'Department unavailable' using errcode='23514';end if;
  if coalesce(p_command->>'kind','') not in ('ordinary','prayer','usher','teacher') or coalesce(p_command->>'applies','') not in ('always','thanks','choir') then raise exception 'Invalid duty kind' using errcode='22023';end if;
  if exists(select 1 from app_private.worship_duty_names where lower(name)=lower(v_label)) then raise exception 'That duty name is taken' using errcode='23505';end if;
  v_key:=left(regexp_replace(regexp_replace(lower(v_label),'[^a-z0-9]+','_','g'),'^_+|_+$','','g'),30);
  if v_key!~'^[a-z]' then v_key:='duty_'||v_key;end if;
  v_id:=v_key;v_n:=1;
  while length(v_id)<3 or exists(select 1 from app_private.worship_duties where id=v_id) loop v_n:=v_n+1;v_id:=left(v_key,30)||'_'||v_n;end loop;
  insert into app_private.worship_duties(id,label,department_key,kind,applies,sort_order) values(v_id,v_label,p_command->>'department',p_command->>'kind',p_command->>'applies',(select coalesce(max(sort_order),0)+1 from app_private.worship_duties));
  insert into app_private.worship_duty_names(name,duty_id) values(v_label,v_id);
 elsif v_op='duty_update' then
  v_id:=p_command->>'dutyId';
  if jsonb_typeof(p_command->'active') is distinct from 'boolean' or coalesce(p_command->>'applies','') not in ('always','thanks','choir') then raise exception 'Invalid duty fields' using errcode='22023';end if;
  if not exists(select 1 from app_private.worship_duties where id=v_id) then raise exception 'Duty unavailable' using errcode='23514';end if;
  if exists(select 1 from app_private.worship_duty_names where lower(name)=lower(v_label) and duty_id<>v_id) then raise exception 'That duty name is taken' using errcode='23505';end if;
  if v_id in ('thanks_prayer','closing_prayer','opening_prayer','presider') and (not (p_command->>'active')::boolean or p_command->>'applies' is distinct from (select applies from app_private.worship_duties where id=v_id)) then raise exception 'This duty is part of every service plan' using errcode='23514';end if;
  if not (p_command->>'active')::boolean and exists(select 1 from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id
   where a.duty_id=v_id and a.member_id is not null and s.status<>'cancelled' and s.begins_at>clock_timestamp()) then raise exception 'Clear its upcoming duties first' using errcode='23514';end if;
  update app_private.worship_duties set label=v_label,applies=p_command->>'applies',active=(p_command->>'active')::boolean where id=v_id;
  insert into app_private.worship_duty_names(name,duty_id) values(v_label,v_id) on conflict(name) do nothing;
 elsif v_op='duty_order' then
  if jsonb_typeof(p_command->'duties') is distinct from 'array'
   or (select array_agg(x order by x) from jsonb_array_elements_text(p_command->'duties') x) is distinct from (select array_agg(id order by id) from app_private.worship_duties where department_key=p_command->>'department')
   then raise exception 'List every duty of the department once' using errcode='22023';end if;
  -- Keep the department's slots, give them out in the new order.
  update app_private.worship_duties d set sort_order=-x.slot from (
   select o.id,s.slot from (select value id,ordinality n from jsonb_array_elements_text(p_command->'duties') with ordinality) o
   join (select sort_order slot,row_number() over(order by sort_order) n from app_private.worship_duties where department_key=p_command->>'department') s on s.n=o.n) x where d.id=x.id;
  update app_private.worship_duties set sort_order=-sort_order where sort_order<0;
 elsif v_op='name_add' then
  v_label:=btrim(coalesce(p_command->>'name',''));
  if length(v_label) not between 2 and 60 or not exists(select 1 from app_private.worship_duties where id=p_command->>'dutyId') then raise exception 'Invalid name' using errcode='22023';end if;
  insert into app_private.worship_duty_names(name,duty_id) values(v_label,p_command->>'dutyId');
 end if;
 update app_private.worship_catalog_versions set version=version+1;
 insert into app_private.worship_audit(actor_id,operation,before_data,after_data) values(v_actor,'catalog.'||v_op,v_before,p_command-'expectedVersion');
 return jsonb_build_object('version',v_version+1);
end $$;

-- Access: private tables and helpers closed; browser roles reach only the public wrappers.
do $$declare t text;f record;begin
 foreach t in array array['church_services','church_services_audit','worship_duty_names','worship_catalog_versions'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated',t);
 end loop;
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and (p.proname like 'church_%' or p.proname in ('worship_service_link','worship_catalog','worship_catalog_json','worship_catalog_command','worship_has_duty','worship_allowed_together')) loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end$$;
grant execute on function app_private.church_services_list(date,date),app_private.church_services_command(jsonb),app_private.worship_catalog(),app_private.worship_catalog_command(jsonb) to authenticated;
create function public.church_services_list(p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.church_services_list(p_from,p_to)$$;
create function public.church_services_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.church_services_command(p_command)$$;
create function public.worship_catalog() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_catalog()$$;
create function public.worship_catalog_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_catalog_command(p_command)$$;
revoke all on function public.church_services_list(date,date),public.church_services_command(jsonb),public.worship_catalog(),public.worship_catalog_command(jsonb) from public,anon;
grant execute on function public.church_services_list(date,date),public.church_services_command(jsonb),public.worship_catalog(),public.worship_catalog_command(jsonb) to authenticated;
-- The workspace also carries the duty catalog (id, name, department), so a duty the owner adds shows under its own
-- department with its own name, and leaders' alerts count it. Same body as 20261024160100 otherwise.
create or replace function app_private.worship_workspace_v2()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=app_private.current_member_id();v_data jsonb;
begin
 if v_actor is null or not app_private.module_allowed(v_actor,app_private.worship_module_id()) then
  raise exception 'Not authorized' using errcode='42501';
 end if;
 v_data:=app_private.worship_workspace();
 v_data:=jsonb_set(v_data,'{services}',coalesce((
  select jsonb_agg(jsonb_set(s.value,'{assignments}',coalesce((
   select jsonb_agg(a.value||jsonb_build_object('isMine',coalesce((a.value->>'isMine')::boolean,false)) order by a.ordinality)
   from jsonb_array_elements(s.value->'assignments') with ordinality a(value,ordinality)
  ),'[]'::jsonb)) order by s.ordinality)
  from jsonb_array_elements(v_data->'services') with ordinality s(value,ordinality)
 ),'[]'::jsonb));
 return v_data||jsonb_build_object('now',now(),'duties',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label,'department',d.department_key) order by d.sort_order)
  from app_private.worship_duties d),'[]'::jsonb));
end $$;

commit;
