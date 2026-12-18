-- Our Group, slice 3 of the Group merge (thread B1, 2026-12-18).
-- 1. og-p04: a real, owner-checked link from a student to the teacher's own Contacts record. When the Contacts
--    schema is present (always on the hosted database), the link becomes a foreign key that clears itself if the
--    record is ever removed, and the two lookups become ordinary SQL against contacts_private.records instead of
--    text run at call time. Development databases without Contacts keep the empty fallback.
-- 2. gp-d03 a: Gospel history keeps a member who has left (status inactive) under the neutral label
--    "Former member". Totals and past records stay as they are; the name is no longer shown.
-- Rollback: drop constraint gg_students_contact_fk; restore gg_my_contacts and gg_owns_contact from 20261202190000; drop
-- gp_private.member_label and gp_private.history_name after restoring gp_private.workspace from 20261219020000.
-- No data is added. Rows whose contact no longer exists lose only the link (none existed on 2026-12-18).
begin;

do $contacts$ begin
 if to_regclass('contacts_private.records') is null then return;end if;
 update app_private.gg_students s set contact_id=null
  where s.contact_id is not null and not exists(select 1 from contacts_private.records r where r.id=s.contact_id);
 if not exists(select 1 from pg_constraint where conname='gg_students_contact_fk') then
  alter table app_private.gg_students add constraint gg_students_contact_fk
   foreign key(contact_id) references contacts_private.records(id) on delete set null;
 end if;
 -- The teacher's own open records, for the "From my Contacts" picker. Shared records are never offered.
 execute $f$create or replace function app_private.gg_my_contacts(p_actor uuid) returns jsonb language sql stable set search_path='' as $b$
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.display_name) order by x.display_name,x.id),'[]'::jsonb)
  from (select r.id,r.display_name from contacts_private.records r
   where r.owner_member_id=p_actor and r.archived_at is null and r.lifecycle<>'closed'
   order by r.display_name,r.id limit 300) x $b$$f$;
 -- Linking is allowed only to a record the teacher owns and has not archived.
 execute $f$create or replace function app_private.gg_owns_contact(p_actor uuid,p_contact uuid) returns boolean language sql stable set search_path='' as $b$
  select exists(select 1 from contacts_private.records r where r.id=p_contact and r.owner_member_id=p_actor and r.archived_at is null) $b$$f$;
 revoke all on function app_private.gg_my_contacts(uuid),app_private.gg_owns_contact(uuid,uuid) from public,anon,authenticated,service_role;
end $contacts$;

-- gp-d03 a: names in Gospel history. A member who has left reads as "Former member".
create or replace function gp_private.member_label(p_member uuid) returns text language sql stable set search_path='' as $$
 select case when m.status='inactive' then 'Former member' else m.display_name end from public.members m where m.id=p_member $$;
create or replace function gp_private.history_name(p_group uuid,p_member uuid) returns text language sql stable set search_path='' as $$
 select case when exists(select 1 from public.members m where m.id=p_member and m.status='inactive') then 'Former member'
  else gp_private.visible_name(p_group,p_member) end $$;
revoke all on function gp_private.member_label(uuid),gp_private.history_name(uuid,uuid) from public,anon,authenticated,service_role;

-- The Gospel workspace again (from 20261219020000), with names read through the two labels above and
-- members who have left kept out of the "who is responsible" list.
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
  'me',jsonb_build_object('id',a,'name',gp_private.member_label(a),'placed',ap.id is not null,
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
   where p.group_id=cg and m.status<>'inactive' and p.id=(gp_private.placement(m.id)).id),'[]'::jsonb) end,
  'plan',case when not(own or leader) then null else (select jsonb_build_object(
    'canEdit',coalesce(group_lead,false),'canPublish',gp_private.capable(a,'publish',cg),
    'published',(select jsonb_build_object('version',pu.version,'review',pu.review,'plan',pu.plan,'nextAction',pu.next_action,
      'responsible',case when pu.responsible_id is null then null else gp_private.history_name(cg,pu.responsible_id) end,'publishedAt',pu.published_at)
     from gp_private.plans pl join gp_private.publications pu on pu.plan_id=pl.id where pl.group_id=cg and pl.week=p_week order by pu.version desc limit 1),
    'draft',case when leader then (select jsonb_build_object('version',pl.version,'review',pl.review,'plan',pl.plan,'nextAction',pl.next_action,'responsibleId',pl.responsible_id,
      'updatedAt',pl.updated_at,'publishedVersion',(select max(x.version) from gp_private.publications x where x.plan_id=pl.id))
     from gp_private.plans pl where pl.group_id=cg and pl.week=p_week) end)) end,
  'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'version',r.version,'week',r.week,'status',r.status,
     'asAuthor',r.author_id=a,'asReviewer',r.reviewer_id=a,
     'groupName',(select name from public.church_groups where id=r.group_id),
     'author',gp_private.member_label(r.author_id),
     'reviewer',gp_private.member_label(r.reviewer_id),
     'nextActor',case r.status when 'open' then 'reviewer' when 'clarification' then 'requester' else null end,
     'events',(select jsonb_agg(jsonb_build_object('kind',e.kind,'body',e.body,'statusAfter',e.status_after,'recordedAt',e.recorded_at,
       'actor',gp_private.member_label(e.actor_id),'self',e.actor_id=a) order by e.seq)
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
      'member',gp_private.member_label(c.member_id),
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
commit;
