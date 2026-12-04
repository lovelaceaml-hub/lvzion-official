-- Our Group (formerly Group Goals only): Bible study students, care and prayer, attendance and the group
-- calendar. Requested by Anthony on 2026-12-02 ("a comprehensive app for our group in all areas").
-- Builds on 20261202180000_group_goals.sql and its helpers. Starts empty; nothing is seeded.
-- Students are visible by name to the whole group (Anthony's choice, 2026-12-02). A student may link to one of
-- the teacher's own Contacts records; contact details stay in Contacts and are never copied or shown here.
-- Rollback (only while no real rows exist): drop the group_hub_* functions and the gg_students, gg_care,
-- gg_services, gg_attendance, gg_events and gg_rsvps tables; restore the module name.
begin;

create table app_private.gg_students(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 teacher_id uuid not null references public.members on delete restrict,
 contact_id uuid,
 name text not null check(length(btrim(name)) between 2 and 120 and name !~ '[[:cntrl:]]'),
 stage text not null check(stage in ('met','studying','preparing','baptized','caring','paused')),
 lessons integer not null default 0 check(lessons between 0 and 999),
 next_step text check(next_step is null or (length(next_step) between 1 and 200 and next_step !~ '[[:cntrl:]]')),
 next_on date,
 note text check(note is null or length(note) between 1 and 500),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null references public.members on delete restrict,
 archived_at timestamptz
);
create index gg_students_group_idx on app_private.gg_students(group_id) where archived_at is null;
create unique index gg_students_contact_idx on app_private.gg_students(teacher_id,contact_id) where contact_id is not null and archived_at is null;

create table app_private.gg_care(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 kind text not null check(kind in ('prayer','visit','call','help')),
 about_member_id uuid references public.members on delete restrict,
 title text not null check(length(btrim(title)) between 2 and 120 and title !~ '[[:cntrl:]]'),
 details text check(details is null or length(details) between 1 and 500),
 visibility text not null check(visibility in ('group','leaders')),
 status text not null default 'open' check(status in ('open','done')),
 assignee_id uuid references public.members on delete restrict,
 created_by uuid not null references public.members on delete restrict,
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 done_at timestamptz,removed_at timestamptz
);
create index gg_care_group_idx on app_private.gg_care(group_id,status) where removed_at is null;

create table app_private.gg_services(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.church_groups on delete restrict,
 service_on date not null,
 title text not null check(length(btrim(title)) between 2 and 80 and title !~ '[[:cntrl:]]'),
 created_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),cancelled_at timestamptz
);
create index gg_services_group_idx on app_private.gg_services(group_id,service_on) where cancelled_at is null;
create table app_private.gg_attendance(
 service_id uuid not null references app_private.gg_services on delete restrict,
 member_id uuid not null references public.members on delete restrict,
 status text not null check(status in ('present','absent','excused')),
 marked_by uuid not null references public.members on delete restrict,
 marked_at timestamptz not null default clock_timestamp(),
 primary key(service_id,member_id)
);

create table app_private.gg_events(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 kind text not null check(kind in ('preaching','meeting','fellowship','study','other')),
 title text not null check(length(btrim(title)) between 2 and 80 and title !~ '[[:cntrl:]]'),
 starts_on date not null,start_time time,end_time time,
 place text check(place is null or (length(place) between 1 and 120 and place !~ '[[:cntrl:]]')),
 details text check(details is null or length(details) between 1 and 500),
 created_by uuid not null references public.members on delete restrict,
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 cancelled_at timestamptz,
 check(end_time is null or (start_time is not null and end_time>start_time))
);
create index gg_events_group_idx on app_private.gg_events(group_id,starts_on) where cancelled_at is null;
create table app_private.gg_rsvps(
 event_id uuid not null references app_private.gg_events on delete restrict,
 member_id uuid not null references public.members on delete restrict,
 answer text not null check(answer in ('going','maybe','no')),
 answered_at timestamptz not null default clock_timestamp(),
 primary key(event_id,member_id)
);

-- "Praying" on a prayer request uses the shared reactions table.
alter table app_private.gg_reactions drop constraint gg_reactions_target_type_check;
alter table app_private.gg_reactions add constraint gg_reactions_target_type_check check(target_type in ('post','log','care'));

