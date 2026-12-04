-- Group Goals: a group's goals, self-logged preaching and Bible study progress, a group board and
-- unit chats. Requested by Anthony on 2026-12-02 (docs/group-goals/README.md).
-- Starts empty: no goals, entries, posts or sample data are seeded.
-- Rollback (only while no real entries exist): drop the public and app_private group_goals_* functions,
-- the app_private.gg_* tables and helper functions, then retire the module row (status='retired').
begin;

create table app_private.gg_logs(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members on delete restrict,
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 activity_date date not null,
 preaching_times integer not null default 0 check(preaching_times between 0 and 99),
 preaching_minutes integer not null default 0 check(preaching_minutes between 0 and 1440),
 people_preached integer not null default 0 check(people_preached between 0 and 999),
 studies integer not null default 0 check(studies between 0 and 99),
 fruits integer not null default 0 check(fruits between 0 and 99),
 note text check(note is null or (length(note) between 1 and 280 and note !~ '[[:cntrl:]]')),
 version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz,
 check(preaching_times+preaching_minutes+people_preached+studies+fruits>0)
);
create index gg_logs_group_idx on app_private.gg_logs(group_id,activity_date) where deleted_at is null;
create index gg_logs_unit_idx on app_private.gg_logs(unit_id,activity_date) where deleted_at is null;
create index gg_logs_member_idx on app_private.gg_logs(member_id,activity_date) where deleted_at is null;

create table app_private.gg_goals(
 id uuid primary key default gen_random_uuid(),
 scope text not null check(scope in ('group','unit','personal')),
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 member_id uuid references public.members on delete restrict,
 metric text not null check(metric in ('preaching_times','preaching_hours','people_preached','studies','fruits')),
 target integer not null check(target between 1 and 100000),
 period text not null check(period in ('week','month','custom')),
 starts_on date not null,ends_on date,
 title text check(title is null or (length(btrim(title)) between 1 and 80 and title !~ '[[:cntrl:]]')),
 version integer not null default 1 check(version>0),
 created_by uuid not null references public.members on delete restrict,
 updated_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 ended_at timestamptz,
 check((scope='group' and unit_id is null and member_id is null) or (scope='unit' and unit_id is not null and member_id is null)
  or (scope='personal' and member_id is not null and unit_id is null)),
 check(ends_on is null or ends_on>=starts_on),
 check(period<>'custom' or (ends_on is not null and ends_on-starts_on<=366))
);
create index gg_goals_group_idx on app_private.gg_goals(group_id) where ended_at is null;

create table app_private.gg_posts(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.church_groups on delete restrict,
 unit_id uuid references public.church_units on delete restrict,
 author_id uuid references public.members on delete restrict,
 kind text not null check(kind in ('message','milestone')),
 body text not null check(length(btrim(body)) between 1 and 1000),
 pinned boolean not null default false,
 goal_id uuid references app_private.gg_goals on delete restrict,
 period_start date,
 created_at timestamptz not null default clock_timestamp(),edited_at timestamptz,
 deleted_at timestamptz,deleted_by uuid references public.members on delete restrict,
 check((kind='message' and author_id is not null and goal_id is null) or (kind='milestone' and goal_id is not null and period_start is not null and not pinned))
);
create index gg_posts_channel_idx on app_private.gg_posts(group_id,unit_id,created_at desc) where deleted_at is null;
create unique index gg_posts_milestone_idx on app_private.gg_posts(goal_id,period_start) where kind='milestone';

create table app_private.gg_reactions(
 target_type text not null check(target_type in ('post','log')),
 target_id uuid not null,
 member_id uuid not null references public.members on delete restrict,
 kind text not null check(kind in ('heart','amen')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(target_type,target_id,member_id,kind)
);
create index gg_reactions_member_idx on app_private.gg_reactions(member_id);

create table app_private.gg_receipts(
 actor_id uuid not null references public.members on delete restrict,request_id uuid not null,
 command jsonb not null,result jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,request_id)
);
-- History keeps who did what and when; never the message or note text.
create table app_private.gg_audit(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.members on delete restrict,
 operation text not null,target_id uuid,created_at timestamptz not null default clock_timestamp()
);
create index gg_audit_actor_idx on app_private.gg_audit(actor_id,created_at);

