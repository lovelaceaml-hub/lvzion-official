-- Our Group and Gospel Planning become one Group module (one app plan, build thread B1, Anthony's decision of
-- 2026-12-17 "Merge the group modules"). Notes: docs/group-goals/README.md.
-- Unanswered choices use the recommended option: og-d02 b (one follow-up list now), og-d05 a (name "Our Group"),
-- gp-d02 a (Member Updates only for the member's own leaders; they become Our Group follow-ups), and gp-f21
-- (Gospel Planning looks its module up by name).
--
-- What this does
-- 1. Day counts from Preaching (Preaching module choice pr-d09 a, agreed with the Preaching thread): a Preaching
--    result fills that day's Our Group numbers for each partner through app_private.gg_fill_from_preaching. Those
--    rows are marked source 'preaching', show "From Preaching", count in totals and goals, and only Preaching
--    changes them (members get GG_LOCKED).
-- 2. Our Group commands take the member system's shared write lock (741085) instead of their own (742700).
-- 3. Follow-ups: a leaders-only care need may be assigned only to a leader over it, and turning a care need
--    leaders-only drops an assignee who is not such a leader (the stricter rule of Member Updates).
-- 4. Gospel Planning's leader parts (Gospel Review, Gospel Plan, Request for Overseer and its roles) live inside
--    Our Group: gp_private.module_id() now returns the Our Group module, so its use and manage checks follow
--    Our Group. The separate Gospel Planning tile is retired (the page redirects to Our Group).
-- 5. What moved elsewhere is refused (GP_MOVED): availability, sessions and results (now the Preaching module),
--    meeting places, the Scheduler role, and Member Updates (now Our Group follow-ups). The gp_private tables
--    stay in place, unchanged; production had 0 rows in every one of them on 2026-12-18.
-- 6. Gospel Review's week counts read the Preaching module (sessions with a partner from the group), read only.
--
-- Depends on 20261218220000_preaching_module (app_private.preach_*). Independent of
-- 20261218010000_our_group_receipt_digest and 20261218150000_talk_engine: the text it patches is the same in
-- either order. Release together with the app build of the same pull request (the page reads the new shape).
-- Hosted: apply only on the coordinator's release decision; record it in docs/HOSTED-MIGRATION-LEDGER.json.
-- Rollback (nothing here removes data): set gospel-planning back to approved, restore gp_private.module_id(),
-- gp_private.authorize and gp_private.workspace(date,uuid) from 20261024150000/20261024170000, restore the two
-- Our Group command functions and the workspace from their migrations, drop gg_fill_from_preaching, gg_count,
-- index gg_logs_preach_idx and the two gg_logs columns (only after no 'preaching' rows exist).
begin;

-- ---- 1. Day counts from Preaching ----
alter table app_private.gg_logs
 add column source text not null default 'member' check(source in ('member','preaching')),
 add column preach_session_id uuid references app_private.preach_sessions on delete restrict;
alter table app_private.gg_logs add constraint gg_logs_preaching_session_check check((source='preaching')=(preach_session_id is not null));
create unique index gg_logs_preach_idx on app_private.gg_logs(preach_session_id,member_id) where preach_session_id is not null and deleted_at is null;

create function app_private.gg_count(p jsonb,hi integer) returns integer language plpgsql immutable set search_path='' as $$
begin
 if p is null or p='null'::jsonb then return 0;end if;
 if jsonb_typeof(p)<>'number' or (p#>>'{}') !~ '^[0-9]{1,6}$' or (p#>>'{}')::int>hi then raise exception 'GG_INVALID' using errcode='22023';end if;
 return (p#>>'{}')::int;
end $$;

-- Called only by the Preaching module's trusted command, inside its transaction, after a result is saved or
-- corrected. p_counts: {"<member id>": {"times":1,"minutes":90,"people":4,"studies":0,"fruits":0}, ...}; a missing
-- key is 0. Replaces the whole set for the session: a member left out (or all zero) loses their row, so an empty
-- object (outcome not held) removes every row. A new row takes the member's current group and unit; a corrected
-- row keeps the group and unit it was first logged in. An unplaced member is skipped. Returns the rows kept.
create function app_private.gg_fill_from_preaching(p_session uuid,p_day date,p_counts jsonb) returns integer
 language plpgsql set search_path='' as $$
declare e record;m uuid;c jsonb;v integer[];kept uuid[]:='{}';cur app_private.gg_logs;pl public.member_placements;
 touched uuid[]:='{}';g uuid;n integer:=0;
begin
 if p_session is null or p_day is null or not exists(select 1 from app_private.preach_sessions where id=p_session) then
  raise exception 'GG_INVALID' using errcode='22023';end if;
 p_counts:=coalesce(p_counts,'{}'::jsonb);
 if jsonb_typeof(p_counts)<>'object' then raise exception 'GG_INVALID' using errcode='22023';end if;
 for e in select key,value from jsonb_each(p_counts) order by key loop
  if e.key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'GG_INVALID' using errcode='22023';end if;
  m:=e.key::uuid;c:=e.value;
  if jsonb_typeof(c) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(c) k where k not in ('times','minutes','people','studies','fruits')) then
   raise exception 'GG_INVALID' using errcode='22023';end if;
  v:=array[app_private.gg_count(c->'times',99),app_private.gg_count(c->'minutes',1440),app_private.gg_count(c->'people',999),
   app_private.gg_count(c->'studies',99),app_private.gg_count(c->'fruits',99)];
  if v[1]+v[2]+v[3]+v[4]+v[5]=0 then continue;end if;
  select * into cur from app_private.gg_logs where preach_session_id=p_session and member_id=m and deleted_at is null for update;
  if found then
   if (cur.activity_date,cur.preaching_times,cur.preaching_minutes,cur.people_preached,cur.studies,cur.fruits)
    is distinct from (p_day,v[1],v[2],v[3],v[4],v[5]) then
    update app_private.gg_logs set activity_date=p_day,preaching_times=v[1],preaching_minutes=v[2],people_preached=v[3],studies=v[4],fruits=v[5],
     version=version+1,updated_at=clock_timestamp() where id=cur.id;
   end if;
   g:=cur.group_id;
  else
   pl:=app_private.gg_placement(m);
   if pl.id is null then continue;end if;
   insert into app_private.gg_logs(member_id,group_id,unit_id,activity_date,preaching_times,preaching_minutes,people_preached,studies,fruits,source,preach_session_id)
    values(m,pl.group_id,pl.unit_id,p_day,v[1],v[2],v[3],v[4],v[5],'preaching',p_session);
   g:=pl.group_id;
  end if;
  kept:=kept||m;n:=n+1;
  if not(g=any(touched)) then touched:=touched||g;end if;
 end loop;
 update app_private.gg_logs set deleted_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
  where preach_session_id=p_session and deleted_at is null and not(member_id=any(kept));
 foreach g in array touched loop perform app_private.gg_celebrate(g,p_day);end loop;
 return n;
end $$;

-- ---- Our Group: Preaching rows are read only; the shared write lock ----
do $patch$
declare
 fn regprocedure;definition text;found_count integer;
 old_owner constant text:='if not found or v_log.member_id<>a then raise exception ''GG_DENIED'' using errcode=''42501'';end if;';
 new_owner constant text:='if not found or v_log.member_id<>a then raise exception ''GG_DENIED'' using errcode=''42501'';end if;
  if v_log.source<>''member'' then raise exception ''GG_LOCKED'' using errcode=''42501'';end if;';
 old_lock constant text:='perform pg_advisory_xact_lock(742700);';
 new_lock constant text:='perform pg_advisory_xact_lock(741085);';
 old_entry constant text:='''note'',l.note,''version'',l.version,';
 new_entry constant text:='''note'',l.note,''version'',l.version,''fromPreaching'',l.source=''preaching'',';
 old_assign constant text:='update app_private.gg_care set assignee_id=v_member';
 new_assign constant text:='if v_care.visibility=''leaders'' and v_member is not null and not app_private.gg_leads(v_member,v_care.group_id,v_care.unit_id) then
     raise exception ''GG_DENIED'' using errcode=''42501'';end if;
    update app_private.gg_care set assignee_id=v_member';
 old_save constant text:='update app_private.gg_care set kind=p->>''kind'',about_member_id=v_member,unit_id=v_unit,';
 new_save constant text:='update app_private.gg_care set kind=p->>''kind'',about_member_id=v_member,unit_id=v_unit,
    assignee_id=case when p->>''visibility''=''leaders'' and not coalesce(app_private.gg_leads(assignee_id,v_group,v_unit),false) then null else assignee_id end,';
 old_can_assign constant text:='''canAssign'',app_private.gg_leads(a,c.group_id,c.unit_id),';
 new_can_assign constant text:='''canAssign'',app_private.gg_leads(a,c.group_id,c.unit_id),
    ''leaders'',case when c.visibility=''leaders'' and app_private.gg_leads(a,c.group_id,c.unit_id) then coalesce((select jsonb_agg(jsonb_build_object(''id'',x.id,''name'',x.display_name) order by x.display_name,x.id)
     from public.members x where x.status=''active'' and app_private.gg_leads(x.id,c.group_id,c.unit_id)
      and exists(select 1 from app_private.role_assignments r where r.member_id=x.id and r.ended_at is null and r.role_key in (''group_leader'',''unit_leader''))),''[]''::jsonb) end,';
begin
 fn:='app_private.group_goals_command(jsonb)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_owner,'')))/length(old_owner);
 if found_count<>2 then raise exception 'Our Group reviewed function changed; manual review required: % (owner %)',fn,found_count;end if;
 found_count:=(length(definition)-length(replace(definition,old_lock,'')))/length(old_lock);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (lock)',fn;end if;
 execute replace(replace(definition,old_owner,new_owner),old_lock,new_lock);

 fn:='app_private.group_hub_command(jsonb)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_lock,'')))/length(old_lock);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (lock)',fn;end if;
 found_count:=(length(definition)-length(replace(definition,old_assign,'')))/length(old_assign);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (assign)',fn;end if;
 found_count:=(length(definition)-length(replace(definition,old_save,'')))/length(old_save);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (care save)',fn;end if;
 execute replace(replace(replace(definition,old_lock,new_lock),old_assign,new_assign),old_save,new_save);

 fn:='app_private.group_goals_workspace(uuid)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_entry,'')))/length(old_entry);
 if found_count<>2 then raise exception 'Our Group reviewed function changed; manual review required: % (entries)',fn;end if;
 execute replace(definition,old_entry,new_entry);

 -- A leaders-only follow-up lists the leaders it may be assigned to (names only, for the person assigning).
 fn:='app_private.group_hub_workspace(uuid)'::regprocedure;definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_can_assign,'')))/length(old_can_assign);
 if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (care leaders)',fn;end if;
 execute replace(definition,old_can_assign,new_can_assign);