do $$ declare t text;begin
 foreach t in array array['gg_students','gg_care','gg_services','gg_attendance','gg_events','gg_rsvps'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- ---- Helpers ----
create function app_private.gg_in_group(p_member uuid,p_group uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce((app_private.gg_placement(p_member)).group_id=p_group,false) $$;
create function app_private.gg_unit_of(p_member uuid) returns uuid language sql stable set search_path='' as $$
 select (app_private.gg_placement(p_member)).unit_id $$;
-- A leader over a member's record: the group leader, or the unit leader of that unit.
create function app_private.gg_leads(p_actor uuid,p_group uuid,p_unit uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(app_private.gg_group_leader(p_actor,p_group) or (p_unit is not null and app_private.gg_unit_leader(p_actor,p_unit)),false) $$;
create function app_private.gg_reads_care(p_actor uuid,c app_private.gg_care) returns boolean language sql stable set search_path='' as $$
 select coalesce(c.removed_at is null and ((app_private.gg_sees_group(p_actor,c.group_id)
  and (c.visibility='group' or c.created_by=p_actor or c.assignee_id=p_actor or app_private.gg_leads(p_actor,c.group_id,c.unit_id)))
  or (c.unit_id is not null and app_private.gg_unit_leader(p_actor,c.unit_id))),false) $$;
create function app_private.gg_reads_event(p_actor uuid,e app_private.gg_events) returns boolean language sql stable set search_path='' as $$
 select coalesce(e.cancelled_at is null and case when e.unit_id is null then app_private.gg_sees_group(p_actor,e.group_id)
  else app_private.gg_sees_unit(p_actor,e.group_id,e.unit_id) end,false) $$;
-- Contacts lives in its own schema and may be absent (development databases); read it dynamically.
create function app_private.gg_my_contacts(p_actor uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;begin
 if to_regclass('contacts_private.records') is null then return '[]'::jsonb;end if;
 execute 'select coalesce(jsonb_agg(jsonb_build_object(''id'',id,''name'',display_name) order by display_name,id),''[]''::jsonb)
  from (select id,display_name from contacts_private.records where owner_member_id=$1 and archived_at is null and lifecycle<>''closed''
  order by display_name,id limit 300) x' into r using p_actor;
 return r;
end $$;
create function app_private.gg_owns_contact(p_actor uuid,p_contact uuid) returns boolean language plpgsql stable set search_path='' as $$
declare r boolean;begin
 if to_regclass('contacts_private.records') is null then return false;end if;
 execute 'select exists(select 1 from contacts_private.records where id=$1 and owner_member_id=$2 and archived_at is null)' into r using p_contact,p_actor;
 return coalesce(r,false);
end $$;

-- ---- Read ----
create function app_private.group_hub_workspace(p_group uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();ap public.member_placements;cg uuid;gl boolean;wide boolean;lu uuid[];today date:=app_private.gg_today();result jsonb;
begin
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then raise exception 'GG_DENIED' using errcode='42501';end if;
 ap:=app_private.gg_placement(a);
 cg:=coalesce(p_group,ap.group_id,(select g.id from public.church_groups g where g.is_active and app_private.gg_leads_in_group(a,g.id) order by g.name,g.id limit 1));
 if cg is not null and not (app_private.gg_sees_group(a,cg) or app_private.gg_leads_in_group(a,cg)) then raise exception 'GG_DENIED' using errcode='42501';end if;
 gl:=cg is not null and app_private.gg_group_leader(a,cg);
 -- A unit leader from another group sees only their appointed unit's students.
 wide:=cg is not null and app_private.gg_sees_group(a,cg);lu:=coalesce(app_private.gg_led_units(a,cg),'{}');
 select jsonb_build_object(
  'groupId',cg,
  'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'stage',s.stage,'lessons',s.lessons,'nextStep',s.next_step,
    'nextOn',s.next_on,'note',s.note,'teacherId',s.teacher_id,'teacherName',m.display_name,'unitId',s.unit_id,'version',s.version,
    'contactLinked',s.contact_id is not null and s.teacher_id=a,'mine',s.teacher_id=a,'updatedAt',s.updated_at,
    'canEdit',s.teacher_id=a or app_private.gg_leads(a,s.group_id,s.unit_id)) order by s.name,s.id)
   from app_private.gg_students s join public.members m on m.id=s.teacher_id
   where cg is not null and s.group_id=cg and s.archived_at is null and (wide or s.unit_id=any(lu))),'[]'::jsonb),
  'myContacts',case when ap.group_id is not distinct from cg and cg is not null then app_private.gg_my_contacts(a) else '[]'::jsonb end,
  'care',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'kind',c.kind,'title',c.title,'details',c.details,'visibility',c.visibility,
    'status',c.status,'unitId',c.unit_id,'aboutMemberId',c.about_member_id,'aboutName',am.display_name,'assigneeId',c.assignee_id,'assigneeName',sm.display_name,
    'createdById',c.created_by,'createdByName',cm.display_name,'createdAt',c.created_at,'version',c.version,
    'canEdit',c.created_by=a or app_private.gg_leads(a,c.group_id,c.unit_id),
    'canComplete',c.created_by=a or c.assignee_id=a or app_private.gg_leads(a,c.group_id,c.unit_id),
    'canAssign',app_private.gg_leads(a,c.group_id,c.unit_id),
    'praying',app_private.gg_reactions_json('care',c.id,a)) order by c.status,c.created_at desc)
   from app_private.gg_care c join public.members cm on cm.id=c.created_by
   left join public.members am on am.id=c.about_member_id left join public.members sm on sm.id=c.assignee_id
   where cg is not null and c.group_id=cg and app_private.gg_reads_care(a,c) and (c.status='open' or c.done_at>clock_timestamp()-interval '30 days')),'[]'::jsonb),
  'canManageServices',gl,
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.service_on,'title',s.title,
    -- A unit leader from another group counts only their appointed units.
    'present',(select count(*) from app_private.gg_attendance x where x.service_id=s.id and x.status='present' and (wide or app_private.gg_unit_of(x.member_id)=any(lu))),
    'absent',(select count(*) from app_private.gg_attendance x where x.service_id=s.id and x.status='absent' and (wide or app_private.gg_unit_of(x.member_id)=any(lu))),
    'excused',(select count(*) from app_private.gg_attendance x where x.service_id=s.id and x.status='excused' and (wide or app_private.gg_unit_of(x.member_id)=any(lu))),
    'mine',(select x.status from app_private.gg_attendance x where x.service_id=s.id and x.member_id=a),
    -- Each person's mark is shown only to the leaders over them.
    'roster',coalesce((select jsonb_agg(jsonb_build_object('memberId',x.member_id,'status',x.status))
      from app_private.gg_attendance x where x.service_id=s.id and app_private.gg_leads(a,cg,app_private.gg_unit_of(x.member_id))),'[]'::jsonb))
    order by s.service_on desc,s.created_at desc)
   from (select * from app_private.gg_services where cg is not null and group_id=cg and cancelled_at is null and (wide or cardinality(lu)>0)
     and service_on between today-70 and today+60 order by service_on desc,created_at desc limit 300) s),'[]'::jsonb),
  -- Leaders: members over whom they lead who missed the last two recorded services.
  'missedRecently',coalesce((select jsonb_agg(jsonb_build_object('memberId',x.member_id,'name',m.display_name) order by m.display_name)
   from (select a2.member_id from app_private.gg_attendance a2
     join (select id from app_private.gg_services where cg is not null and group_id=cg and cancelled_at is null and service_on<=today order by service_on desc,created_at desc limit 2) last2 on last2.id=a2.service_id
     where a2.status='absent' group by a2.member_id having count(*)=2) x
   join public.members m on m.id=x.member_id
   where app_private.gg_in_group(x.member_id,cg) and app_private.gg_leads(a,cg,app_private.gg_unit_of(x.member_id))),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'unitId',e.unit_id,'kind',e.kind,'title',e.title,'date',e.starts_on,
    'startTime',left(e.start_time::text,5),'endTime',left(e.end_time::text,5),'place',e.place,'details',e.details,
    'createdByName',m.display_name,'version',e.version,'canEdit',e.created_by=a or app_private.gg_leads(a,e.group_id,e.unit_id),
    'going',(select count(*) from app_private.gg_rsvps r where r.event_id=e.id and r.answer='going'),
    'maybe',(select count(*) from app_private.gg_rsvps r where r.event_id=e.id and r.answer='maybe'),
    'goingNames',coalesce((select jsonb_agg(rm.display_name order by rm.display_name) from app_private.gg_rsvps r join public.members rm on rm.id=r.member_id
      where r.event_id=e.id and r.answer='going'),'[]'::jsonb),
    'mine',(select r.answer from app_private.gg_rsvps r where r.event_id=e.id and r.member_id=a)) order by e.starts_on,e.start_time nulls first,e.id)
   from app_private.gg_events e join public.members m on m.id=e.created_by
   where cg is not null and e.group_id=cg and e.starts_on between today-7 and today+366 and app_private.gg_reads_event(a,e)),'[]'::jsonb)
 ) into result;
 return result;
