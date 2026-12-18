-- LV Zion Official Contacts: the Bible study half (one app plan, Contacts tab, steps ct-p04, ct-p05, ct-p10 to ct-p13).
-- Anthony's answers of 2026-12-18 ("1.no 2. yes several 3. yes to all 4. keep 5. set their own 6. yes"):
--  * an activity log (call, text, study, met in person, came to church) with outcomes, lessons, response and a note;
--  * lesson progress in three courses (Elohim Academy 50, Staff of Moses 20, Preaching Academy 50);
--  * planned studies are a next step of kind "study", so they show in My Week;
--  * a quiet-days reminder that each member sets (default 7);
--  * the owner may share one contact with several chosen members, who see everything on it and may log;
--    only the owner shares, removes, edits details, changes the stage, marks do not contact or archives;
--  * search and counts cover every contact a member can see; a saved phone can be changed, with history.
-- Starts empty: nothing is imported from the old tracker. Privacy note: docs/contacts/README.md "Sharing".
begin;
-- Contacts exists on the hosted database. Test runs that load every migration without the owner-only Contacts migration
-- skip this one the same way the earlier Contacts changes do (tests/contacts-ministry-database.test.ts covers it).
do $contacts$ begin
 if to_regnamespace('contacts_private') is not null then
  execute $ministry$

-- ---------------------------------------------------------------------------------------------
-- Tables

alter table contacts_private.records
 add column met_at text check(met_at is null or length(btrim(met_at)) between 1 and 120),
 add column met_with text check(met_with is null or length(btrim(met_with)) between 1 and 200),
 add column met_on date;

-- A changed phone keeps the earlier number here (owner and shared members see it in the history).
create table contacts_private.phone_changes (
 id uuid primary key,
 contact_id uuid not null references contacts_private.records(id) on delete restrict,
 old_phone text,
 changed_by uuid not null references public.members(id) on delete restrict,
 changed_at timestamptz not null default clock_timestamp()
);
create index contact_phone_changes on contacts_private.phone_changes(contact_id,changed_at);

-- The three courses. Lesson titles live in lib/contacts/courses.ts (public curriculum titles).
create table contacts_private.courses (
 key text primary key check(key ~ '^[a-z]{2,8}$'),
 name text not null,
 short text not null,
 lesson_count integer not null check(lesson_count between 1 and 200),
 position integer not null unique
);
insert into contacts_private.courses(key,name,short,lesson_count,position) values
 ('ea','Elohim Academy','EA',50,1),('sm','Staff of Moses','SM',20,2),('pa','Preaching Academy','PA',50,3);

create table contacts_private.activities (
 id uuid primary key,
 contact_id uuid not null references contacts_private.records(id) on delete restrict,
 author_member_id uuid not null references public.members(id) on delete restrict,
 kind text not null check(kind in ('call','text','study','visit','church')),
 outcome text check(outcome in ('answered','no_answer','they_called','replied','no_reply','they_texted')),
 mode text check(mode in ('in_person','virtual')),
 response smallint check(response between 1 and 5),
 note text check(note is null or length(btrim(note)) between 1 and 500),
 happened_at timestamptz not null,
 recorded_at timestamptz not null default clock_timestamp(),
 check ((kind='call' and coalesce(outcome,'') in ('answered','no_answer','they_called'))
     or (kind='text' and coalesce(outcome,'') in ('replied','no_reply','they_texted'))
     or (kind not in ('call','text') and outcome is null)),
 check (mode is null or kind='study')
);
create index contact_activities_recent on contacts_private.activities(contact_id,happened_at desc,id);
create index contact_activities_author on contacts_private.activities(author_member_id,happened_at desc);

create table contacts_private.activity_lessons (
 activity_id uuid not null references contacts_private.activities(id) on delete restrict,
 course_key text not null references contacts_private.courses(key) on delete restrict,
 lesson integer not null check(lesson between 1 and 200),
 primary key(activity_id,course_key,lesson)
);

-- A wrong entry is removed by recording a removal; nothing is rewritten or deleted.
create table contacts_private.activity_removals (
 activity_id uuid primary key references contacts_private.activities(id) on delete restrict,
 removed_by uuid not null references public.members(id) on delete restrict,
 removed_at timestamptz not null default clock_timestamp()
);

create table contacts_private.member_settings (
 member_id uuid primary key references public.members(id) on delete restrict,
 quiet_days smallint not null default 7 check(quiet_days between 1 and 60),
 updated_at timestamptz not null default clock_timestamp()
);

-- Planned studies: a next step with a kind, an optional mode, course and lessons.
alter table contacts_private.follow_ups
 add column kind text not null default 'follow_up' check(kind in ('follow_up','study')),
 add column mode text check(mode in ('in_person','virtual')),
 add column course_key text references contacts_private.courses(key) on delete restrict,
 add column lessons integer[] check(lessons is null or (cardinality(lessons) between 1 and 10)),
 add check ((course_key is null)=(lessons is null)),
 add check (kind='study' or (mode is null and course_key is null));
alter table contacts_private.follow_ups drop constraint follow_ups_cancel_reason_check;
alter table contacts_private.follow_ups add constraint follow_ups_cancel_reason_check
 check(cancel_reason in ('rescheduled','agreed_cancellation','do_not_contact','paused','closed','archived','share_removed'));