end $patch$;

-- ---- 4. Gospel Planning's leader parts follow Our Group ----
create or replace function gp_private.module_id() returns uuid language sql stable set search_path='' as $$
 select id from app_private.app_modules where module_key='group-goals' $$;

update gp_private.capability_grants set ended_at=clock_timestamp() where capability='schedule' and ended_at is null;
update app_private.app_modules set display_name='Our Group',short_name='Our Group',
 description='Our group in one place: goals, progress, Bible study students, care and follow-ups, calendar, talk and the leaders'' Gospel plan.',
 updated_at=clock_timestamp() where module_key='group-goals';

do $retire$
declare v_owner uuid;v_owner_auth uuid;v_count integer;v_module uuid;
begin
 update app_private.app_modules set status='retired',updated_at=clock_timestamp() where module_key='gospel-planning' and status<>'retired' returning id into v_module;
 select count(*),min(l.member_id::text)::uuid,min(l.auth_user_id::text)::uuid into v_count,v_owner,v_owner_auth
  from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id
  join public.members m on m.id=l.member_id where l.enabled and l.technical_enabled and m.status in ('active','intake');
 if v_module is not null and v_count=1 then
  insert into app_private.audit_events(actor_member_id,actor_auth_user_id,operation,target_member_id,reason,after_state)
  values(v_owner,v_owner_auth,'module.retired',v_owner,'Owner decision 2026-12-17: Our Group and Gospel Planning merge into one Group module',
   jsonb_build_object('module','gospel-planning','status','retired','mergedInto','group-goals'));
 end if;
