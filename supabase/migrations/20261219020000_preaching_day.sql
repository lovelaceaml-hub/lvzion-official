-- Preaching slice 4: the day-of check and joining a Partner needed session (one app plan, Preaching tab).
-- Notes: docs/preaching/README.md.
-- 1. Day-of check: on the session's day (Las Vegas), each partner who confirmed the current version answers Coming or
--    Cannot. Only the current version counts; a change of time, place or people asks again. Cannot never cancels by
--    itself: the other partners and the leaders get a notice and decide. History keeps every answer.
-- 2. Join: any placed member may join a published Partner needed session before it starts. It becomes a new version
--    with the joiner confirmed and the creator's confirmation carried over when they had confirmed the current
--    details (otherwise they are asked); a creator who declined the current version cannot be joined; the creator is told and the joiner's leaders get
--    a review notice, like any new member plan (pr-d11 a). The schedule now carries each session's version.
-- 3. Notices about plans waiting for a leader's review carry kind 'reviews', so the leader's Review queues setting
--    (notifications, 20261218200500) controls them; partner notices keep the default (asks or changes).
-- Notice references stay under 128 characters: the session id, then a hash of who, for whom and which answer.
-- Data: starts empty. Hosted: apply only when the coordinator releases it, after 20261219010000_preaching_week.
-- Rollback: re-create preach_notice from 20261218220000_preaching_module, delete the two action rows, drop the two handlers and the day check tables, and re-create
-- preach_session_json and preach_schedule_json from 20261218220000_preaching_module.
begin;

create table app_private.preach_day_checks(
 session_id uuid not null, session_version integer not null, member_id uuid not null,
 answer text not null check(answer in ('coming','cannot')),
 version integer not null check(version>0),
 checked_at timestamptz not null default clock_timestamp(),
 primary key(session_id,session_version,member_id),
 foreign key(session_id,session_version,member_id) references app_private.preach_participants on delete restrict
);
create table app_private.preach_day_check_history(
 session_id uuid not null, session_version integer not null, member_id uuid not null,
 answer text not null check(answer in ('coming','cannot')),
 version integer not null check(version>0),
 checked_at timestamptz not null default clock_timestamp(),
 primary key(session_id,session_version,member_id,version),
 foreign key(session_id,session_version,member_id) references app_private.preach_participants on delete restrict
);
alter table app_private.preach_day_checks enable row level security;
alter table app_private.preach_day_check_history enable row level security;
revoke all on app_private.preach_day_checks,app_private.preach_day_check_history from public,anon,authenticated,service_role;

create or replace function app_private.preach_notice(p_member uuid,p_ref text,p_action boolean) returns void language sql set search_path='' as $$
 insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference,kind)
 select app_private.preach_module_id(),p_member,p_action,left(p_ref,128),case when p_ref like 'preach:review:%' then 'reviews' end
 where app_private.preach_access(p_member)
 on conflict (module_id,external_reference) where external_reference is not null do nothing $$;