-- Notes are read by everyone the contact is shared with (privacy note, rule 6). The value is kept for history.
alter table contacts_private.interactions drop constraint interactions_visibility_check;
alter table contacts_private.interactions add constraint interactions_visibility_check check(visibility in ('author','collaborators'));

alter table contacts_private.shares add column revoked_by uuid references public.members(id) on delete restrict;

create trigger contacts_phone_append_only before update or delete on contacts_private.phone_changes
for each row execute function contacts_private.prevent_history_mutation();
create trigger contacts_activity_append_only before update or delete on contacts_private.activities
for each row execute function contacts_private.prevent_history_mutation();
create trigger contacts_lesson_append_only before update or delete on contacts_private.activity_lessons
for each row execute function contacts_private.prevent_history_mutation();
create trigger contacts_removal_append_only before update or delete on contacts_private.activity_removals
for each row execute function contacts_private.prevent_history_mutation();

do $$declare t text;begin
 for t in select unnest(array['phone_changes','courses','activities','activity_lessons','activity_removals','member_settings']) loop
  execute format('alter table contacts_private.%I enable row level security',t);
  execute format('alter table contacts_private.%I force row level security',t);
  execute format('revoke all on contacts_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end$$;

-- ---------------------------------------------------------------------------------------------
-- Helpers (private; not callable from the browser)

-- 'owner', 'shared' or null. Shared means an active share naming this member.
create function contacts_private.role_of(p_contact uuid,a uuid) returns text language sql stable
security definer set search_path='' as $$
 select case when r.owner_member_id=a then 'owner'
  when exists(select 1 from contacts_private.shares s where s.contact_id=r.id and s.member_id=a and s.revoked_at is null) then 'shared' end
 from contacts_private.records r where r.id=p_contact
$$;

create function contacts_private.quiet_setting(a uuid) returns integer language sql stable
security definer set search_path='' as $$
 select coalesce((select quiet_days::integer from contacts_private.member_settings where member_id=a),7)
$$;

-- Last real contact: the newest logged call, text, study, visit or church visit (removed entries do not count),
-- else the day they were met, else the day the record was made. Scheduling and stage changes do not count.
create function contacts_private.last_contact(p_contact uuid) returns timestamptz language sql stable
security definer set search_path='' as $$
 select coalesce(greatest(
  (select max(x.happened_at) from contacts_private.activities x
   where x.contact_id=r.id and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=x.id)),
  (r.met_on::timestamp at time zone 'America/Los_Angeles')),
  r.created_at)
 from contacts_private.records r where r.id=p_contact
$$;

create function contacts_private.quiet_days(p_contact uuid) returns integer language sql stable
security definer set search_path='' as $$
 select greatest(0,((now() at time zone 'America/Los_Angeles')::date
  -(contacts_private.last_contact(p_contact) at time zone 'America/Los_Angeles')::date))
$$;

-- Lessons studied per course, worked out from the log (never stored twice).
create function contacts_private.progress(p_contact uuid) returns jsonb language sql stable
security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(q.course_key,q.lessons),'{}'::jsonb) from (
  select l.course_key,jsonb_agg(distinct l.lesson order by l.lesson) lessons
  from contacts_private.activity_lessons l join contacts_private.activities x on x.id=l.activity_id
  where x.contact_id=p_contact and x.kind='study'
   and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=x.id)
  group by l.course_key) q
$$;

create function contacts_private.member_name(p_member uuid) returns text language sql stable
security definer set search_path='' as $$
 select coalesce((select display_name from public.members where id=p_member),'A member')
$$;

-- Lessons in a command: "3,4,5" (1 to 10 numbers within the course).
create function contacts_private.parse_lessons(p_course text,p_lessons text) returns integer[] language plpgsql stable
security definer set search_path='' as $$
declare n integer;v integer[];item text;begin
 select lesson_count into n from contacts_private.courses where key=p_course;
 if n is null or p_lessons is null or p_lessons !~ '^[0-9]{1,3}(,[0-9]{1,3}){0,9}$'
 then raise exception using errcode='22023',message='Invalid Contacts command';end if;
 foreach item in array string_to_array(p_lessons,',') loop
  if item::integer not between 1 and n then raise exception using errcode='22023',message='Invalid Contacts command';end if;
  if not item::integer=any(coalesce(v,'{}')) then v:=coalesce(v,'{}')||item::integer;end if;
 end loop;
 return (select array_agg(x order by x) from unnest(v) x);
end$$;

-- One summary row, the same for the list, Today and search. Phone only for the Call and Text buttons.
create function contacts_private.summary(p_contact uuid,a uuid) returns jsonb language sql stable
security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'version',r.version,'name',r.display_name,'owner',r.owner_member_id,
  'role',contacts_private.role_of(r.id,a),
  'owner_name',case when r.owner_member_id=a then null else contacts_private.member_name(r.owner_member_id) end,
  'lifecycle',r.lifecycle,'preferred',r.preferred_method,'do_not_contact',r.do_not_contact,'archived',r.archived_at is not null,
  'phone',r.phone,'quiet_days',contacts_private.quiet_days(r.id),'progress',contacts_private.progress(r.id),
  'shared_count',(select count(*) from contacts_private.shares s where s.contact_id=r.id and s.revoked_at is null),
  'next',(select jsonb_build_object('id',f.id,'due',f.due_at,'kind',f.kind,'mine',f.assigned_member_id=a)
   from contacts_private.follow_ups f where f.contact_id=r.id and f.state='scheduled'))
 from contacts_private.records r where r.id=p_contact