end $retire$;

-- ---- 5. What moved elsewhere is refused before any receipt or write ----
do $patch$
declare
 fn regprocedure:='gp_private.authorize(uuid,text,jsonb)'::regprocedure;definition text;found_count integer;
 old_begin constant text:='g uuid;unit uuid;begin';
 new_begin constant text:='g uuid;unit uuid;begin
 -- Our Group merge (2026-12-19): sessions and availability live in Preaching, Member Updates are Our Group
 -- follow-ups, meeting places and the Scheduler role are gone.
 if p_action not in (''plan.save'',''plan.publish'',''request.create'',''request.respond'',''request.reply'',''request.withdraw'',''capability.grant'',''capability.end'')
  or (p_action=''capability.grant'' and p->>''capability''=''schedule'') then
  raise exception ''GP_MOVED'' using errcode=''22023'';end if;';
begin
 definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_begin,'')))/length(old_begin);
 if found_count<>1 then raise exception 'Gospel Planning reviewed function changed; manual review required: %',fn;end if;
 execute replace(definition,old_begin,new_begin);
end $patch$;

-- ---- 6. The leaders' workspace: Gospel Review (counts from Preaching), Gospel Plan, Request for Overseer ----
create or replace function gp_private.workspace(p_week date,p_group uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid;ap public.member_placements;leader boolean;group_lead boolean;mgr boolean;result jsonb;cg uuid;own boolean;led uuid[];begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'GP_ISOLATION_REQUIRED' using errcode='25001';end if;
 perform pg_advisory_xact_lock(741085);
 a:=app_private.current_member_id();
 if a is null or not gp_private.has_access(a) then raise exception 'GP_DENIED' using errcode='42501';end if;
 if p_week is null or extract(isodow from p_week)<>1 or p_week<gp_private.vegas_today()-400 or p_week>gp_private.vegas_today()+400 then
  raise exception 'GP_INVALID' using errcode='22023';end if;
 ap:=gp_private.placement(a);mgr:=gp_private.manager(a);
 select coalesce(array_agg(g.id order by c.sort_order,c.name,g.name,g.id),'{}') into led
  from public.church_groups g join public.age_categories c on c.id=g.age_category_id
  where g.is_active and c.is_active and gp_private.leads_in_group(a,g.id);
 if p_group is not null and p_group is distinct from ap.group_id and not(p_group=any(led)) then raise exception 'GP_DENIED' using errcode='42501';end if;
 cg:=coalesce(p_group,ap.group_id,led[1]);
 own:=coalesce(ap.id is not null and ap.group_id=cg,false);
 group_lead:=cg is not null and gp_private.group_leader(a,cg);
 leader:=cg is not null and gp_private.leads_in_group(a,cg);
 select jsonb_build_object(
  'week',p_week,'today',gp_private.vegas_today(),'now',clock_timestamp(),
  'me',jsonb_build_object('id',a,'name',(select display_name from public.members where id=a),'placed',ap.id is not null,
   'groupId',cg,'groupName',(select name from public.church_groups where id=cg),
   'ownGroupId',ap.group_id,'inGroup',coalesce(own,false),
   'unitId',case when own then ap.unit_id end,'unitName',case when own then (select name from public.church_units where id=ap.unit_id) end,
   'groupLeader',coalesce(group_lead,false),'unitLeader',coalesce(leader and not group_lead,false),
   'publisher',cg is not null and gp_private.capable(a,'publish',cg),
   'overseer',exists(select 1 from gp_private.capability_grants c where c.member_id=a and c.capability='oversee' and c.ended_at is null and gp_private.capable(a,'oversee',c.group_id)),
   'manager',mgr),
  'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'own',coalesce(g.id=ap.group_id,false),'leader',g.id=any(led)) order by coalesce(g.id<>ap.group_id,true),c.sort_order,c.name,g.name,g.id)
   from public.church_groups g join public.age_categories c on c.id=g.age_category_id where g.id=ap.group_id or g.id=any(led)),'[]'::jsonb),
  -- Names for the plan's "who is responsible" picker: the group's placed members with access.
  'candidates',case when group_lead then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'unitId',p.unit_id,'self',m.id=a) order by m.display_name,m.id)
   from public.members m join public.member_placements p on p.member_id=m.id and p.ended_at is null
   where p.group_id=cg and p.id=(gp_private.placement(m.id)).id),'[]'::jsonb) end,
  'plan',case when not(own or leader) then null else (select jsonb_build_object(
    'canEdit',coalesce(group_lead,false),'canPublish',gp_private.capable(a,'publish',cg),
    'published',(select jsonb_build_object('version',pu.version,'review',pu.review,'plan',pu.plan,'nextAction',pu.next_action,
      'responsible',case when pu.responsible_id is null then null else gp_private.visible_name(cg,pu.responsible_id) end,'publishedAt',pu.published_at)
     from gp_private.plans pl join gp_private.publications pu on pu.plan_id=pl.id where pl.group_id=cg and pl.week=p_week order by pu.version desc limit 1),
    'draft',case when leader then (select jsonb_build_object('version',pl.version,'review',pl.review,'plan',pl.plan,'nextAction',pl.next_action,'responsibleId',pl.responsible_id,
      'updatedAt',pl.updated_at,'publishedVersion',(select max(x.version) from gp_private.publications x where x.plan_id=pl.id))
     from gp_private.plans pl where pl.group_id=cg and pl.week=p_week) end)) end,
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'version',r.version,'week',r.week,'status',r.status,
     'asAuthor',r.author_id=a,'asReviewer',r.reviewer_id=a,
     'groupName',(select name from public.church_groups where id=r.group_id),
     'author',(select display_name from public.members where id=r.author_id),
     'reviewer',(select display_name from public.members where id=r.reviewer_id),
     'nextActor',case r.status when 'open' then 'reviewer' when 'clarification' then 'requester' else null end,
     'events',(select jsonb_agg(jsonb_build_object('kind',e.kind,'body',e.body,'statusAfter',e.status_after,'recordedAt',e.recorded_at,
       'actor',(select display_name from public.members where id=e.actor_id),'self',e.actor_id=a) order by e.seq)
      from gp_private.overseer_request_events e where e.request_id=r.id)) order by r.updated_at desc,r.id)
   from gp_private.overseer_requests r where gp_private.reads_request(a,r)
    and (r.week=p_week or r.status in ('open','clarification'))),'[]'::jsonb),
  'reviewers',case when leader then coalesce((select jsonb_agg(distinct jsonb_build_object('id',m.id,'name',m.display_name))
   from gp_private.capability_grants c join public.members m on m.id=c.member_id
   where c.capability='oversee' and c.group_id=cg and c.ended_at is null and c.member_id<>a and gp_private.capable(c.member_id,'oversee',cg)),'[]'::jsonb) end,
  -- Gospel Review: counts only (no names) of this week's Preaching sessions with at least one partner from
  -- the group in the current version of the plan. Read only; Preaching owns these records.
  'weekSummary',case when leader then (select jsonb_build_object(
    'sessions',count(*) filter(where s.phase in ('proposal','published')),
    'proposed',count(*) filter(where s.phase='proposal'),
    'awaiting',count(*) filter(where s.phase='published' and s.ends_at>now() and exists(select 1 from app_private.preach_participants p
      left join app_private.preach_responses r on r.session_id=p.session_id and r.session_version=p.session_version and r.member_id=p.member_id
      where p.session_id=s.id and p.session_version=s.version and r.response is distinct from 'accepted')),
    'confirmed',count(*) filter(where s.phase='published' and not exists(select 1 from app_private.preach_participants p
      left join app_private.preach_responses r on r.session_id=p.session_id and r.session_version=p.session_version and r.member_id=p.member_id
      where p.session_id=s.id and p.session_version=s.version and r.response is distinct from 'accepted')),
    'resultsRecorded',count(*) filter(where s.report_version>0),
    'completed',count(*) filter(where exists(select 1 from app_private.preach_reports rp where rp.session_id=s.id and rp.version=s.report_version and rp.outcome='completed')),
    'resultsNeeded',count(*) filter(where s.phase='published' and s.ends_at<=now() and s.report_version=0))
   from app_private.preach_sessions s
   where exists(select 1 from app_private.preach_participants p where p.session_id=s.id and p.session_version=s.version and p.group_id=cg)
    and (s.starts_at at time zone 'America/Los_Angeles')::date>=p_week and (s.starts_at at time zone 'America/Los_Angeles')::date<p_week+7) end,
  'manage',case when mgr then jsonb_build_object(
   'grants',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'capability',c.capability,'memberId',c.member_id,
      'member',(select display_name from public.members where id=c.member_id),
      'group',(select name from public.church_groups where id=c.group_id),
      'effective',gp_private.capable(c.member_id,c.capability,c.group_id,c.unit_id),'grantedAt',c.granted_at) order by c.capability,c.granted_at,c.id)
    from gp_private.capability_grants c where c.ended_at is null and c.capability in ('publish','oversee')),'[]'::jsonb),
   'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'groupId',p.group_id,
      'group',(select name from public.church_groups where id=p.group_id),
      'groupLeader',gp_private.group_leader(m.id,p.group_id)) order by m.display_name,m.id)
    from public.members m left join public.member_placements p on p.id=(gp_private.placement(m.id)).id
    where gp_private.has_access(m.id)),'[]'::jsonb),
   'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'category',c.name) order by c.sort_order,c.name,g.name)
    from public.church_groups g join public.age_categories c on c.id=g.age_category_id where g.is_active and c.is_active),'[]'::jsonb)) end
 ) into result;
 return result;
end $$;

revoke all on function app_private.gg_count(jsonb,integer),app_private.gg_fill_from_preaching(uuid,date,jsonb),gp_private.module_id()
 from public,anon,authenticated,service_role;
commit;