do $$ declare t text;begin
 foreach t in array array['gg_logs','gg_goals','gg_posts','gg_reactions','gg_receipts','gg_audit'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- ---- Helpers (private; no grants) ----
create function app_private.gg_module_id() returns uuid language sql stable set search_path='' as $$
 select id from app_private.app_modules where module_key='group-goals' $$;
create function app_private.gg_today() returns date language sql stable set search_path='' as $$
 select (clock_timestamp() at time zone 'America/Los_Angeles')::date $$;
-- Every signed-in member, Unassigned (intake) included, may open the app (October 24, 2026 decisions);
-- placement and appointments decide what they can see and do.
create function app_private.gg_has_access(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(app_private.module_allowed(p_member,app_private.gg_module_id()),false) $$;
create function app_private.gg_placement(p_member uuid) returns public.member_placements language sql stable set search_path='' as $$
 select p.* from public.member_placements p
 join public.church_groups g on g.id=p.group_id and g.is_active
 join public.age_categories c on c.id=g.age_category_id and c.is_active
 left join public.church_units u on u.id=p.unit_id
 where p.member_id=p_member and p.ended_at is null and p.started_at<=now()
   and (p.unit_id is null or (u.group_id=p.group_id and u.is_active))
 limit 1 $$;
-- Leadership comes from the appointment's scope, not the leader's own placement.
create function app_private.gg_group_leader(p_member uuid,p_group uuid) returns boolean language sql stable set search_path='' as $$
 select p_group is not null and app_private.actor_has(p_member,'group_leader',p_group) $$;
create function app_private.gg_unit_leader(p_member uuid,p_unit uuid) returns boolean language sql stable set search_path='' as $$
 select p_unit is not null and app_private.actor_has(p_member,'unit_leader',p_unit) $$;
create function app_private.gg_leads_in_group(p_member uuid,p_group uuid) returns boolean language sql stable set search_path='' as $$
 select app_private.gg_group_leader(p_member,p_group) or exists(select 1 from public.church_units u
  where u.group_id=p_group and u.is_active and app_private.gg_unit_leader(p_member,u.id)) $$;
-- Visibility predicates never return NULL: a missing placement or unit means no access.
-- The whole group (board, everyone's numbers) is for members placed in it and its group leader. A unit
-- leader from elsewhere sees only their appointed unit (gg_led_units), never the rest of the group.
create function app_private.gg_sees_group(p_member uuid,p_group uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(p_group is not null and ((app_private.gg_placement(p_member)).group_id is not distinct from p_group
  or app_private.gg_group_leader(p_member,p_group)),false) $$;
create function app_private.gg_led_units(p_member uuid,p_group uuid) returns uuid[] language sql stable set search_path='' as $$
 select coalesce(array_agg(u.id),'{}') from public.church_units u where u.group_id=p_group and u.is_active and app_private.gg_unit_leader(p_member,u.id) $$;
-- A unit's chat: its own members, its unit leader and the group's leader.
create function app_private.gg_sees_unit(p_member uuid,p_group uuid,p_unit uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.church_units u where u.id=p_unit and u.group_id=p_group and u.is_active)
  and coalesce((app_private.gg_placement(p_member)).unit_id=p_unit or app_private.gg_unit_leader(p_member,p_unit)
   or app_private.gg_group_leader(p_member,p_group),false) $$;
create function app_private.gg_moderates(p_member uuid,p_group uuid,p_unit uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce(app_private.gg_group_leader(p_member,p_group) or (p_unit is not null and app_private.gg_unit_leader(p_member,p_unit)),false) $$;
create function app_private.gg_reads_post(p_member uuid,p app_private.gg_posts) returns boolean language sql stable set search_path='' as $$
 select coalesce(p.deleted_at is null and case when p.unit_id is null then app_private.gg_sees_group(p_member,p.group_id)
  else app_private.gg_sees_unit(p_member,p.group_id,p.unit_id) end,false) $$;

-- The period of a goal that contains p_day (weeks start Sunday; months are calendar months).
create function app_private.gg_period(g app_private.gg_goals,p_day date,out period_start date,out period_end date) language sql stable set search_path='' as $$
 select greatest(s,g.starts_on),least(e,coalesce(g.ends_on,e)) from (select
  case g.period when 'week' then p_day-extract(dow from p_day)::int when 'month' then date_trunc('month',p_day)::date else g.starts_on end s,
  case g.period when 'week' then p_day-extract(dow from p_day)::int+6 when 'month' then (date_trunc('month',p_day)+interval '1 month -1 day')::date else g.ends_on end e) x $$;
create function app_private.gg_progress(g app_private.gg_goals,p_from date,p_to date) returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(case g.metric when 'preaching_times' then l.preaching_times when 'preaching_hours' then l.preaching_minutes/60.0
  when 'people_preached' then l.people_preached when 'studies' then l.studies else l.fruits end),0)
 from app_private.gg_logs l where l.deleted_at is null and l.activity_date between p_from and p_to
  and case g.scope when 'group' then l.group_id=g.group_id when 'unit' then l.unit_id=g.unit_id else l.member_id=g.member_id and l.group_id=g.group_id end $$;
create function app_private.gg_sum(p_group uuid,p_member uuid,p_unit uuid,p_from date,p_to date) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('preachingTimes',coalesce(sum(preaching_times),0),'preachingMinutes',coalesce(sum(preaching_minutes),0),
  'peoplePreached',coalesce(sum(people_preached),0),'studies',coalesce(sum(studies),0),'fruits',coalesce(sum(fruits),0))
 from app_private.gg_logs where deleted_at is null and group_id=p_group and activity_date between p_from and p_to
  and (p_member is null or member_id=p_member) and (p_unit is null or unit_id=p_unit) $$;
create function app_private.gg_reactions_json(p_type text,p_id uuid,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('heart',count(*) filter(where kind='heart'),'amen',count(*) filter(where kind='amen'),
  'mine',coalesce(jsonb_agg(kind order by kind) filter(where member_id=p_actor),'[]'::jsonb))
 from app_private.gg_reactions where target_type=p_type and target_id=p_id $$;
create function app_private.gg_post_json(p app_private.gg_posts,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'unitId',p.unit_id,'kind',p.kind,'body',p.body,'pinned',p.pinned,
  'authorId',p.author_id,'authorName',(select display_name from public.members where id=p.author_id),
  'createdAt',p.created_at,'edited',p.edited_at is not null,
  'canEdit',p.author_id=p_actor and p.kind='message',
  'canRemove',p.author_id=p_actor or app_private.gg_moderates(p_actor,p.group_id,p.unit_id),
  'canPin',p.kind='message' and app_private.gg_moderates(p_actor,p.group_id,p.unit_id),
  'reactions',app_private.gg_reactions_json('post',p.id,p_actor)) $$;

-- ---- Read ----
create function app_private.group_goals_workspace(p_group uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();ap public.member_placements;led uuid[];cg uuid;own boolean;gl boolean;wide boolean;lu uuid[];
 today date:=app_private.gg_today();wk date;mo date;moe date;result jsonb;
begin
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then raise exception 'GG_DENIED' using errcode='42501';end if;
 ap:=app_private.gg_placement(a);
 select coalesce(array_agg(g.id order by c.sort_order,c.name,g.name,g.id),'{}') into led
  from public.church_groups g join public.age_categories c on c.id=g.age_category_id
  where g.is_active and c.is_active and app_private.gg_leads_in_group(a,g.id);
 if p_group is not null and p_group is distinct from ap.group_id and not(p_group=any(led)) then raise exception 'GG_DENIED' using errcode='42501';end if;
 cg:=coalesce(p_group,ap.group_id,led[1]);
 own:=coalesce(ap.id is not null and ap.group_id=cg,false);
 gl:=cg is not null and app_private.gg_group_leader(a,cg);
 wide:=own or gl;lu:=coalesce(app_private.gg_led_units(a,cg),'{}');
 wk:=today-extract(dow from today)::int;mo:=date_trunc('month',today)::date;moe:=(date_trunc('month',today)+interval '1 month -1 day')::date;
 select jsonb_build_object(
  'today',today,'weekStart',wk,'weekEnd',wk+6,'monthStart',mo,'monthEnd',moe,
  'me',jsonb_build_object('id',a,'name',(select display_name from public.members where id=a),
   'placed',ap.id is not null,'ownGroupId',ap.group_id,'inGroup',own,
   'groupId',cg,'groupName',(select name from public.church_groups where id=cg),
   'unitId',case when own then ap.unit_id end,'unitName',case when own then (select name from public.church_units where id=ap.unit_id) end,
   'groupLeader',gl,'canLog',own),
  'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'own',coalesce(g.id=ap.group_id,false),'leader',g.id=any(led))
    order by coalesce(g.id<>ap.group_id,true),g.name,g.id)
   from public.church_groups g where g.id=ap.group_id or g.id=any(led)),'[]'::jsonb),
  'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'mine',own and u.id=ap.unit_id,
    'leader',app_private.gg_unit_leader(a,u.id),'canChat',app_private.gg_sees_unit(a,cg,u.id),
    'canSetGoals',gl or app_private.gg_unit_leader(a,u.id),
    'week',app_private.gg_sum(cg,null,u.id,wk,wk+6),'month',app_private.gg_sum(cg,null,u.id,mo,moe)) order by u.name,u.id)
   from public.church_units u where u.group_id=cg and u.is_active and (wide or u.id=any(lu))),'[]'::jsonb),
  'group',case when cg is null or not wide then null else jsonb_build_object('week',app_private.gg_sum(cg,null,null,wk,wk+6),'month',app_private.gg_sum(cg,null,null,mo,moe)) end,
  -- Everyone currently placed in the group, in name order (never ranked).
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'unitId',p.unit_id,'self',m.id=a,
    -- A unit leader from another group counts only what was logged in their unit (not a member's earlier unit).
    'week',app_private.gg_sum(cg,m.id,case when wide then null else p.unit_id end,wk,wk+6),
    'month',app_private.gg_sum(cg,m.id,case when wide then null else p.unit_id end,mo,moe)) order by m.display_name,m.id)
   from public.members m join public.member_placements p on p.member_id=m.id and p.ended_at is null
   where cg is not null and m.status='active' and p.group_id=cg and p.id=(app_private.gg_placement(m.id)).id and (wide or p.unit_id=any(lu))),'[]'::jsonb),
  'goals',coalesce((select jsonb_agg(x.j order by x.o1,x.o2,x.o3) from (
   select case g.scope when 'group' then 0 when 'unit' then 1 else 2 end o1,coalesce(u.name,m.display_name,'') o2,g.created_at o3,
    jsonb_build_object('id',g.id,'scope',g.scope,'unitId',g.unit_id,'unitName',u.name,'memberId',g.member_id,'memberName',m.display_name,
     'metric',g.metric,'target',g.target,'period',g.period,'startsOn',g.starts_on,'endsOn',g.ends_on,'title',g.title,'version',g.version,
     'periodStart',pr.period_start,'periodEnd',pr.period_end,
     'progress',case when pr.period_start>pr.period_end then 0 else round(app_private.gg_progress(g,pr.period_start,pr.period_end),1) end,
     'status',case when g.starts_on>today then 'upcoming' when g.ends_on<today then 'finished' else 'active' end,
     'canEdit',case g.scope when 'group' then gl when 'unit' then gl or app_private.gg_unit_leader(a,g.unit_id) else g.member_id=a end) j
   from app_private.gg_goals g left join public.church_units u on u.id=g.unit_id left join public.members m on m.id=g.member_id
   cross join lateral app_private.gg_period(g,least(greatest(today,g.starts_on),coalesce(g.ends_on,today+36500))) pr
   where cg is not null and g.group_id=cg and g.ended_at is null and (g.ends_on is null or g.ends_on>=today-14)
    and (wide or (g.scope='unit' and g.unit_id=any(lu)))
    and (g.scope<>'personal' or exists(select 1 from public.member_placements p where p.member_id=g.member_id and p.group_id=cg and p.id=(app_private.gg_placement(g.member_id)).id))
  ) x),'[]'::jsonb),
  -- Recent progress across the group for encouragement (last 30 days).
  'activity',coalesce((select jsonb_agg(x.j order by x.d desc,x.c desc) from (
   select l.activity_date d,l.created_at c,jsonb_build_object('id',l.id,'memberId',l.member_id,'memberName',m.display_name,'unitId',l.unit_id,
    'date',l.activity_date,'preachingTimes',l.preaching_times,'preachingMinutes',l.preaching_minutes,'peoplePreached',l.people_preached,
    'studies',l.studies,'fruits',l.fruits,'note',l.note,'version',l.version,'mine',l.member_id=a,
    'reactions',app_private.gg_reactions_json('log',l.id,a)) j
   from app_private.gg_logs l join public.members m on m.id=l.member_id
   where cg is not null and l.group_id=cg and l.deleted_at is null and l.activity_date>=today-30 and (wide or l.unit_id=any(lu))
   order by l.activity_date desc,l.created_at desc limit 60) x),'[]'::jsonb),
  -- The member's own entries in this group for the editable window (60 days), apart from the capped feed.
  'myEntries',coalesce((select jsonb_agg(x.j order by x.d desc,x.c desc) from (
   select l.activity_date d,l.created_at c,jsonb_build_object('id',l.id,'memberId',l.member_id,'memberName',m.display_name,'unitId',l.unit_id,
    'date',l.activity_date,'preachingTimes',l.preaching_times,'preachingMinutes',l.preaching_minutes,'peoplePreached',l.people_preached,
    'studies',l.studies,'fruits',l.fruits,'note',l.note,'version',l.version,'mine',true,
    'reactions',app_private.gg_reactions_json('log',l.id,a)) j
   from app_private.gg_logs l join public.members m on m.id=l.member_id
   where cg is not null and l.group_id=cg and l.member_id=a and l.deleted_at is null and l.activity_date>=today-60
   order by l.activity_date desc,l.created_at desc limit 200) x),'[]'::jsonb),
  'posts',coalesce((select jsonb_agg(x.j order by x.pin desc,x.c desc) from (
   select p.pinned pin,p.created_at c,app_private.gg_post_json(p,a) j from app_private.gg_posts p
   where cg is not null and p.group_id=cg and p.deleted_at is null and app_private.gg_reads_post(a,p)
    and (p.pinned or p.id in (select q.id from app_private.gg_posts q where q.group_id=cg and q.deleted_at is null
     and q.unit_id is not distinct from p.unit_id order by q.created_at desc limit 80))) x),'[]'::jsonb)
 ) into result;
 return result;