$$;

-- ---------------------------------------------------------------------------------------------
-- Reads

-- Every contact the member owns or that is shared with them, searched and counted on the server.
-- Ordered by name; p_after_name/p_after_id continue after the last row of the previous page.
create function contacts_private.list(p_query text default null,p_filter text default 'open',
 p_after_name text default null,p_after_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();q text;digits text;quiet_n integer;page jsonb;more boolean;counts jsonb;
begin
 if p_filter is null or p_filter not in ('open','new','active','paused','closed','archived','all','shared','quiet','dnc')
  or length(coalesce(p_query,''))>120 or length(coalesce(p_after_name,''))>120 or ((p_after_name is null)<>(p_after_id is null))
 then raise exception using errcode='22023',message='Invalid Contacts request';end if;
 q:=nullif(lower(btrim(coalesce(p_query,''))),'');
 digits:=case when q ~ '^[0-9 ()+.-]+$' and length(regexp_replace(q,'\D','','g'))>=3 then regexp_replace(q,'\D','','g') end;
 quiet_n:=contacts_private.quiet_setting(a);
 with visible as (
  select r.id,lower(r.display_name) name_key,case when r.owner_member_id=a then 'owner' else 'shared' end role,r.lifecycle,
   r.do_not_contact dnc,r.archived_at is not null archived,regexp_replace(coalesce(r.phone,''),'\D','','g') phone_digits,
   contacts_private.quiet_days(r.id) quiet
  from contacts_private.records r
  where r.owner_member_id=a or exists(select 1 from contacts_private.shares s where s.contact_id=r.id and s.member_id=a and s.revoked_at is null)),
 counted as (select jsonb_build_object(
  'all',count(*),'open',count(*) filter(where not v.archived and v.lifecycle<>'closed'),
  'new',count(*) filter(where not v.archived and v.lifecycle='new'),'active',count(*) filter(where not v.archived and v.lifecycle='active'),
  'paused',count(*) filter(where not v.archived and v.lifecycle='paused'),'closed',count(*) filter(where not v.archived and v.lifecycle='closed'),
  'archived',count(*) filter(where v.archived),'shared',count(*) filter(where v.role='shared' and not v.archived),
  'dnc',count(*) filter(where v.dnc and not v.archived),
  'quiet',count(*) filter(where not v.archived and not v.dnc and v.lifecycle in ('new','active') and v.quiet>=quiet_n)) c
  from visible v),
 matched as (
  select v.id,v.name_key,row_number() over(order by v.name_key,v.id) n from visible v
  where (q is null or position(q in v.name_key)>0 or (digits is not null and position(digits in v.phone_digits)>0))
   and case p_filter
    when 'all' then true when 'archived' then v.archived
    when 'open' then not v.archived and v.lifecycle<>'closed'
    when 'shared' then not v.archived and v.role='shared'
    when 'dnc' then not v.archived and v.dnc
    when 'quiet' then not v.archived and not v.dnc and v.lifecycle in ('new','active') and v.quiet>=quiet_n
    else not v.archived and v.lifecycle=p_filter end
   and (p_after_name is null or (v.name_key,v.id)>(lower(p_after_name),p_after_id)))
 select (select c from counted),
  coalesce((select jsonb_agg(contacts_private.summary(m.id,a) order by m.name_key,m.id) from matched m where m.n<=100),'[]'::jsonb),
  exists(select 1 from matched where n>100)
 into counts,page,more;
 return jsonb_build_object('member_id',a,'can_create',contacts_private.can_create(a),'quiet_setting',quiet_n,'counts',counts,
  'contacts',page,'more',more);
end$$;

create function contacts_private.record(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();r contacts_private.records;role text;
begin
 select * into r from contacts_private.records where id=p_id;
 role:=contacts_private.role_of(p_id,a);
 if r.id is null or role is null then raise exception using errcode='42501',message='Contacts unavailable';end if;
 return contacts_private.summary(r.id,a)||jsonb_build_object(
  'met_at',r.met_at,'met_with',r.met_with,'met_on',r.met_on,'created_at',r.created_at,
  'activity_total',(select count(*) from contacts_private.activities x where x.contact_id=r.id
    and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=x.id)),
  'activities',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'outcome',x.outcome,'mode',x.mode,
    'response',x.response,'note',x.note,'at',x.happened_at,'author',x.author_member_id,
    'author_name',contacts_private.member_name(x.author_member_id),
    'lessons',coalesce((select jsonb_agg(jsonb_build_object('course',l.course_key,'lesson',l.lesson) order by l.course_key,l.lesson)
      from contacts_private.activity_lessons l where l.activity_id=x.id),'[]'::jsonb)) order by x.happened_at desc,x.id)
   from (select * from contacts_private.activities y where y.contact_id=r.id
    and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=y.id)
    order by y.happened_at desc,y.id limit 300) x),'[]'::jsonb),
  'notes',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'author',n.author_member_id,
    'author_name',contacts_private.member_name(n.author_member_id),'at',n.recorded_at,'text',n.body) order by n.recorded_at desc,n.id)
   from (select * from contacts_private.interactions z where z.contact_id=r.id order by z.recorded_at desc,z.id limit 200) n),'[]'::jsonb),
  'follow_ups',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'assigned',f.assigned_member_id,
    'assigned_name',contacts_private.member_name(f.assigned_member_id),'due',f.due_at,'action',f.action,'state',f.state,
    'kind',f.kind,'mode',f.mode,'course',f.course_key,'lessons',to_jsonb(f.lessons),'completed_at',f.completed_at,'reason',f.cancel_reason)
    order by f.due_at desc,f.id)
   from (select * from contacts_private.follow_ups g where g.contact_id=r.id order by g.due_at desc,g.id limit 100) f),'[]'::jsonb),
  'phone_changes',coalesce((select jsonb_agg(jsonb_build_object('at',p.changed_at,'old',p.old_phone,
    'by_name',contacts_private.member_name(p.changed_by)) order by p.changed_at desc,p.id)
   from (select * from contacts_private.phone_changes q where q.contact_id=r.id order by q.changed_at desc,q.id limit 200) p),'[]'::jsonb),
  -- Who has this contact: the owner sees the list; a shared member sees only the owner's name (in the summary).
  'shares',case when role='owner' then coalesce((select jsonb_agg(jsonb_build_object('member',s.member_id,
    'name',contacts_private.member_name(s.member_id),'since',s.starts_at) order by s.starts_at,s.id)
   from contacts_private.shares s where s.contact_id=r.id and s.revoked_at is null),'[]'::jsonb) else '[]'::jsonb end);