end $$;

-- ---- Commands ----
create function app_private.group_hub_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();ap public.member_placements;op text;req uuid;rc app_private.gg_receipts;p jsonb;today date:=app_private.gg_today();
 v_id uuid;v_group uuid;v_unit uuid;v_member uuid;v_day date;v_text text;v_text2 text;v_text3 text;v_start time;v_end time;v_status text;
 v_student app_private.gg_students;v_care app_private.gg_care;v_service app_private.gg_services;v_event app_private.gg_events;result jsonb;
begin
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then raise exception 'GG_DENIED' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>4096 then raise exception 'GG_INVALID' using errcode='22023';end if;
 op:=p_command->>'op';p:=p_command;req:=app_private.gg_uuid(p->'requestId');
 perform pg_advisory_xact_lock(742700);
 select * into rc from app_private.gg_receipts where actor_id=a and request_id=req;
 if found then
  if rc.command<>p_command then raise exception 'GG_INVALID' using errcode='22023';end if;
  return rc.result;
 end if;
 ap:=app_private.gg_placement(a);

 if op='student.save' then
  perform app_private.gg_keys(p,array['op','requestId','studentId','expectedVersion','contactId','name','stage','lessons','nextStep','nextOn','note']);
  if jsonb_typeof(p->'stage') is distinct from 'string' or (p->>'stage') not in ('met','studying','preparing','baptized','caring','paused') then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_text:=app_private.gg_text(p->'name',120,false);v_text2:=app_private.gg_text(p->'nextStep',200,false);v_text3:=app_private.gg_text(p->'note',500,true);
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  v_day:=case when p->'nextOn'='null'::jsonb then null else app_private.gg_day(p->'nextOn') end;
  if v_day not between today-366 and today+366 then raise exception 'GG_DATE' using errcode='23514';end if;
  v_member:=case when p->'contactId'='null'::jsonb then null else app_private.gg_uuid(p->'contactId') end;
  if p->'studentId'='null'::jsonb then
   if p->'expectedVersion'<>'null'::jsonb then raise exception 'GG_INVALID' using errcode='22023';end if;
   if ap.id is null then raise exception 'GG_NOT_PLACED' using errcode='23514';end if;
   if v_member is not null and not app_private.gg_owns_contact(a,v_member) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if (select count(*) from app_private.gg_students where teacher_id=a and archived_at is null)>=200 then raise exception 'GG_LIMIT' using errcode='23514';end if;
   insert into app_private.gg_students(group_id,unit_id,teacher_id,contact_id,name,stage,lessons,next_step,next_on,note,updated_by)
    values(ap.group_id,ap.unit_id,a,v_member,v_text,p->>'stage',app_private.gg_int(p->'lessons',0,999),v_text2,v_day,v_text3,a) returning * into v_student;
  else
   v_id:=app_private.gg_uuid(p->'studentId');
   select * into v_student from app_private.gg_students where id=v_id and archived_at is null for update;
   if not found or not (v_student.teacher_id=a or app_private.gg_leads(a,v_student.group_id,v_student.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_student.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   -- On an edit, no contact means "keep the current link" (leaders never see it). Only the teacher may link
   -- one of their own contacts.
   if v_member is not null and v_member is distinct from v_student.contact_id and (v_student.teacher_id<>a or not app_private.gg_owns_contact(a,v_member)) then
    raise exception 'GG_DENIED' using errcode='42501';end if;
   update app_private.gg_students set contact_id=coalesce(v_member,contact_id),name=v_text,stage=p->>'stage',lessons=app_private.gg_int(p->'lessons',0,999),next_step=v_text2,
    next_on=v_day,note=v_text3,version=version+1,updated_at=clock_timestamp(),updated_by=a where id=v_id returning * into v_student;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_student.id,'version',v_student.version);

 elsif op='student.archive' then
  perform app_private.gg_keys(p,array['op','requestId','studentId','expectedVersion']);
  v_id:=app_private.gg_uuid(p->'studentId');
  select * into v_student from app_private.gg_students where id=v_id and archived_at is null for update;
  if not found or not (v_student.teacher_id=a or app_private.gg_leads(a,v_student.group_id,v_student.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_student.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
  update app_private.gg_students set archived_at=clock_timestamp(),version=version+1,updated_by=a where id=v_id;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='care.save' then
  perform app_private.gg_keys(p,array['op','requestId','careId','expectedVersion','groupId','kind','aboutMemberId','title','details','visibility']);
  if jsonb_typeof(p->'kind') is distinct from 'string' or (p->>'kind') not in ('prayer','visit','call','help')
   or jsonb_typeof(p->'visibility') is distinct from 'string' or (p->>'visibility') not in ('group','leaders') then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_group:=app_private.gg_uuid(p->'groupId');
  v_member:=case when p->'aboutMemberId'='null'::jsonb then null else app_private.gg_uuid(p->'aboutMemberId') end;
  v_text:=app_private.gg_text(p->'title',120,false);v_text2:=app_private.gg_text(p->'details',500,true);
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if v_member is not null and not app_private.gg_in_group(v_member,v_group) then raise exception 'GG_DENIED' using errcode='42501';end if;
  -- The unit that sees a leaders-only item: the member it is about, else the person who raised it.
  v_unit:=case when v_member is not null then app_private.gg_unit_of(v_member) when app_private.gg_in_group(a,v_group) then ap.unit_id end;
  -- Members and the group leader act group-wide; a unit leader from another group only about their own unit's members.
  if not coalesce(app_private.gg_sees_group(a,v_group) or v_unit=any(app_private.gg_led_units(a,v_group)),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if p->'careId'='null'::jsonb then
   if p->'expectedVersion'<>'null'::jsonb then raise exception 'GG_INVALID' using errcode='22023';end if;
   if (select count(*) from app_private.gg_care where created_by=a and created_at>clock_timestamp()-interval '1 day')>=30 then raise exception 'GG_LIMIT' using errcode='23514';end if;
   insert into app_private.gg_care(group_id,unit_id,kind,about_member_id,title,details,visibility,created_by)
    values(v_group,v_unit,p->>'kind',v_member,v_text,v_text2,p->>'visibility',a) returning * into v_care;
  else
   v_id:=app_private.gg_uuid(p->'careId');
   select * into v_care from app_private.gg_care where id=v_id and removed_at is null for update;
   if not found or v_care.group_id<>v_group or not (v_care.created_by=a or app_private.gg_leads(a,v_care.group_id,v_care.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_care.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   -- Editing the wording never changes who can see it: the unit follows the member it is about, and stays put otherwise.
   if v_member is not distinct from v_care.about_member_id then v_unit:=v_care.unit_id;end if;
   update app_private.gg_care set kind=p->>'kind',about_member_id=v_member,unit_id=v_unit,title=v_text,details=v_text2,visibility=p->>'visibility',
    version=version+1,updated_at=clock_timestamp() where id=v_id returning * into v_care;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_care.id,'version',v_care.version);

 elsif op in ('care.status','care.assign','care.remove','care.pray') then
  perform app_private.gg_keys(p,case op when 'care.status' then array['op','requestId','careId','expectedVersion','status']
   when 'care.assign' then array['op','requestId','careId','expectedVersion','assigneeId'] when 'care.pray' then array['op','requestId','careId','on']
   else array['op','requestId','careId','expectedVersion'] end);
  v_id:=app_private.gg_uuid(p->'careId');
  select * into v_care from app_private.gg_care where id=v_id and removed_at is null for update;
  if not found or not app_private.gg_reads_care(a,v_care) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if op='care.pray' then
   if jsonb_typeof(p->'on') is distinct from 'boolean' then raise exception 'GG_INVALID' using errcode='22023';end if;
   if (p->>'on')::boolean then insert into app_private.gg_reactions(target_type,target_id,member_id,kind) values('care',v_id,a,'amen') on conflict do nothing;
   else delete from app_private.gg_reactions where target_type='care' and target_id=v_id and member_id=a and kind='amen';end if;
  else
   if v_care.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   if op='care.status' then
    if jsonb_typeof(p->'status') is distinct from 'string' or (p->>'status') not in ('open','done') then raise exception 'GG_INVALID' using errcode='22023';end if;
    if not coalesce(v_care.created_by=a or v_care.assignee_id=a or app_private.gg_leads(a,v_care.group_id,v_care.unit_id),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
    update app_private.gg_care set status=p->>'status',done_at=case when p->>'status'='done' then clock_timestamp() end,version=version+1,updated_at=clock_timestamp() where id=v_id;
   elsif op='care.assign' then
    if not app_private.gg_leads(a,v_care.group_id,v_care.unit_id) then raise exception 'GG_DENIED' using errcode='42501';end if;
    v_member:=case when p->'assigneeId'='null'::jsonb then null else app_private.gg_uuid(p->'assigneeId') end;
    if v_member is not null and not (app_private.gg_in_group(v_member,v_care.group_id) or app_private.gg_leads_in_group(v_member,v_care.group_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
    -- A unit leader from another group assigns only within that unit (or to themselves).
    if v_member is not null and v_member<>a and not app_private.gg_sees_group(a,v_care.group_id)
     and not coalesce(app_private.gg_unit_of(v_member)=v_care.unit_id and app_private.gg_in_group(v_member,v_care.group_id),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
    update app_private.gg_care set assignee_id=v_member,version=version+1,updated_at=clock_timestamp() where id=v_id;
   else
    if not (v_care.created_by=a or app_private.gg_leads(a,v_care.group_id,v_care.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
    update app_private.gg_care set removed_at=clock_timestamp(),version=version+1 where id=v_id;
   end if;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='service.create' then
  perform app_private.gg_keys(p,array['op','requestId','groupId','date','title']);
  v_group:=app_private.gg_uuid(p->'groupId');v_day:=app_private.gg_day(p->'date');v_text:=app_private.gg_text(p->'title',80,false);
  if not app_private.gg_group_leader(a,v_group) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if v_day not between today-60 and today+60 then raise exception 'GG_DATE' using errcode='23514';end if;
  insert into app_private.gg_services(group_id,service_on,title,created_by) values(v_group,v_day,v_text,a) returning * into v_service;
  result:=jsonb_build_object('ok',true,'id',v_service.id);

 elsif op='service.cancel' then
  perform app_private.gg_keys(p,array['op','requestId','serviceId']);
  v_id:=app_private.gg_uuid(p->'serviceId');
  select * into v_service from app_private.gg_services where id=v_id and cancelled_at is null for update;
  if not found or not app_private.gg_group_leader(a,v_service.group_id) then raise exception 'GG_DENIED' using errcode='42501';end if;
  update app_private.gg_services set cancelled_at=clock_timestamp() where id=v_id;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='attendance.mark' then
  perform app_private.gg_keys(p,array['op','requestId','serviceId','memberId','status']);
  v_id:=app_private.gg_uuid(p->'serviceId');v_member:=app_private.gg_uuid(p->'memberId');
  if p->'status'<>'null'::jsonb and (jsonb_typeof(p->'status') is distinct from 'string' or (p->>'status') not in ('present','absent','excused')) then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_status:=case when p->'status'='null'::jsonb then null else p->>'status' end;
  select * into v_service from app_private.gg_services where id=v_id and cancelled_at is null;
  if not found or not app_private.gg_in_group(v_member,v_service.group_id) then raise exception 'GG_DENIED' using errcode='42501';end if;
  -- Leaders mark the people they lead; a member may check themselves in as present on the day.
  if not coalesce(app_private.gg_leads(a,v_service.group_id,app_private.gg_unit_of(v_member))
   or (v_member=a and v_status='present' and v_service.service_on=today),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_status is null then delete from app_private.gg_attendance where service_id=v_id and member_id=v_member;
  else insert into app_private.gg_attendance(service_id,member_id,status,marked_by) values(v_id,v_member,v_status,a)
   on conflict(service_id,member_id) do update set status=excluded.status,marked_by=excluded.marked_by,marked_at=clock_timestamp();end if;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='event.save' then
  perform app_private.gg_keys(p,array['op','requestId','eventId','expectedVersion','groupId','unitId','kind','title','date','startTime','endTime','place','details']);
  if jsonb_typeof(p->'kind') is distinct from 'string' or (p->>'kind') not in ('preaching','meeting','fellowship','study','other') then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_group:=app_private.gg_uuid(p->'groupId');
  v_unit:=case when p->'unitId'='null'::jsonb then null else app_private.gg_uuid(p->'unitId') end;
  v_day:=app_private.gg_day(p->'date');
  v_start:=case when p->'startTime'='null'::jsonb then null when (p->>'startTime') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (p->>'startTime')::time else null end;
  v_end:=case when p->'endTime'='null'::jsonb then null when (p->>'endTime') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (p->>'endTime')::time else null end;
  if (p->'startTime'<>'null'::jsonb and v_start is null) or (p->'endTime'<>'null'::jsonb and v_end is null) or (v_end is not null and (v_start is null or v_end<=v_start)) then raise exception 'GG_TIME' using errcode='23514';end if;
  v_text:=app_private.gg_text(p->'title',80,false);v_text2:=app_private.gg_text(p->'place',120,false);v_text3:=app_private.gg_text(p->'details',500,true);
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if v_day not between today-30 and today+366 then raise exception 'GG_DATE' using errcode='23514';end if;
  -- Anyone placed in the group may add group events; unit events need that unit's member or leader.
  if not coalesce(case when v_unit is null then app_private.gg_sees_group(a,v_group) else app_private.gg_sees_unit(a,v_group,v_unit) end,false) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if p->'eventId'='null'::jsonb then
   if p->'expectedVersion'<>'null'::jsonb then raise exception 'GG_INVALID' using errcode='22023';end if;
   if (select count(*) from app_private.gg_events where created_by=a and created_at>clock_timestamp()-interval '1 day')>=30 then raise exception 'GG_LIMIT' using errcode='23514';end if;
   insert into app_private.gg_events(group_id,unit_id,kind,title,starts_on,start_time,end_time,place,details,created_by)
    values(v_group,v_unit,p->>'kind',v_text,v_day,v_start,v_end,v_text2,v_text3,a) returning * into v_event;
  else
   v_id:=app_private.gg_uuid(p->'eventId');
   select * into v_event from app_private.gg_events where id=v_id and cancelled_at is null for update;
   if not found or v_event.group_id<>v_group or v_event.unit_id is distinct from v_unit
    or not (v_event.created_by=a or app_private.gg_leads(a,v_event.group_id,v_event.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_event.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   update app_private.gg_events set kind=p->>'kind',title=v_text,starts_on=v_day,start_time=v_start,end_time=v_end,place=v_text2,details=v_text3,
    version=version+1,updated_at=clock_timestamp() where id=v_id returning * into v_event;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_event.id,'version',v_event.version);

 elsif op in ('event.cancel','rsvp') then
  perform app_private.gg_keys(p,case op when 'rsvp' then array['op','requestId','eventId','answer'] else array['op','requestId','eventId','expectedVersion'] end);
  v_id:=app_private.gg_uuid(p->'eventId');
  select * into v_event from app_private.gg_events where id=v_id for update;
  if not found or not app_private.gg_reads_event(a,v_event) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if op='rsvp' then
   if p->'answer'<>'null'::jsonb and (jsonb_typeof(p->'answer') is distinct from 'string' or (p->>'answer') not in ('going','maybe','no')) then raise exception 'GG_INVALID' using errcode='22023';end if;
   if p->'answer'='null'::jsonb then delete from app_private.gg_rsvps where event_id=v_id and member_id=a;
   else insert into app_private.gg_rsvps(event_id,member_id,answer) values(v_id,a,p->>'answer')
    on conflict(event_id,member_id) do update set answer=excluded.answer,answered_at=clock_timestamp();end if;
  else
   if not (v_event.created_by=a or app_private.gg_leads(a,v_event.group_id,v_event.unit_id)) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_event.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   update app_private.gg_events set cancelled_at=clock_timestamp(),version=version+1 where id=v_id;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_id);

 else
  raise exception 'GG_INVALID' using errcode='22023';
 end if;

 insert into app_private.gg_audit(actor_id,operation,target_id) values(a,op,(result->>'id')::uuid);
 insert into app_private.gg_receipts(actor_id,request_id,command,result) values(a,req,p_command,result);
 return result;
end $$;

create function public.group_hub_workspace(p_group uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.group_hub_workspace(p_group)$$;
create function public.group_hub_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.group_hub_command(p_command)$$;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and (p.proname like 'gg\_%' or p.proname like 'group\_hub\_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
revoke all on function public.group_hub_workspace(uuid),public.group_hub_command(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.group_hub_workspace(uuid),app_private.group_hub_command(jsonb) to authenticated;
grant execute on function public.group_hub_workspace(uuid),public.group_hub_command(jsonb) to authenticated;

update app_private.app_modules set display_name='Our Group',short_name='Our Group',
 description='Our group in one place: goals, progress, Bible study students, care, calendar and talk.',updated_at=clock_timestamp()
 where module_key='group-goals';
commit;