end $$;

-- ---- Commands ----
create function app_private.gg_keys(p jsonb,required text[],optional text[] default '{}') returns void language plpgsql set search_path='' as $$
begin
 if not(p ?& required) or exists(select 1 from jsonb_object_keys(p) k where not(k=any(required||optional))) then
  raise exception 'GG_INVALID' using errcode='22023';end if;
end $$;
create function app_private.gg_int(p jsonb,lo integer,hi integer) returns integer language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(p) is distinct from 'number' or (p#>>'{}') !~ '^[0-9]{1,6}$' or (p#>>'{}')::int not between lo and hi then
  raise exception 'GG_INVALID' using errcode='22023';end if;
 return (p#>>'{}')::int;
end $$;
create function app_private.gg_uuid(p jsonb) returns uuid language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(p) is distinct from 'string' or (p#>>'{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
  raise exception 'GG_INVALID' using errcode='22023';end if;
 return (p#>>'{}')::uuid;
end $$;
create function app_private.gg_day(p jsonb) returns date language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(p) is distinct from 'string' or (p#>>'{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'GG_INVALID' using errcode='22023';end if;
 return (p#>>'{}')::date;
exception when datetime_field_overflow or invalid_datetime_format then raise exception 'GG_INVALID' using errcode='22023';
end $$;
create function app_private.gg_text(p jsonb,max_length integer,allow_lines boolean) returns text language plpgsql set search_path='' as $$
declare v text;begin
 if p is null or p='null'::jsonb then return null;end if;
 if jsonb_typeof(p) is distinct from 'string' then raise exception 'GG_INVALID' using errcode='22023';end if;
 v:=btrim(p#>>'{}');
 if length(v)>max_length or (case when allow_lines then v ~ '[\x01-\x09\x0b-\x1f\x7f]' else v ~ '[[:cntrl:]]' end) then raise exception 'GG_INVALID' using errcode='22023';end if;
 return nullif(v,'');
end $$;

-- After progress changes, post one "goal reached" note per goal and period on the group board.
create function app_private.gg_celebrate(p_group uuid,p_day date) returns void language plpgsql set search_path='' as $$
declare g app_private.gg_goals;pr record;begin
 for g in select * from app_private.gg_goals where group_id=p_group and ended_at is null and starts_on<=p_day and (ends_on is null or ends_on>=p_day) loop
  select * into pr from app_private.gg_period(g,p_day);
  if app_private.gg_progress(g,pr.period_start,pr.period_end)>=g.target then
   insert into app_private.gg_posts(group_id,unit_id,author_id,kind,body,goal_id,period_start)
    values(p_group,null,null,'milestone',
     case g.scope when 'group' then 'Our group reached its goal' when 'unit' then (select name from public.church_units where id=g.unit_id)||' reached its goal'
      else (select display_name from public.members where id=g.member_id)||' reached a personal goal' end
     ||': '||g.target||' '||case g.metric when 'preaching_times' then 'times preaching' when 'preaching_hours' then 'hours preaching'
      when 'people_preached' then 'people preached to' when 'studies' then 'Bible studies' else 'fruits' end||'!',g.id,pr.period_start)
    on conflict(goal_id,period_start) where kind='milestone' do nothing;
  end if;
 end loop;
end $$;

create function app_private.group_goals_command(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();ap public.member_placements;op text;req uuid;rc app_private.gg_receipts;
 p jsonb;today date:=app_private.gg_today();v_id uuid;v_group uuid;v_unit uuid;v_day date;v_end date;v_scope text;v_period text;
 v_log app_private.gg_logs;v_goal app_private.gg_goals;v_post app_private.gg_posts;v_text text;v_bool boolean;v_type text;v_kind text;
 v_counts integer[];result jsonb;
begin
 if auth.uid() is null or a is null or not app_private.gg_has_access(a) then raise exception 'GG_DENIED' using errcode='42501';end if;
 if jsonb_typeof(p_command) is distinct from 'object' or octet_length(p_command::text)>4096 then raise exception 'GG_INVALID' using errcode='22023';end if;
 op:=p_command->>'op';p:=p_command;
 req:=app_private.gg_uuid(p->'requestId');
 perform pg_advisory_xact_lock(742700);
 select * into rc from app_private.gg_receipts where actor_id=a and request_id=req;
 if found then
  if rc.command<>p_command then raise exception 'GG_INVALID' using errcode='22023';end if;
  return rc.result;
 end if;
 ap:=app_private.gg_placement(a);

 if op='log.save' then
  perform app_private.gg_keys(p,array['op','requestId','logId','expectedVersion','date','preachingTimes','preachingMinutes','peoplePreached','studies','fruits','note']);
  if ap.id is null then raise exception 'GG_NOT_PLACED' using errcode='23514';end if;
  v_day:=app_private.gg_day(p->'date');
  if v_day>today or v_day<today-60 then raise exception 'GG_DATE' using errcode='23514';end if;
  v_counts:=array[app_private.gg_int(p->'preachingTimes',0,99),app_private.gg_int(p->'preachingMinutes',0,1440),
   app_private.gg_int(p->'peoplePreached',0,999),app_private.gg_int(p->'studies',0,99),app_private.gg_int(p->'fruits',0,99)];
  if v_counts[1]+v_counts[2]+v_counts[3]+v_counts[4]+v_counts[5]=0 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  v_text:=app_private.gg_text(p->'note',280,false);
  if p->'logId'='null'::jsonb then
   if p->'expectedVersion'<>'null'::jsonb then raise exception 'GG_INVALID' using errcode='22023';end if;
   if (select count(*) from app_private.gg_logs where member_id=a and created_at>clock_timestamp()-interval '1 day')>=50 then raise exception 'GG_LIMIT' using errcode='23514';end if;
   insert into app_private.gg_logs(member_id,group_id,unit_id,activity_date,preaching_times,preaching_minutes,people_preached,studies,fruits,note)
    values(a,ap.group_id,ap.unit_id,v_day,v_counts[1],v_counts[2],v_counts[3],v_counts[4],v_counts[5],v_text) returning * into v_log;
  else
   v_id:=app_private.gg_uuid(p->'logId');
   select * into v_log from app_private.gg_logs where id=v_id and deleted_at is null for update;
   if not found or v_log.member_id<>a then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_log.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   update app_private.gg_logs set activity_date=v_day,preaching_times=v_counts[1],preaching_minutes=v_counts[2],people_preached=v_counts[3],
    studies=v_counts[4],fruits=v_counts[5],note=v_text,version=version+1,updated_at=clock_timestamp() where id=v_id returning * into v_log;
  end if;
  perform app_private.gg_celebrate(v_log.group_id,v_day);
  result:=jsonb_build_object('ok',true,'id',v_log.id,'version',v_log.version);

 elsif op='log.delete' then
  perform app_private.gg_keys(p,array['op','requestId','logId','expectedVersion']);
  v_id:=app_private.gg_uuid(p->'logId');
  select * into v_log from app_private.gg_logs where id=v_id and deleted_at is null for update;
  if not found or v_log.member_id<>a then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_log.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
  update app_private.gg_logs set deleted_at=clock_timestamp(),version=version+1 where id=v_id;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='goal.save' then
  perform app_private.gg_keys(p,array['op','requestId','goalId','expectedVersion','scope','groupId','unitId','metric','target','period','startsOn','endsOn','title']);
  v_scope:=p->>'scope';v_period:=p->>'period';
  if jsonb_typeof(p->'scope') is distinct from 'string' or v_scope not in ('group','unit','personal')
   or jsonb_typeof(p->'period') is distinct from 'string' or v_period not in ('week','month','custom')
   or jsonb_typeof(p->'metric') is distinct from 'string' or (p->>'metric') not in ('preaching_times','preaching_hours','people_preached','studies','fruits')
   then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_group:=app_private.gg_uuid(p->'groupId');
  v_unit:=case when p->'unitId'='null'::jsonb then null else app_private.gg_uuid(p->'unitId') end;
  v_day:=app_private.gg_day(p->'startsOn');
  v_end:=case when p->'endsOn'='null'::jsonb then null else app_private.gg_day(p->'endsOn') end;
  if (v_scope='unit')<>(v_unit is not null) then raise exception 'GG_INVALID' using errcode='22023';end if;
  if (v_period='custom' and (v_end is null or v_end-v_day>366)) or v_end<v_day or v_day<today-366 or v_day>today+366 then raise exception 'GG_GOAL_DATES' using errcode='23514';end if;
  if not coalesce((case v_scope when 'group' then app_private.gg_group_leader(a,v_group)
    when 'unit' then exists(select 1 from public.church_units u where u.id=v_unit and u.group_id=v_group and u.is_active)
     and (app_private.gg_group_leader(a,v_group) or app_private.gg_unit_leader(a,v_unit))
    else ap.group_id=v_group end),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
  v_text:=app_private.gg_text(p->'title',80,false);
  if p->'goalId'='null'::jsonb then
   if p->'expectedVersion'<>'null'::jsonb then raise exception 'GG_INVALID' using errcode='22023';end if;
   if (select count(*) from app_private.gg_goals where group_id=v_group and ended_at is null)>=200 then raise exception 'GG_LIMIT' using errcode='23514';end if;
   insert into app_private.gg_goals(scope,group_id,unit_id,member_id,metric,target,period,starts_on,ends_on,title,created_by,updated_by)
    values(v_scope,v_group,v_unit,case when v_scope='personal' then a end,p->>'metric',app_private.gg_int(p->'target',1,100000),v_period,v_day,v_end,v_text,a,a)
    returning * into v_goal;
  else
   v_id:=app_private.gg_uuid(p->'goalId');
   select * into v_goal from app_private.gg_goals where id=v_id and ended_at is null for update;
   if not found or v_goal.scope<>v_scope or v_goal.group_id<>v_group or v_goal.unit_id is distinct from v_unit
    or (v_scope='personal' and v_goal.member_id<>a) then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_goal.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
   update app_private.gg_goals set metric=p->>'metric',target=app_private.gg_int(p->'target',1,100000),period=v_period,starts_on=v_day,ends_on=v_end,
    title=v_text,version=version+1,updated_by=a,updated_at=clock_timestamp() where id=v_id returning * into v_goal;
  end if;
  perform app_private.gg_celebrate(v_group,today);
  result:=jsonb_build_object('ok',true,'id',v_goal.id,'version',v_goal.version);

 elsif op='goal.end' then
  perform app_private.gg_keys(p,array['op','requestId','goalId','expectedVersion']);
  v_id:=app_private.gg_uuid(p->'goalId');
  select * into v_goal from app_private.gg_goals where id=v_id and ended_at is null for update;
  if not found or not coalesce((case v_goal.scope when 'group' then app_private.gg_group_leader(a,v_goal.group_id)
    when 'unit' then app_private.gg_group_leader(a,v_goal.group_id) or app_private.gg_unit_leader(a,v_goal.unit_id)
    else v_goal.member_id=a end),false) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_goal.version<>app_private.gg_int(p->'expectedVersion',1,2147483646) then raise exception 'GG_STALE' using errcode='40001';end if;
  update app_private.gg_goals set ended_at=clock_timestamp(),version=version+1,updated_by=a,updated_at=clock_timestamp() where id=v_id;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='post.create' then
  perform app_private.gg_keys(p,array['op','requestId','groupId','unitId','body','pinned']);
  v_group:=app_private.gg_uuid(p->'groupId');
  v_unit:=case when p->'unitId'='null'::jsonb then null else app_private.gg_uuid(p->'unitId') end;
  if jsonb_typeof(p->'pinned') is distinct from 'boolean' then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_bool:=(p->>'pinned')::boolean;
  v_text:=app_private.gg_text(p->'body',1000,true);
  if v_text is null then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if not coalesce((case when v_unit is null then app_private.gg_sees_group(a,v_group) else app_private.gg_sees_unit(a,v_group,v_unit) end),false)
   or (v_bool and not app_private.gg_moderates(a,v_group,v_unit)) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if (select count(*) from app_private.gg_posts where author_id=a and created_at>clock_timestamp()-interval '1 day')>=100 then raise exception 'GG_LIMIT' using errcode='23514';end if;
  insert into app_private.gg_posts(group_id,unit_id,author_id,kind,body,pinned) values(v_group,v_unit,a,'message',v_text,v_bool) returning * into v_post;
  result:=jsonb_build_object('ok',true,'id',v_post.id);

 elsif op in ('post.edit','post.delete','post.pin') then
  perform app_private.gg_keys(p,case op when 'post.edit' then array['op','requestId','postId','body'] when 'post.pin' then array['op','requestId','postId','pinned']
   else array['op','requestId','postId'] end);
  v_id:=app_private.gg_uuid(p->'postId');
  select * into v_post from app_private.gg_posts where id=v_id and deleted_at is null for update;
  if not found or not app_private.gg_reads_post(a,v_post) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if op='post.edit' then
   if v_post.author_id is distinct from a or v_post.kind<>'message' then raise exception 'GG_DENIED' using errcode='42501';end if;
   v_text:=app_private.gg_text(p->'body',1000,true);
   if v_text is null then raise exception 'GG_EMPTY' using errcode='23514';end if;
   update app_private.gg_posts set body=v_text,edited_at=clock_timestamp() where id=v_id;
  elsif op='post.pin' then
   if jsonb_typeof(p->'pinned') is distinct from 'boolean' then raise exception 'GG_INVALID' using errcode='22023';end if;
   if v_post.kind<>'message' or not app_private.gg_moderates(a,v_post.group_id,v_post.unit_id) then raise exception 'GG_DENIED' using errcode='42501';end if;
   update app_private.gg_posts set pinned=(p->>'pinned')::boolean where id=v_id;
  else
   if v_post.author_id is distinct from a and not app_private.gg_moderates(a,v_post.group_id,v_post.unit_id) then raise exception 'GG_DENIED' using errcode='42501';end if;
   update app_private.gg_posts set deleted_at=clock_timestamp(),deleted_by=a,pinned=false where id=v_id;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_id);

 elsif op='react' then
  perform app_private.gg_keys(p,array['op','requestId','targetType','targetId','kind','on']);
  v_type:=p->>'targetType';v_kind:=p->>'kind';
  if jsonb_typeof(p->'targetType') is distinct from 'string' or v_type not in ('post','log') or jsonb_typeof(p->'kind') is distinct from 'string'
   or v_kind not in ('heart','amen') or jsonb_typeof(p->'on') is distinct from 'boolean' then raise exception 'GG_INVALID' using errcode='22023';end if;
  v_id:=app_private.gg_uuid(p->'targetId');
  if v_type='post' then
   select * into v_post from app_private.gg_posts where id=v_id;
   if not found or not app_private.gg_reads_post(a,v_post) then raise exception 'GG_DENIED' using errcode='42501';end if;
  else
   select * into v_log from app_private.gg_logs where id=v_id and deleted_at is null;
   if not found or not (app_private.gg_sees_group(a,v_log.group_id) or coalesce(v_log.unit_id=any(app_private.gg_led_units(a,v_log.group_id)),false)) then raise exception 'GG_DENIED' using errcode='42501';end if;
  end if;
  if (p->>'on')::boolean then
   insert into app_private.gg_reactions(target_type,target_id,member_id,kind) values(v_type,v_id,a,v_kind) on conflict do nothing;
  else
   delete from app_private.gg_reactions where target_type=v_type and target_id=v_id and member_id=a and kind=v_kind;
  end if;
  result:=jsonb_build_object('ok',true,'id',v_id);

 else
  raise exception 'GG_INVALID' using errcode='22023';
 end if;

 insert into app_private.gg_audit(actor_id,operation,target_id) values(a,op,(result->>'id')::uuid);
 insert into app_private.gg_receipts(actor_id,request_id,command,result) values(a,req,p_command,result);
 return result;
end $$;


create function public.group_goals_workspace(p_group uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.group_goals_workspace(p_group)$$;
create function public.group_goals_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.group_goals_command(p_command)$$;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and (p.proname like 'gg\_%' or p.proname like 'group\_goals\_%') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
revoke all on function public.group_goals_workspace(uuid),public.group_goals_command(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.group_goals_workspace(uuid),app_private.group_goals_command(jsonb) to authenticated;
grant execute on function public.group_goals_workspace(uuid),public.group_goals_command(jsonb) to authenticated;

-- Catalog registration: open to every signed-in member under the October 24, 2026 access decisions.
insert into app_private.app_modules(module_key,display_name,short_name,description,accent,route_path,status,approved_at,approved_by)
 values('group-goals','Group Goals','Goals','Set goals together, log preaching and Bible studies, and encourage your group.','#2f8a5b','/modules/group-goals','approved',clock_timestamp(),
 (select l.member_id from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id where l.enabled and l.technical_enabled limit 1));
commit;