end$$;

-- Today: next steps assigned to me, people quiet for my number of days, and my last 7 days.
create function contacts_private.today() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();quiet integer:=contacts_private.quiet_setting(a);since timestamptz:=now()-interval '7 days';
begin
 return jsonb_build_object('quiet_setting',quiet,
  'next',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'contact_id',r.id,'version',r.version,'name',r.display_name,'phone',r.phone,
    'due',f.due_at,'action',f.action,'kind',f.kind,'mode',f.mode,'course',f.course_key,'lessons',to_jsonb(f.lessons)) order by f.due_at,f.id)
   from (select * from contacts_private.follow_ups g where g.assigned_member_id=a and g.state='scheduled'
     and g.due_at<now()+interval '14 days' order by g.due_at,g.id limit 30) f
   join contacts_private.records r on r.id=f.contact_id
   where contacts_private.role_of(r.id,a) is not null and r.archived_at is null and not r.do_not_contact),'[]'::jsonb),
  'quiet',coalesce((select jsonb_agg(q.s order by q.d desc,q.k) from (
    select contacts_private.summary(r.id,a) s,contacts_private.quiet_days(r.id) d,lower(r.display_name)||r.id::text k
    from contacts_private.records r
    where (r.owner_member_id=a or exists(select 1 from contacts_private.shares s where s.contact_id=r.id and s.member_id=a and s.revoked_at is null))
     and r.archived_at is null and not r.do_not_contact and r.lifecycle in ('new','active')
     and contacts_private.quiet_days(r.id)>=quiet
    order by contacts_private.quiet_days(r.id) desc,lower(r.display_name),r.id limit 30) q),'[]'::jsonb),
  'week',(select jsonb_build_object(
    'studies',count(*) filter(where x.kind='study'),
    'reach_outs',count(*) filter(where x.kind in ('call','text') and x.outcome not in ('they_called','they_texted')),
    'visits',count(*) filter(where x.kind='visit'),'church',count(*) filter(where x.kind='church'))
   from contacts_private.activities x where x.author_member_id=a and x.happened_at>=since
    and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=x.id)
    and contacts_private.role_of(x.contact_id,a) is not null));
end$$;

-- Studies: studies and church visits in the last 30 days, and lesson progress per person.
create function contacts_private.studies() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();begin
 return jsonb_build_object(
  'recent',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'contact_id',x.contact_id,'name',r.display_name,'kind',x.kind,
    'mode',x.mode,'at',x.happened_at,'author_name',contacts_private.member_name(x.author_member_id),
    'lessons',coalesce((select jsonb_agg(jsonb_build_object('course',l.course_key,'lesson',l.lesson) order by l.course_key,l.lesson)
      from contacts_private.activity_lessons l where l.activity_id=x.id),'[]'::jsonb)) order by x.happened_at desc,x.id)
   from (select y.* from contacts_private.activities y join contacts_private.records z on z.id=y.contact_id
     where y.kind in ('study','church') and y.happened_at>=now()-interval '30 days'
      and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=y.id)
      and (z.owner_member_id=a or exists(select 1 from contacts_private.shares s where s.contact_id=z.id and s.member_id=a and s.revoked_at is null))
     order by y.happened_at desc,y.id limit 100) x
   join contacts_private.records r on r.id=x.contact_id),'[]'::jsonb),
  'progress',coalesce((select jsonb_agg(jsonb_build_object('contact_id',r.id,'name',r.display_name,'archived',r.archived_at is not null,
    'progress',contacts_private.progress(r.id)) order by lower(r.display_name),r.id)
   from (select z.* from contacts_private.records z
    where (z.owner_member_id=a or exists(select 1 from contacts_private.shares s where s.contact_id=z.id and s.member_id=a and s.revoked_at is null))
     and exists(select 1 from contacts_private.activities y join contacts_private.activity_lessons l on l.activity_id=y.id
      where y.contact_id=z.id and not exists(select 1 from contacts_private.activity_removals d where d.activity_id=y.id))
    order by lower(z.display_name),z.id limit 200) r),'[]'::jsonb));