create function app_private.preach_act_day_check(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;cv integer;m uuid;l uuid;begin
 perform app_private.preach_keys(p,array['id','expected','expectedCheck','answer']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_in_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if jsonb_typeof(p->'answer')<>'string' or p->>'answer' not in ('coming','cannot') then raise exception 'PR_INVALID' using errcode='22023';end if;
 -- Published, confirmed by this partner for this version, on its day and not yet over.
 if s.phase<>'published' or s.ends_at<=clock_timestamp() or (s.starts_at at time zone 'America/Los_Angeles')::date<>app_private.preach_today()
  or not exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=a and r.response='accepted')
  then raise exception 'PR_CLOSED' using errcode='55000';end if;
 select d.version into cv from app_private.preach_day_checks d where d.session_id=s.id and d.session_version=s.version and d.member_id=a;
 if coalesce(cv,0)<>app_private.preach_natural(p->'expectedCheck') then raise exception 'PR_STALE_RESPONSE' using errcode='40001';end if;
 cv:=coalesce(cv,0)+1;
 insert into app_private.preach_day_checks values(s.id,s.version,a,p->>'answer',cv,clock_timestamp())
  on conflict(session_id,session_version,member_id) do update set answer=excluded.answer,version=excluded.version,checked_at=excluded.checked_at;
 insert into app_private.preach_day_check_history values(s.id,s.version,a,p->>'answer',cv,clock_timestamp());
 if p->>'answer'='cannot' then
  foreach m in array app_private.preach_current(s.id) loop
   if m<>a then perform app_private.preach_notice(m,'preach:cannot:'||s.id||':'||md5(a||':'||m||':'||s.version||':'||cv),true);end if;
  end loop;
  for l in select app_private.preach_leaders_of(a) loop
   if not(l=any(app_private.preach_current(s.id))) then perform app_private.preach_notice(l,'preach:cannot:'||s.id||':'||md5(a||':'||l||':'||s.version||':'||cv),false);end if;
  end loop;
 end if;
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;

create function app_private.preach_act_session_join(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;ids uuid[];v integer;l uuid;during tstzrange;creator text;begin
 perform app_private.preach_keys(p,array['id','expected']);
 s:=app_private.preach_session(p,not p_check);
 if (app_private.preach_placement(a)).id is null then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 ids:=app_private.preach_current(s.id);
 if s.phase<>'published' or not s.needs_partner or cardinality(ids)<>1 or a=any(ids) or s.starts_at<=clock_timestamp()
  or (app_private.preach_placement(s.creator_id)).id is null then raise exception 'PR_CLOSED' using errcode='55000';end if;
 -- The creator's answer to the current version: a creator who declined it is not going, so nobody can join.
 select r.response into creator from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=s.creator_id;
 if creator='declined' then raise exception 'PR_CLOSED' using errcode='55000';end if;
 during:=tstzrange(s.starts_at,s.ends_at,'[)');
 perform app_private.preach_no_overlap(array[a],during,s.id);
 v:=s.version+1;
 update app_private.preach_sessions set version=v,needs_partner=false,reviewed_at=null,reviewed_by=null,updated_at=clock_timestamp() where id=s.id;
 perform app_private.preach_write_version(s.id,v,during,s.place_id,(select array_agg(x order by x) from unnest(ids||a) x),a,'');
 -- The creator asked for a partner, so their confirmation carries over, but only if they had confirmed these details
 -- (a leader may have changed the time or place since); otherwise they are asked.
 if creator='accepted' then perform app_private.preach_accept(s.id,s.creator_id);end if;
 perform app_private.preach_accept(s.id,a);
 perform app_private.preach_notice(s.creator_id,'preach:joined:'||s.id||':'||v||':'||s.creator_id,creator is distinct from 'accepted');
 for l in select app_private.preach_leaders_of(a) loop
  if l<>s.creator_id then perform app_private.preach_notice(l,'preach:review:'||s.id||':'||v||':'||l,true);end if;
 end loop;
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',v);
end $$;

create or replace function app_private.preach_session_json(a uuid,s app_private.preach_sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'version',s.version,'start',s.starts_at,'end',s.ends_at,'phase',s.phase,'origin',s.origin,
  'needsPartner',s.needs_partner,'mine',app_private.preach_in_session(a,s.id),'createdBySelf',s.creator_id=a,
  'creator',app_private.preach_name(s.creator_id),
  'leads',app_private.preach_leads_session(a,s.id),
  'reviewed',s.reviewed_at is not null,'rejectReason',s.reject_reason,
  'place',(select app_private.preach_place_json(pl) from app_private.preach_places pl where pl.id=s.place_id),
  'changeReason',(select nullif(r.reason,'') from app_private.preach_revisions r where r.session_id=s.id and r.version=s.version),
  'participants',(select jsonb_agg(jsonb_build_object('id',p.member_id,'name',app_private.preach_name(p.member_id),'self',p.member_id=a,
     'response',coalesce(r.response,'pending'),'responseVersion',coalesce(r.version,0),
     'reconfirm',r.response is null and s.version>1 and exists(select 1 from app_private.preach_response_history h where h.session_id=s.id and h.member_id=p.member_id and h.session_version<s.version),
     -- Availability is private to the member and their leaders: others get no hint.
     'free',case when p.member_id=a or app_private.preach_leads_member(a,p.member_id) then app_private.preach_free(p.member_id,s.starts_at,s.ends_at) end,
     -- Day-of check for the current version only (slice 4): Coming, Cannot or not answered yet.
     'dayCheck',(select jsonb_build_object('answer',d.answer,'version',d.version,'at',d.checked_at) from app_private.preach_day_checks d
       where d.session_id=s.id and d.session_version=s.version and d.member_id=p.member_id))
    order by p.member_id=a desc,app_private.preach_name(p.member_id))
   from app_private.preach_participants p
   left join app_private.preach_responses r on r.session_id=p.session_id and r.session_version=p.session_version and r.member_id=p.member_id
   where p.session_id=s.id and p.session_version=s.version),
  'report',(select jsonb_build_object('version',rp.version,'outcome',rp.outcome,'note',rp.note,'counts',rp.counts,'recordedAt',rp.recorded_at,
     'author',app_private.preach_name(rp.author_id),'authorSelf',rp.author_id=a,'corrected',rp.version>1)
   from app_private.preach_reports rp where rp.session_id=s.id and rp.version=s.report_version)) $$;

-- The group schedule: published sessions only, names, time and place, and the version (to join a Partner needed one).
create or replace function app_private.preach_schedule_json(a uuid,s app_private.preach_sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'version',s.version,'start',s.starts_at,'end',s.ends_at,'needsPartner',s.needs_partner,'mine',app_private.preach_in_session(a,s.id),
  'place',(select jsonb_build_object('id',pl.id,'label',pl.label,'region',pl.region) from app_private.preach_places pl where pl.id=s.place_id),
  'names',(select jsonb_agg(app_private.preach_name(x) order by app_private.preach_name(x)) from unnest(app_private.preach_current(s.id)) x)) $$;

revoke all on function app_private.preach_notice(uuid,text,boolean),app_private.preach_act_day_check(uuid,jsonb,boolean),app_private.preach_act_session_join(uuid,jsonb,boolean),
 app_private.preach_session_json(uuid,app_private.preach_sessions),app_private.preach_schedule_json(uuid,app_private.preach_sessions)
 from public,anon,authenticated,service_role;
insert into app_private.preach_actions values('day.check','preach_act_day_check'),('session.join','preach_act_session_join');

commit;