end$$;

-- Members the owner may share with: active members who can use Contacts, found by name (two letters or more).
-- Returns only the id and display name.
create function contacts_private.people(p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();q text:=lower(btrim(coalesce(p_query,'')));mod uuid;begin
 if length(q) not between 2 and 60 then raise exception using errcode='22023',message='Invalid Contacts request';end if;
 select id into mod from app_private.app_modules where module_key='contacts';
 return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by lower(m.display_name),m.id)
  from (select x.id,x.display_name from public.members x
   where x.id<>a and x.status in ('active','intake') and position(q in lower(x.display_name))>0
    and app_private.has_member_account(x.id) and app_private.module_allowed(x.id,mod)
   order by lower(x.display_name),x.id limit 20) m),'[]'::jsonb);
end$$;

-- The member's own quiet-days number; p_quiet sets it (1 to 60). Personal setting, no audit row.
create function contacts_private.settings(p_quiet integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();begin
 if p_quiet is not null then
  if p_quiet not between 1 and 60 then raise exception using errcode='22023',message='Invalid Contacts request';end if;
  insert into contacts_private.member_settings(member_id,quiet_days) values(a,p_quiet)
  on conflict(member_id) do update set quiet_days=excluded.quiet_days,updated_at=clock_timestamp();
 end if;
 return jsonb_build_object('quiet_days',contacts_private.quiet_setting(a));
end$$;

-- My Week and Little's nameless agenda now include next steps assigned to me on contacts shared with me.
create or replace function contacts_private.agenda() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'title','Private Contacts activity',
 'href','/modules/contacts','delivery_enabled',false) order by f.due_at,f.id)
 from (select f.id,f.due_at from contacts_private.follow_ups f join contacts_private.records r on r.id=f.contact_id
 where f.assigned_member_id=a and f.state='scheduled' and contacts_private.role_of(r.id,a) is not null
 and r.archived_at is null and not r.do_not_contact and r.lifecycle in ('new','active')
 order by f.due_at,f.id limit 100) f),'[]'::jsonb);
end$$;

create or replace function contacts_private.week(p_through date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=contacts_private.actor();begin
 if p_through is null or p_through>current_date+400 then raise exception using errcode='22023',message='Invalid Contacts request';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'contact_id',f.contact_id,'version',f.version,'name',f.display_name,
  'phone',f.phone,'action',f.action,'due',f.due_at,'kind',f.kind) order by f.due_at,f.id)
 from (select f.id,f.contact_id,r.version,r.display_name,r.phone,f.action,f.due_at,f.kind
  from contacts_private.follow_ups f join contacts_private.records r on r.id=f.contact_id
  where f.assigned_member_id=a and f.state='scheduled' and contacts_private.role_of(r.id,a) is not null
  and r.archived_at is null and not r.do_not_contact and r.lifecycle in ('new','active')
  and f.due_at<(p_through+1)::timestamp at time zone 'America/Los_Angeles'
  order by f.due_at,f.id limit 50) f),'[]'::jsonb);
end$$;

-- ---------------------------------------------------------------------------------------------
-- Changes. One audited, versioned, retry-safe command for every change, as before.
create or replace function contacts_private.command(p_id uuid,p_version bigint,p_request uuid,p_op text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid;r contacts_private.records;prior contacts_private.command_receipts;role text;
 digest text;allowed text[];key text;tgt uuid;f contacts_private.follow_ups;due timestamptz;when_at timestamptz;
 oldv bigint;valid_method text;new_phone text;lessons integer[];course text;n integer;
 owner_only constant text[]:=array['edit','status','dnc','archive','restore','share','revoke'];
begin
 if p_id is null or p_request is null or p_version is null or p_version<0 or
  p_op is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>4096
 then raise exception using errcode='22023',message='Invalid Contacts command';end if;
 allowed:=case p_op
  when 'create' then array['name','phone','preferred','met_at','met_with','met_on']
  when 'edit' then array['name','preferred','phone','met_at','met_with','met_on']
  when 'interact' then array['text','visibility']
  when 'log' then array['kind','outcome','mode','response','text','at','course','lessons']
  when 'remove-log' then array['target']
  when 'schedule' then array['target','due','text','kind','mode','course','lessons']
  when 'complete' then array['target']
  when 'reschedule' then array['target','due']
  when 'cancel-followup' then array['target']
  when 'status' then array['lifecycle']
  when 'share' then array['target']
  when 'revoke' then array['target']
  when 'dnc' then array[]::text[]
  when 'archive' then array[]::text[]
  when 'restore' then array[]::text[]
  else null end;
 if allowed is null or exists(select 1 from jsonb_object_keys(p_data) k where not k=any(allowed))
 then raise exception using errcode='22023',message='Invalid Contacts command';end if;
 for key in select jsonb_object_keys(p_data) loop
  if jsonb_typeof(p_data->key)<>'string' then raise exception using errcode='22023',message='Invalid Contacts command';end if;
 end loop;
 -- Serialize configuration and verified authority changes with writes. Identity always comes from the session.
 perform 1 from app_private.app_modules where module_key='contacts' for share;
 a:=contacts_private.actor();
 perform 1 from public.members where id=a for share;
 perform 1 from app_private.account_links where member_id=a for share;
 perform 1 from auth.sessions where user_id=auth.uid() and id::text=auth.jwt()->>'session_id' for share;
 perform 1 from app_private.module_access_grants where member_id=a
 and module_id in(select id from app_private.app_modules where module_key='contacts')
 and ended_at is null for share;
 a:=contacts_private.actor();
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('contacts:req:'||a::text||p_request::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('contacts:rec:'||p_id::text,0));
 select * into r from contacts_private.records where id=p_id for update;
 if r.id is not null then
  perform 1 from contacts_private.shares where contact_id=p_id for update;
  role:=contacts_private.role_of(p_id,a);
  if role is null then raise exception using errcode='42501',message='Contacts unavailable';end if;
 end if;
 digest:=encode(sha256(convert_to(jsonb_build_object('id',p_id,'version',p_version,'op',p_op,'data',p_data)::text,'UTF8')),'hex');
 select * into prior from contacts_private.command_receipts
 where actor_member_id=a and request_id=p_request;
 if found then
  if prior.payload_digest<>digest or prior.contact_id<>p_id
  then raise exception using errcode='40001',message='Contacts version conflict';end if;
  return jsonb_build_object('id',prior.contact_id,'version',prior.resulting_version);
 end if;
 if p_op='create' then
  if p_version<>0 or r.id is not null then raise exception using errcode='40001',message='Contacts version conflict';end if;
  if not contacts_private.can_create(a) then raise exception using errcode='42501',message='Contacts unavailable';end if;
  if length(btrim(coalesce(p_data->>'name',''))) not between 2 and 120 or
   (p_data?'phone' and length(btrim(p_data->>'phone')) not between 3 and 30)
  then raise exception using errcode='22023',message='Invalid Contacts command';end if;
  valid_method:=coalesce(p_data->>'preferred','unknown');
  if valid_method not in ('unknown','text','phone','email') then raise exception using errcode='22023',message='Invalid Contacts command';end if;
  insert into contacts_private.records(id,owner_member_id,display_name,phone,preferred_method,met_at,met_with,met_on)
  values(p_id,a,btrim(p_data->>'name'),case when p_data?'phone' then btrim(p_data->>'phone') end,valid_method,
   nullif(btrim(p_data->>'met_at'),''),nullif(btrim(p_data->>'met_with'),''),
   case when nullif(p_data->>'met_on','') is not null then (p_data->>'met_on')::date end);
  if (select met_on from contacts_private.records where id=p_id)>(now() at time zone 'America/Los_Angeles')::date
  then raise exception using errcode='22023',message='Invalid Contacts command';end if;
  oldv:=0;
 else
  if r.id is null then raise exception using errcode='42501',message='Contacts unavailable';end if;
  if p_op=any(owner_only) and role<>'owner' then raise exception using errcode='42501',message='Contacts unavailable';end if;
  oldv:=r.version;
  if p_version<>oldv then raise exception using errcode='40001',message='Contacts version conflict';end if;
  if (p_op='restore' and r.archived_at is null) or (p_op<>'restore' and r.archived_at is not null)
  then raise exception using errcode='42501',message='Contacts unavailable';end if;
  case p_op
   when 'edit' then
    if not(p_data?|array['name','preferred','phone','met_at','met_with','met_on']) or
      (p_data?'name' and length(btrim(p_data->>'name')) not between 2 and 120) or
      (p_data?'preferred' and p_data->>'preferred' not in ('unknown','text','phone','email')) or
      (p_data?'phone' and btrim(p_data->>'phone')<>'' and length(btrim(p_data->>'phone')) not between 3 and 30)
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    if p_data?'phone' then
     new_phone:=nullif(btrim(p_data->>'phone'),'');
     if new_phone is distinct from r.phone then
      insert into contacts_private.phone_changes(id,contact_id,old_phone,changed_by) values(p_request,p_id,r.phone,a);
     end if;
    end if;
    update contacts_private.records set
     display_name=case when p_data?'name' then btrim(p_data->>'name') else display_name end,
     preferred_method=case when p_data?'preferred' then p_data->>'preferred' else preferred_method end,
     phone=case when p_data?'phone' then new_phone else phone end,
     met_at=case when p_data?'met_at' then nullif(btrim(p_data->>'met_at'),'') else met_at end,
     met_with=case when p_data?'met_with' then nullif(btrim(p_data->>'met_with'),'') else met_with end,
     met_on=case when p_data?'met_on' then (nullif(p_data->>'met_on',''))::date else met_on end
    where id=p_id;
    if (select met_on from contacts_private.records where id=p_id)>(now() at time zone 'America/Los_Angeles')::date
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
   when 'interact' then
    if coalesce(p_data->>'visibility','') not in ('author','collaborators') or length(btrim(coalesce(p_data->>'text',''))) not between 1 and 500
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    insert into contacts_private.interactions(id,contact_id,author_member_id,body,visibility)
    values(p_request,p_id,a,btrim(p_data->>'text'),p_data->>'visibility');
   when 'log' then
    if r.do_not_contact then raise exception using errcode='42501',message='Contacts unavailable';end if;
    when_at:=coalesce((p_data->>'at')::timestamptz,clock_timestamp());
    if when_at>now()+interval '10 minutes' or when_at<now()-interval '2 years' or
     (p_data?'response' and coalesce(p_data->>'response','') !~ '^[1-5]$') or
     (p_data?'text' and length(btrim(p_data->>'text')) not between 1 and 500) or
     (p_data?'course')<>(p_data?'lessons') or ((p_data?'lessons') and p_data->>'kind'<>'study')
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    insert into contacts_private.activities(id,contact_id,author_member_id,kind,outcome,mode,response,note,happened_at)
    values(p_request,p_id,a,p_data->>'kind',p_data->>'outcome',
     case when p_data->>'kind'='study' then coalesce(p_data->>'mode','in_person') else p_data->>'mode' end,
     (p_data->>'response')::smallint,nullif(btrim(p_data->>'text'),''),when_at);
    if p_data?'lessons' then
     lessons:=contacts_private.parse_lessons(p_data->>'course',p_data->>'lessons');
     insert into contacts_private.activity_lessons(activity_id,course_key,lesson)
     select p_request,p_data->>'course',x from unnest(lessons) x;
    end if;
    -- First real contact moves a new contact to active.
    if r.lifecycle='new' then update contacts_private.records set lifecycle='active' where id=p_id;end if;
   when 'remove-log' then
    tgt:=(p_data->>'target')::uuid;
    if not exists(select 1 from contacts_private.activities where id=tgt and contact_id=p_id and (author_member_id=a or role='owner'))
    then raise exception using errcode='42501',message='Contacts unavailable';end if;
    insert into contacts_private.activity_removals(activity_id,removed_by) values(tgt,a);
   when 'schedule' then
    tgt:=(p_data->>'target')::uuid;
    if tgt is distinct from a or r.do_not_contact or r.lifecycle not in ('new','active')
    then raise exception using errcode='42501',message='Contacts unavailable';end if;
    due:=(p_data->>'due')::timestamptz;
    if due is null or due<=now() or due>now()+interval '366 days' or
      length(btrim(coalesce(p_data->>'text',''))) not between 1 and 160 or
      coalesce(p_data->>'kind','follow_up') not in ('follow_up','study') or
      ((p_data?'mode' or p_data?'course') and coalesce(p_data->>'kind','')<>'study') or
      (p_data?'course')<>(p_data?'lessons')
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    course:=p_data->>'course';
    if course is not null then lessons:=contacts_private.parse_lessons(course,p_data->>'lessons');end if;
    insert into contacts_private.follow_ups(id,contact_id,assigned_member_id,due_at,action,kind,mode,course_key,lessons)
    values(p_request,p_id,a,due,btrim(p_data->>'text'),coalesce(p_data->>'kind','follow_up'),
     case when p_data->>'kind'='study' then coalesce(p_data->>'mode','in_person') end,course,lessons);
   when 'complete','reschedule','cancel-followup' then
    tgt:=(p_data->>'target')::uuid;
    select * into f from contacts_private.follow_ups where id=tgt and contact_id=p_id for update;
    if f.id is null or (f.assigned_member_id<>a and role<>'owner') then raise exception using errcode='42501',message='Contacts unavailable';end if;
    if f.state<>'scheduled' then raise exception using errcode='40001',message='Contacts version conflict';end if;
    if p_op<>'cancel-followup' and (r.do_not_contact or r.lifecycle not in ('new','active'))
    then raise exception using errcode='42501',message='Contacts unavailable';end if;
    if p_op='complete' then
     update contacts_private.follow_ups set state='completed',completed_at=clock_timestamp(),completed_by=a where id=tgt;
    else
     if p_op='reschedule' then
      due:=(p_data->>'due')::timestamptz;
      if due is null or due<=now() or due>now()+interval '366 days'
      then raise exception using errcode='22023',message='Invalid Contacts command';end if;
     end if;
     update contacts_private.follow_ups set state='cancelled',
       cancel_reason=case when p_op='reschedule' then 'rescheduled' else 'agreed_cancellation' end where id=tgt;
     if p_op='reschedule' then
      insert into contacts_private.follow_ups(id,contact_id,assigned_member_id,due_at,action,kind,mode,course_key,lessons)
      values(p_request,p_id,f.assigned_member_id,due,f.action,f.kind,f.mode,f.course_key,f.lessons);
     end if;
    end if;
   when 'status' then
    key:=p_data->>'lifecycle';
    if not ((r.lifecycle='new' and key in ('active','paused','closed')) or
    (r.lifecycle='active' and key in ('paused','closed')) or
    (r.lifecycle='paused' and key in ('active','closed')) or
    (r.lifecycle='closed' and key='active' and not r.do_not_contact))
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    update contacts_private.records set lifecycle=key where id=p_id;
    if key in ('paused','closed') then
     update contacts_private.follow_ups set state='cancelled',cancel_reason=key where contact_id=p_id and state='scheduled';
    end if;
   when 'share' then
    tgt:=(p_data->>'target')::uuid;
    if tgt=a or not exists(select 1 from public.members m where m.id=tgt and m.status in ('active','intake'))
     or not app_private.has_member_account(tgt)
     or not app_private.module_allowed(tgt,(select id from app_private.app_modules where module_key='contacts'))
    then raise exception using errcode='42501',message='Contacts unavailable';end if;
    if exists(select 1 from contacts_private.shares where contact_id=p_id and member_id=tgt and revoked_at is null)
    then raise exception using errcode='40001',message='Contacts version conflict';end if;
    if (select count(*) from contacts_private.shares where contact_id=p_id and revoked_at is null)>=20
    then raise exception using errcode='22023',message='Invalid Contacts command';end if;
    insert into contacts_private.shares(id,contact_id,member_id,granted_by,allow_methods)
    values(p_request,p_id,tgt,a,true);
   when 'revoke' then
    tgt:=(p_data->>'target')::uuid;
    update contacts_private.shares set revoked_at=greatest(clock_timestamp(),starts_at),revoked_by=a
    where contact_id=p_id and member_id=tgt and revoked_at is null;
    if not found then raise exception using errcode='40001',message='Contacts version conflict';end if;
    update contacts_private.follow_ups set state='cancelled',cancel_reason='share_removed'
    where contact_id=p_id and assigned_member_id=tgt and state='scheduled';
   when 'dnc' then
    update contacts_private.records set do_not_contact=true,
      dnc_recorded_at=coalesce(dnc_recorded_at,clock_timestamp()),lifecycle='closed' where id=p_id;
    update contacts_private.follow_ups set state='cancelled',cancel_reason='do_not_contact'
    where contact_id=p_id and state='scheduled';
   when 'archive' then
    if r.lifecycle<>'closed' then raise exception using errcode='42501',message='Contacts unavailable';end if;
    update contacts_private.records set archived_at=clock_timestamp() where id=p_id;
   when 'restore' then
    update contacts_private.records set archived_at=null where id=p_id;
   else raise exception using errcode='42501',message='Contacts unavailable';
  end case;
  update contacts_private.records set version=version+1,updated_at=clock_timestamp() where id=p_id and version=oldv;
  if not found then raise exception using errcode='40001',message='Contacts version conflict';end if;
 end if;
 insert into contacts_private.audit_events(request_id,actor_member_id,contact_id,operation,before_version,after_version)
 values(p_request,a,p_id,p_op,oldv,oldv+1);
 insert into contacts_private.command_receipts(actor_member_id,request_id,contact_id,payload_digest,resulting_version)
 values(a,p_request,p_id,digest,oldv+1);
 return jsonb_build_object('id',p_id,'version',oldv+1);
exception
 when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or check_violation or not_null_violation
 then raise exception using errcode='22023',message='Invalid Contacts command';
 when unique_violation then raise exception using errcode='40001',message='Contacts version conflict';
 when foreign_key_violation then raise exception using errcode='42501',message='Contacts unavailable';
end$$;

-- The old owner-only detail and workspace reads (r3) stay for the screens already released, which never show shared
-- contacts. A shared member is refused by them exactly as before.

-- ---------------------------------------------------------------------------------------------
-- Browser entry points (validated invoker shims; no table grants)
create function public.contacts_list_r1(p_query text default null,p_filter text default 'open',p_after_name text default null,p_after_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$select contacts_private.list(p_query,p_filter,p_after_name,p_after_id)$$;
create function public.contacts_record_r1(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select contacts_private.record(p_id)$$;
create function public.contacts_today_r1() returns jsonb
language sql stable security invoker set search_path='' as $$select contacts_private.today()$$;
create function public.contacts_studies_r1() returns jsonb
language sql stable security invoker set search_path='' as $$select contacts_private.studies()$$;
create function public.contacts_people_r1(p_query text) returns jsonb
language sql stable security invoker set search_path='' as $$select contacts_private.people(p_query)$$;
create function public.contacts_settings_r1(p_quiet integer default null) returns jsonb
language sql security invoker set search_path='' as $$select contacts_private.settings(p_quiet)$$;

revoke execute on all functions in schema contacts_private from public,anon,authenticated,service_role;
grant execute on function contacts_private.workspace(uuid),contacts_private.detail(uuid),
 contacts_private.agenda(),contacts_private.duplicates(uuid),contacts_private.week(date),
 contacts_private.command(uuid,bigint,uuid,text,jsonb),
 contacts_private.list(text,text,text,uuid),contacts_private.record(uuid),contacts_private.today(),
 contacts_private.studies(),contacts_private.people(text),contacts_private.settings(integer) to authenticated;
revoke execute on function public.contacts_list_r1(text,text,text,uuid),public.contacts_record_r1(uuid),public.contacts_today_r1(),
 public.contacts_studies_r1(),public.contacts_people_r1(text),public.contacts_settings_r1(integer) from public,anon,authenticated,service_role;
grant execute on function public.contacts_list_r1(text,text,text,uuid),public.contacts_record_r1(uuid),public.contacts_today_r1(),
 public.contacts_studies_r1(),public.contacts_people_r1(text),public.contacts_settings_r1(integer) to authenticated;

$ministry$;
 end if;
end $contacts$;

notify pgrst,'reload schema';
commit;
