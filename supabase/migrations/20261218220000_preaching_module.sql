-- Preaching: its own module, lifted out of Groups & Gospel Planning (one app plan, Preaching tab, slice 1).
-- Anthony's choices of 2026-12-17 in the One app plan page: pr-d01 a (own module, lifted out of Gospel Planning),
-- pr-d02 a (nothing moves from the old Preaching Companion; its tables were counted empty on 2026-12-18),
-- pr-d04 c (partners from any group, freely), pr-d05 b (a member's own plan is official at once and leaders review
-- after). Unanswered, recommended option assumed: pr-d10 a (either group's leader reviews a plan that spans two
-- groups), pr-d11 a (leaders get a notice for each new member plan). Notes: docs/preaching/README.md.
--
-- What this adds
-- 1. The module row 'preaching' (/modules/preaching), open to every signed-in member under the October 24, 2026
--    access decisions. Managers (and the owner) look after the places list only.
-- 2. Its own private tables in app_private (preach_*), no browser grants. Every change goes through
--    public.preaching_command (one trusted path: identity from the session, strict keys, versions, retry receipts,
--    an audit log without note text). Reads through public.preaching_workspace.
-- 3. The same rules My Preaching had in Gospel Planning: no member holds two overlapping commitments (lock 741085,
--    shared with the member system and Gospel Planning, so commitments in both places are serialized), a missing
--    answer never becomes a cancellation or a result, history is kept. Plus: partners from any group, a member's
--    own plan official at once, leader review after (looks good or reject with a reason), the group schedule,
--    leader-entered availability with how they were told and why, weekly availability "until I change it",
--    and the record-result gap fixed (any partner who accepted may record once the session has ended).
-- 4. My Week and Home: a published session becomes a scheduled activity for each partner who has not declined
--    (module_activities); notices (module_notices, no text) for partners and for the leaders who review.
-- Data: starts empty. Gospel Planning's gp_private preaching tables held 0 rows on 2026-12-18; nothing is copied.
-- Hosted: apply only when the coordinator releases it. Rollback (only while no real preaching rows exist): drop the
-- public and app_private preach* functions, the app_private.preach_* tables, and retire the module row
-- (update app_private.app_modules set status='retired' where module_key='preaching').
begin;

insert into app_private.app_modules(module_key,display_name,short_name,description,accent,route_path,status,approved_at,approved_by)
 values('preaching','Preaching','Preaching','Plan preaching with partners, see your group''s schedule and record results.','#5b5b66','/modules/preaching','approved',clock_timestamp(),
 (select l.member_id from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id where l.enabled and l.technical_enabled limit 1));

-- ---- Storage ----
create table app_private.preach_places(
 id uuid primary key default gen_random_uuid(),
 label text not null check(length(btrim(label)) between 2 and 120 and label !~ '[[:cntrl:]]'),
 region text not null default '' check(length(region)<=60 and region !~ '[[:cntrl:]]'),
 area text not null default '' check(length(area)<=80 and area !~ '[[:cntrl:]]'),
 address text not null default '' check(length(address)<=200 and address !~ '[[:cntrl:]]'),
 kind text not null default 'other' check(kind in ('campus','strip','community','other')),
 team_limit integer check(team_limit between 1 and 20),
 active boolean not null default true,
 version integer not null default 1 check(version>0),
 created_by uuid not null references public.members on delete restrict,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
create unique index preach_places_active_label on app_private.preach_places(lower(btrim(label))) where active;

-- Availability the member (or a leader for them) entered. Ranges: {kind:'date',date,from,to} or
-- {kind:'weekly',weekday 1-7 (Monday 1),from,to}; weekly ranges repeat until changed.
create table app_private.preach_availability(
 member_id uuid primary key references public.members on delete restrict,
 version integer not null check(version>0),
 ranges jsonb not null check(jsonb_typeof(ranges)='array'),
 entered_by uuid not null references public.members on delete restrict,
 method text check(method in ('in-person','phone','message','other')),
 reason text not null default '' check(length(reason)<=300),
 saved_at timestamptz not null default clock_timestamp()
);
create table app_private.preach_availability_history(
 member_id uuid not null references public.members on delete restrict,
 version integer not null check(version>0),
 ranges jsonb not null,
 entered_by uuid not null references public.members on delete restrict,
 method text, reason text not null default '',
 saved_at timestamptz not null default clock_timestamp(),
 primary key(member_id,version)
);

create table app_private.preach_sessions(
 id uuid primary key default gen_random_uuid(),
 version integer not null check(version>0),
 starts_at timestamptz not null, ends_at timestamptz not null,
 place_id uuid not null references app_private.preach_places on delete restrict,
 phase text not null check(phase in ('proposal','published','rejected','cancelled')),
 origin text not null check(origin in ('member','leader','suggestion','lots')),
 needs_partner boolean not null default false,
 creator_id uuid not null references public.members on delete restrict,
 report_version integer not null default 0 check(report_version>=0),
 reviewed_at timestamptz, reviewed_by uuid references public.members on delete restrict,
 reject_reason text check(reject_reason is null or length(btrim(reject_reason)) between 1 and 600),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at and ends_at-starts_at<=interval '12 hours'),
 check((phase='rejected')=(reject_reason is not null))
);
create index preach_sessions_time on app_private.preach_sessions(starts_at,id);
create table app_private.preach_revisions(
 session_id uuid not null references app_private.preach_sessions on delete restrict,
 version integer not null check(version>0),
 starts_at timestamptz not null, ends_at timestamptz not null,
 place_id uuid not null references app_private.preach_places on delete restrict,
 author_id uuid not null references public.members on delete restrict,
 reason text not null default '' check(length(reason)<=600),
 created_at timestamptz not null default clock_timestamp(),
 primary key(session_id,version)
);
create table app_private.preach_participants(
 session_id uuid not null, session_version integer not null,
 member_id uuid not null references public.members on delete restrict,
 -- The member's group when this version was made, kept for history and reports.
 group_id uuid references public.church_groups on delete restrict,
 primary key(session_id,session_version,member_id),
 foreign key(session_id,session_version) references app_private.preach_revisions on delete restrict
);
create index preach_participants_member on app_private.preach_participants(member_id,session_id,session_version);
create table app_private.preach_responses(
 session_id uuid not null, session_version integer not null, member_id uuid not null,
 response text not null check(response in ('accepted','declined')),
 version integer not null check(version>0),
 primary key(session_id,session_version,member_id),
 foreign key(session_id,session_version,member_id) references app_private.preach_participants on delete restrict
);
create table app_private.preach_response_history(
 session_id uuid not null, session_version integer not null, member_id uuid not null,
 response text not null check(response in ('accepted','declined')),
 response_version integer not null check(response_version>0),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(session_id,session_version,member_id,response_version),
 foreign key(session_id,session_version,member_id) references app_private.preach_participants on delete restrict
);
-- Accepted commitments: never two overlapping for one member (see preach_commitment_guard).
create table app_private.preach_commitments(
 session_id uuid not null, session_version integer not null, member_id uuid not null,
 during tstzrange not null,
 primary key(session_id,member_id),
 foreign key(session_id,session_version,member_id) references app_private.preach_participants on delete restrict,
 check(not isempty(during) and not lower_inf(during) and not upper_inf(during) and lower_inc(during) and not upper_inc(during))
);
create index preach_commitments_member on app_private.preach_commitments(member_id,during);
-- One shared result per session; corrections add a version with a reason.
create table app_private.preach_reports(
 session_id uuid not null references app_private.preach_sessions on delete restrict,
 version integer not null check(version>0),
 session_version integer not null,
 author_id uuid not null references public.members on delete restrict,
 outcome text not null check(outcome in ('completed','not-held')),
 note text not null check(length(note)<=1200),
 counts jsonb check(counts is null or jsonb_typeof(counts)='object'),
 correction_reason text not null default '' check(length(correction_reason)<=600),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(session_id,version),
 foreign key(session_id,session_version) references app_private.preach_revisions on delete restrict,
 check(version=1 or length(btrim(correction_reason))>0)
);
-- Retry log: a fingerprint of the command, never its text.
create table app_private.preach_receipts(
 actor_id uuid not null references public.members on delete restrict,
 request_id uuid not null,
 action text not null, payload_digest text not null check(length(payload_digest)=64),
 resource_id uuid, result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,request_id)
);
-- Metadata only: no notes, reasons or names.
create table app_private.preach_audit(
 id bigint generated always as identity primary key,
 actor_id uuid not null references public.members on delete restrict,
 action text not null, resource_id uuid, version integer,
 recorded_at timestamptz not null default clock_timestamp()
);
-- Command names and the function that handles each. Later slices add rows.
create table app_private.preach_actions(
 action text primary key check(action ~ '^[a-z]+\.[a-z]+$'),
 handler text not null check(handler ~ '^preach_act_[a-z_]+$')
);

do $$ declare t text; begin
 foreach t in array array['preach_places','preach_availability','preach_availability_history','preach_sessions','preach_revisions',
  'preach_participants','preach_responses','preach_response_history','preach_commitments','preach_reports','preach_receipts','preach_audit','preach_actions'] loop
  execute format('alter table app_private.%I enable row level security',t);
  execute format('revoke all on app_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

create function app_private.preach_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'PR_IMMUTABLE' using errcode='55000'; end $$;
do $$ declare n text; begin
 foreach n in array array['preach_availability_history','preach_revisions','preach_participants','preach_response_history','preach_reports','preach_receipts','preach_audit'] loop
  execute format('create trigger preach_immutable before update or delete on app_private.%I for each row execute function app_private.preach_immutable()',n);
 end loop;
end $$;

-- Commitments match their revision window and never overlap for one member. Writers hold lock 741085.
create function app_private.preach_commitment_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from pg_catalog.pg_locks l where l.locktype='advisory' and l.pid=pg_catalog.pg_backend_pid()
   and l.classid=0 and l.objid=741085 and l.objsubid=1 and l.granted) then
  raise exception 'PR_LOCK_REQUIRED' using errcode='55000';end if;
 if not exists(select 1 from app_private.preach_revisions r where r.session_id=new.session_id and r.version=new.session_version
   and new.during=tstzrange(r.starts_at,r.ends_at,'[)')) then
  raise exception 'PR_COMMITMENT_WINDOW' using errcode='23514';end if;
 if exists(select 1 from app_private.preach_commitments c where c.member_id=new.member_id and c.session_id<>new.session_id and c.during && new.during) then
  raise exception 'PR_OVERLAP' using errcode='23P01';end if;
 return new;
end $$;
create trigger preach_commitment_guard before insert or update on app_private.preach_commitments for each row execute function app_private.preach_commitment_guard();

-- ---- Who may do what (internal; never granted) ----
create function app_private.preach_module_id() returns uuid language sql stable set search_path='' as $$
 select id from app_private.app_modules where module_key='preaching' $$;
create function app_private.preach_today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'America/Los_Angeles')::date $$;
create function app_private.preach_access(p_member uuid) returns boolean language sql stable set search_path='' as $$
 -- module_allowed already admits every confirmed, enabled member, Unassigned (intake) included (2026-10-24).
 select app_private.module_allowed(p_member,app_private.preach_module_id()) $$;
create function app_private.preach_placement(p_member uuid) returns public.member_placements language sql stable set search_path='' as $$
 select p.* from public.member_placements p
 join public.church_groups g on g.id=p.group_id and g.is_active
 join public.age_categories c on c.id=g.age_category_id and c.is_active
 left join public.church_units u on u.id=p.unit_id
 where p.member_id=p_member and p.ended_at is null and p.started_at<=now() and app_private.preach_access(p_member)
   and (p.unit_id is null or (u.group_id=p.group_id and u.is_active))
 limit 1 $$;
create function app_private.preach_manager(p_member uuid) returns boolean language sql stable set search_path='' as $$
 select app_private.preach_access(p_member) and app_private.module_manager(p_member,app_private.preach_module_id()) $$;
-- A leader of the member's current group, or of their unit. Leadership follows the appointment, not placement.
create function app_private.preach_leads_member(p_actor uuid,p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_actor<>p_member and app_private.preach_access(p_actor) and exists(select 1 from public.member_placements p
  where p.id=(app_private.preach_placement(p_member)).id
   and (app_private.actor_has(p_actor,'group_leader',p.group_id) or (p.unit_id is not null and app_private.actor_has(p_actor,'unit_leader',p.unit_id)))) $$;
create function app_private.preach_current(p_session uuid) returns uuid[] language sql stable set search_path='' as $$
 select coalesce(array_agg(p.member_id order by p.member_id),'{}') from app_private.preach_sessions s
 join app_private.preach_participants p on p.session_id=s.id and p.session_version=s.version where s.id=p_session $$;
create function app_private.preach_in_session(p_member uuid,p_session uuid) returns boolean language sql stable set search_path='' as $$
 select p_member=any(app_private.preach_current(p_session)) $$;
-- Either group's leader reviews a plan that spans groups (pr-d10 a).
create function app_private.preach_leads_session(p_actor uuid,p_session uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from unnest(app_private.preach_current(p_session)) x(id) where app_private.preach_leads_member(p_actor,x.id)) $$;
create function app_private.preach_name(p_member uuid) returns text language sql stable set search_path='' as $$
 select coalesce((select m.display_name from public.members m where m.id=p_member and m.status in ('active','intake')),'Member unavailable') $$;
-- Current leaders of a member (group leaders of their group, unit leaders of their unit) who can use the app.
create function app_private.preach_leaders_of(p_member uuid) returns setof uuid language sql stable set search_path='' as $$
 select distinct r.member_id from app_private.role_assignments r, public.member_placements p
 where p.id=(app_private.preach_placement(p_member)).id and r.ended_at is null and r.appointed_at<=now() and r.member_id<>p_member
  and ((r.role_key='group_leader' and r.group_id=p.group_id) or (r.role_key='unit_leader' and r.unit_id=p.unit_id))
  and app_private.preach_leads_member(r.member_id,p_member) $$;

-- ---- Strict input ----
create function app_private.preach_keys(p jsonb,required text[],optional text[] default '{}') returns void language plpgsql set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>32768
 or exists(select 1 from jsonb_object_keys(p) k where not(k=any(required) or k=any(optional)))
 or exists(select 1 from unnest(required) k where not(p ? k)) then
  raise exception 'PR_INVALID' using errcode='22023';
 end if;
end $$;
create function app_private.preach_natural(p jsonb) returns integer language plpgsql set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'number' or p::text !~ '^(0|[1-9][0-9]{0,8})$' then raise exception 'PR_INVALID' using errcode='22023';end if;
 return p::text::integer;
end $$;
create function app_private.preach_words(p jsonb,max_length integer,required boolean) returns text language plpgsql set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'string' or length(p#>>'{}')>max_length or (required and length(btrim(p#>>'{}'))=0)
  or (p#>>'{}') ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' then
  raise exception 'PR_INVALID' using errcode='22023';end if;
 return btrim(p#>>'{}');
end $$;
create function app_private.preach_uuid(p jsonb) returns uuid language plpgsql set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'string' or (p#>>'{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
  raise exception 'PR_INVALID' using errcode='22023';end if;
 return (p#>>'{}')::uuid;
end $$;
create function app_private.preach_day(p jsonb) returns date language plpgsql set search_path='' as $$
declare d date;begin
 if p is null or jsonb_typeof(p)<>'string' or (p#>>'{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 begin d:=(p#>>'{}')::date;exception when others then raise exception 'PR_INVALID_TIME' using errcode='22007';end;
 if to_char(d,'YYYY-MM-DD')<>(p#>>'{}') or d<app_private.preach_today()-400 or d>app_private.preach_today()+400 then
  raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 return d;
end $$;
create function app_private.preach_clock(p jsonb) returns time language plpgsql set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'string' or (p#>>'{}') !~ '^([01]\d|2[0-3]):[0-5][05]$' then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 return (p#>>'{}')::time;
end $$;
-- Las Vegas wall time to an instant. Times skipped or repeated by a clock change are refused.
create function app_private.preach_instant(p_day date,p_time time) returns timestamptz language plpgsql set search_path='' as $$
declare wall timestamp:=p_day+p_time;v timestamptz;begin
 v:=wall at time zone 'America/Los_Angeles';
 if (v at time zone 'America/Los_Angeles')<>wall
  or ((v+interval '1 hour') at time zone 'America/Los_Angeles')=wall
  or ((v-interval '1 hour') at time zone 'America/Los_Angeles')=wall then
  raise exception 'PR_CLOCK_CHANGE' using errcode='22007';end if;
 return v;
end $$;
create function app_private.preach_range(p_day date,p_from jsonb,p_to jsonb) returns tstzrange language plpgsql set search_path='' as $$
declare a timestamptz:=app_private.preach_instant(p_day,app_private.preach_clock(p_from));
 b timestamptz:=app_private.preach_instant(p_day,app_private.preach_clock(p_to));begin
 if b<=a then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 return tstzrange(a,b,'[)');
end $$;
-- Availability ranges: at most 21, each a dated or weekly window with the end after the start.
create function app_private.preach_check_ranges(p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare w jsonb;out jsonb:='[]';d date;begin
 if p is null or jsonb_typeof(p)<>'array' or jsonb_array_length(p)>21 then raise exception 'PR_INVALID' using errcode='22023';end if;
 for w in select value from jsonb_array_elements(p) loop
  if jsonb_typeof(w)<>'object' or w->>'kind' not in ('date','weekly') then raise exception 'PR_INVALID' using errcode='22023';end if;
  if app_private.preach_clock(w->'to')<=app_private.preach_clock(w->'from') then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
  if w->>'kind'='date' then
   perform app_private.preach_keys(w,array['kind','date','from','to']);
   d:=app_private.preach_day(w->'date');
   if d>app_private.preach_today()+120 then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
   -- A day already past is dropped quietly, so an old entry never blocks saving the rest.
   if d<app_private.preach_today() then continue;end if;
   out:=out||jsonb_build_array(jsonb_build_object('kind','date','date',to_char(d,'YYYY-MM-DD'),'from',w->>'from','to',w->>'to'));
  else
   perform app_private.preach_keys(w,array['kind','weekday','from','to']);
   if app_private.preach_natural(w->'weekday') not between 1 and 7 then raise exception 'PR_INVALID' using errcode='22023';end if;
   out:=out||jsonb_build_array(jsonb_build_object('kind','weekly','weekday',(w->>'weekday')::integer,'from',w->>'from','to',w->>'to'));
  end if;
 end loop;
 return out;
end $$;
-- Whether a time sits inside a member's entered availability (shown as a hint, never a block).
create function app_private.preach_free(p_member uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql stable set search_path='' as $$
 with t as (select (p_start at time zone 'America/Los_Angeles') as s,((p_end-interval '1 microsecond') at time zone 'America/Los_Angeles') as e)
 select exists(select 1 from t,app_private.preach_availability a,jsonb_array_elements(a.ranges) w
  where a.member_id=p_member and t.s::date=t.e::date
   and ((w->>'kind'='date' and (w->>'date')::date=t.s::date) or (w->>'kind'='weekly' and (w->>'weekday')::integer=extract(isodow from t.s)))
   and (w->>'from')::time<=t.s::time and (w->>'to')::time>t.e::time) $$;

-- Participants: one to three distinct members with access and a placement. Partners may come from any group.
create function app_private.preach_members(p jsonb) returns uuid[] language plpgsql set search_path='' as $$
declare ids uuid[]:='{}';v uuid;e jsonb;begin
 if p is null or jsonb_typeof(p)<>'array' or jsonb_array_length(p) not between 1 and 3 then raise exception 'PR_INVALID' using errcode='22023';end if;
 for e in select value from jsonb_array_elements(p) loop
  v:=app_private.preach_uuid(e);
  if v=any(ids) then raise exception 'PR_INVALID' using errcode='22023';end if;
  if (app_private.preach_placement(v)).id is null then raise exception 'PR_PARTNER' using errcode='42501';end if;
  ids:=ids||v;
 end loop;
 return (select array_agg(x order by x) from unnest(ids) x);
end $$;

-- ---- Side effects: notices (no text) and My Week activities ----
create function app_private.preach_notice(p_member uuid,p_ref text,p_action boolean) returns void language sql set search_path='' as $$
 insert into app_private.module_notices(module_id,recipient_member_id,requires_action,external_reference)
 select app_private.preach_module_id(),p_member,p_action,left(p_ref,128)
 where app_private.preach_access(p_member)
 on conflict (module_id,external_reference) where external_reference is not null do nothing $$;
-- Keeps each partner's My Week entry in step with the session: scheduled while published and not declined.
create function app_private.preach_sync_activities(p_session uuid) returns void language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;pl app_private.preach_places;m uuid;names text;begin
 select * into s from app_private.preach_sessions where id=p_session;
 select * into pl from app_private.preach_places where id=s.place_id;
 update app_private.module_activities set status='cancelled'
  where module_id=app_private.preach_module_id() and external_reference like 'preach:'||s.id||':%' and status='scheduled'
   and (s.phase<>'published' or split_part(external_reference,':',3)::uuid<>all(app_private.preach_current(s.id))
    or exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version
     and r.member_id=split_part(external_reference,':',3)::uuid and r.response='declined'));
 if s.phase<>'published' then return;end if;
 foreach m in array app_private.preach_current(s.id) loop
  if exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=m and r.response='declined') then continue;end if;
  select coalesce(string_agg(app_private.preach_name(x),', ' order by app_private.preach_name(x)),'') into names
   from unnest(app_private.preach_current(s.id)) x where x<>m;
  insert into app_private.module_activities(module_id,recipient_member_id,title,context,location_label,begins_at,ends_at,status,external_reference)
  values(app_private.preach_module_id(),m,'Preaching',left(case when names='' then 'Partner needed' else 'With '||names end,300),left(pl.label,140),s.starts_at,s.ends_at,'scheduled','preach:'||s.id||':'||m)
  on conflict (module_id,external_reference) where external_reference is not null do update
   set title=excluded.title,context=excluded.context,location_label=excluded.location_label,begins_at=excluded.begins_at,ends_at=excluded.ends_at,status='scheduled';
 end loop;
end $$;

-- ---- Session helpers ----
create function app_private.preach_session(p jsonb,p_lock boolean default false) returns app_private.preach_sessions language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;begin
 if p_lock then select * into s from app_private.preach_sessions where id=app_private.preach_uuid(p->'id') for update;
 else select * into s from app_private.preach_sessions where id=app_private.preach_uuid(p->'id');end if;
 if s.id is null then raise exception 'PR_DENIED' using errcode='42501';end if;
 return s;
end $$;
create function app_private.preach_expect(s app_private.preach_sessions,p jsonb) returns void language plpgsql set search_path='' as $$
begin if s.version<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;end $$;
-- Accept on behalf of the member who just made or changed the plan (they are taking part).
create function app_private.preach_accept(p_session uuid,p_member uuid) returns void language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;rv integer;begin
 select * into s from app_private.preach_sessions where id=p_session;
 select r.version into rv from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=p_member;
 rv:=coalesce(rv,0)+1;
 delete from app_private.preach_commitments where session_id=s.id and member_id=p_member;
 insert into app_private.preach_commitments values(s.id,s.version,p_member,tstzrange(s.starts_at,s.ends_at,'[)'));
 insert into app_private.preach_responses values(s.id,s.version,p_member,'accepted',rv)
  on conflict(session_id,session_version,member_id) do update set response='accepted',version=excluded.version;
 insert into app_private.preach_response_history values(s.id,s.version,p_member,'accepted',rv,clock_timestamp());
end $$;
-- Writes a new version of a session (time, place, people) and its participants.
create function app_private.preach_write_version(p_session uuid,p_version integer,p_during tstzrange,p_place uuid,p_ids uuid[],p_author uuid,p_reason text) returns void language plpgsql set search_path='' as $$
declare m uuid;begin
 insert into app_private.preach_revisions values(p_session,p_version,lower(p_during),upper(p_during),p_place,p_author,coalesce(p_reason,''),clock_timestamp());
 foreach m in array p_ids loop
  insert into app_private.preach_participants values(p_session,p_version,m,(app_private.preach_placement(m)).group_id);
 end loop;
end $$;
create function app_private.preach_place_ok(p_place uuid) returns void language plpgsql set search_path='' as $$
begin if not exists(select 1 from app_private.preach_places where id=p_place and active) then raise exception 'PR_UNAVAILABLE' using errcode='22023';end if;end $$;
create function app_private.preach_no_overlap(p_ids uuid[],p_during tstzrange,p_session uuid) returns void language plpgsql set search_path='' as $$
begin
 if exists(select 1 from app_private.preach_commitments c where c.member_id=any(p_ids) and c.session_id is distinct from p_session and c.during && p_during) then
  raise exception 'PR_OVERLAP' using errcode='23P01';end if;
end $$;

-- ---- Actions. Each handler checks keys and authority first and returns null when p_check; then it writes. ----
create function app_private.preach_act_availability_save(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare target uuid;av app_private.preach_availability;ranges jsonb;v integer;method text;reason text:='';begin
 perform app_private.preach_keys(p,array['expected','ranges'],array['memberId','method','reason']);
 target:=case when p ? 'memberId' then app_private.preach_uuid(p->'memberId') else a end;
 if target<>a then
  -- A leader records it for someone who told them in person (pr-f02), with how and why.
  if not app_private.preach_leads_member(a,target) then raise exception 'PR_DENIED' using errcode='42501';end if;
  if jsonb_typeof(p->'method')<>'string' or p->>'method' not in ('in-person','phone','message','other') then raise exception 'PR_INVALID' using errcode='22023';end if;
  method:=p->>'method';reason:=app_private.preach_words(p->'reason',300,true);
 elsif p ? 'method' or p ? 'reason' then raise exception 'PR_INVALID' using errcode='22023';
 end if;
 if (app_private.preach_placement(target)).id is null then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 ranges:=app_private.preach_check_ranges(p->'ranges');
 select * into av from app_private.preach_availability where member_id=target for update;
 if coalesce(av.version,0)<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;
 v:=coalesce(av.version,0)+1;
 insert into app_private.preach_availability values(target,v,ranges,a,method,reason,clock_timestamp())
  on conflict(member_id) do update set version=excluded.version,ranges=excluded.ranges,entered_by=excluded.entered_by,method=excluded.method,reason=excluded.reason,saved_at=excluded.saved_at;
 insert into app_private.preach_availability_history values(target,v,ranges,a,method,reason,clock_timestamp());
 if target<>a then perform app_private.preach_notice(target,'preach:availability:'||target||':'||v,false);end if;
 return jsonb_build_object('id',target,'version',v);
end $$;

create function app_private.preach_act_session_create(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare ids uuid[];during tstzrange;place uuid;id uuid:=gen_random_uuid();self boolean;needs boolean:=false;m uuid;l uuid;begin
 perform app_private.preach_keys(p,array['date','from','to','placeId','participants'],array['needsPartner']);
 if p ? 'needsPartner' then
  if jsonb_typeof(p->'needsPartner')<>'boolean' then raise exception 'PR_INVALID' using errcode='22023';end if;
  needs:=(p->>'needsPartner')::boolean;
 end if;
 ids:=app_private.preach_members(p->'participants');self:=a=any(ids);
 -- One person alone only as "partner needed", posted by that person (pr-f05).
 if cardinality(ids)=1 and not(needs and self) then raise exception 'PR_INVALID' using errcode='22023';end if;
 if needs and not self then raise exception 'PR_INVALID' using errcode='22023';end if;
 if not self and exists(select 1 from unnest(ids) x where not app_private.preach_leads_member(a,x)) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if self and (app_private.preach_placement(a)).id is null then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 during:=app_private.preach_range(app_private.preach_day(p->'date'),p->'from',p->'to');place:=app_private.preach_uuid(p->'placeId');
 if lower(during)<=clock_timestamp() then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 perform app_private.preach_place_ok(place);
 perform app_private.preach_no_overlap(ids,during,null);
 -- pr-d05 b: a member's own plan is official at once; a leader's plan for others starts as a proposal to publish.
 insert into app_private.preach_sessions(id,version,starts_at,ends_at,place_id,phase,origin,needs_partner,creator_id)
  values(id,1,lower(during),upper(during),place,case when self then 'published' else 'proposal' end,case when self then 'member' else 'leader' end,needs,a);
 perform app_private.preach_write_version(id,1,during,place,ids,a,'');
 if self then
  perform app_private.preach_accept(id,a);
  foreach m in array ids loop
   if m<>a then perform app_private.preach_notice(m,'preach:ask:'||id||':1:'||m,true);end if;
   -- pr-d11 a: a notice to the leaders of every participant for each new member plan.
   for l in select app_private.preach_leaders_of(m) loop
    if not(l=any(ids)) then perform app_private.preach_notice(l,'preach:review:'||id||':'||l,true);end if;
   end loop;
  end loop;
  perform app_private.preach_sync_activities(id);
 end if;
 return jsonb_build_object('id',id,'version',1);
end $$;

create function app_private.preach_act_session_revise(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare before uuid[];s app_private.preach_sessions;r app_private.preach_revisions;ids uuid[];during tstzrange;place uuid;full_edit boolean;v integer;m uuid;reason text;begin
 perform app_private.preach_keys(p,array['id','expected','date','from','to','placeId','participants'],array['reason']);
 s:=app_private.preach_session(p,not p_check);
 full_edit:=app_private.preach_leads_session(a,s.id) or (s.creator_id=a and app_private.preach_in_session(a,s.id));
 if not full_edit and not app_private.preach_in_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 ids:=app_private.preach_members(p->'participants');
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase in ('cancelled','rejected') or s.report_version>0 or s.starts_at<=clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 during:=app_private.preach_range(app_private.preach_day(p->'date'),p->'from',p->'to');place:=app_private.preach_uuid(p->'placeId');
 select * into r from app_private.preach_revisions where session_id=s.id and version=s.version;
 reason:=case when p ? 'reason' then app_private.preach_words(p->'reason',600,false) else '' end;
 if not full_edit then
  -- Either partner may change the place, with a reason; the time and people stay (pr-f10).
  if during<>tstzrange(r.starts_at,r.ends_at,'[)') or ids<>app_private.preach_current(s.id) or place=s.place_id then raise exception 'PR_DENIED' using errcode='42501';end if;
  if reason='' then raise exception 'PR_INVALID' using errcode='22023';end if;
 end if;
 if cardinality(ids)=1 and not(s.needs_partner and ids=array[s.creator_id]) then raise exception 'PR_INVALID' using errcode='22023';end if;
 -- A leader who is not in the session may keep everyone already in it; anyone newly added must be someone they lead.
 if not(a=any(ids)) and exists(select 1 from unnest(ids) x where not app_private.preach_leads_member(a,x) and not(x=any(app_private.preach_current(s.id)))) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if lower(during)<=clock_timestamp() then raise exception 'PR_INVALID_TIME' using errcode='22007';end if;
 perform app_private.preach_place_ok(place);
 perform app_private.preach_no_overlap(ids,during,s.id);
 before:=app_private.preach_current(s.id);
 v:=s.version+1;
 -- A new version needs a new review: approval of the earlier details does not carry over.
 update app_private.preach_sessions set version=v,starts_at=lower(during),ends_at=upper(during),place_id=place,
  needs_partner=s.needs_partner and cardinality(ids)=1,reviewed_at=null,reviewed_by=null,updated_at=clock_timestamp() where id=s.id;
 -- Remaining partners keep their old commitment as a hold until they answer the new version.
 delete from app_private.preach_commitments where session_id=s.id and not(member_id=any(ids));
 perform app_private.preach_write_version(s.id,v,during,place,ids,a,reason);
 if s.phase='published' and a=any(ids) then perform app_private.preach_accept(s.id,a);end if;
 if s.phase='published' then
  foreach m in array ids loop
   if m<>a then perform app_private.preach_notice(m,'preach:change:'||s.id||':'||v||':'||m,true);end if;
  end loop;
  -- Someone taken off the session is told, so they know not to go.
  foreach m in array before loop
   if m<>a and not(m=any(ids)) then perform app_private.preach_notice(m,'preach:removed:'||s.id||':'||v||':'||m,false);end if;
  end loop;
 end if;
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',v);
end $$;

create function app_private.preach_act_session_publish(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;m uuid;begin
 perform app_private.preach_keys(p,array['id','expected']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_leads_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase<>'proposal' or s.starts_at<=clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 perform app_private.preach_place_ok(s.place_id);
 if exists(select 1 from unnest(app_private.preach_current(s.id)) x where (app_private.preach_placement(x)).id is null) then raise exception 'PR_PARTNER' using errcode='42501';end if;
 update app_private.preach_sessions set phase='published',reviewed_at=clock_timestamp(),reviewed_by=a,updated_at=clock_timestamp() where id=s.id;
 foreach m in array app_private.preach_current(s.id) loop
  perform app_private.preach_notice(m,'preach:ask:'||s.id||':'||s.version||':'||m,true);
 end loop;
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;

create function app_private.preach_act_session_respond(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;rv integer;begin
 perform app_private.preach_keys(p,array['id','expected','expectedResponse','response']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_in_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase<>'published' or s.ends_at<=clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 if jsonb_typeof(p->'response')<>'string' or p->>'response' not in ('accepted','declined') then raise exception 'PR_INVALID' using errcode='22023';end if;
 select r.version into rv from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=a;
 if coalesce(rv,0)<>app_private.preach_natural(p->'expectedResponse') then raise exception 'PR_STALE_RESPONSE' using errcode='40001';end if;
 rv:=coalesce(rv,0)+1;
 delete from app_private.preach_commitments where session_id=s.id and member_id=a;
 if p->>'response'='accepted' then
  insert into app_private.preach_commitments values(s.id,s.version,a,tstzrange(s.starts_at,s.ends_at,'[)'));
 elsif s.creator_id<>a then
  perform app_private.preach_notice(s.creator_id,'preach:declined:'||s.id||':'||s.version||':'||a,true);
 end if;
 insert into app_private.preach_responses values(s.id,s.version,a,p->>'response',rv)
  on conflict(session_id,session_version,member_id) do update set response=excluded.response,version=excluded.version;
 insert into app_private.preach_response_history values(s.id,s.version,a,p->>'response',rv,clock_timestamp());
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;

create function app_private.preach_act_session_cancel(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;m uuid;begin
 perform app_private.preach_keys(p,array['id','expected']);
 s:=app_private.preach_session(p,not p_check);
 if not(app_private.preach_leads_session(a,s.id) or (s.creator_id=a and app_private.preach_in_session(a,s.id))) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase in ('cancelled','rejected') or s.report_version>0 or s.starts_at<=clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 update app_private.preach_sessions set phase='cancelled',updated_at=clock_timestamp() where id=s.id;
 delete from app_private.preach_commitments where session_id=s.id;
 if s.phase='published' then
  foreach m in array app_private.preach_current(s.id) loop
   if m<>a then perform app_private.preach_notice(m,'preach:cancelled:'||s.id||':'||m,false);end if;
  end loop;
 end if;
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;

-- Leaders review a member's plan after it is official (pr-d05 b): looks good, or reject with a reason.
create function app_private.preach_act_session_review(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;begin
 perform app_private.preach_keys(p,array['id','expected']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_leads_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase<>'published' then raise exception 'PR_CLOSED' using errcode='55000';end if;
 update app_private.preach_sessions set reviewed_at=clock_timestamp(),reviewed_by=a where id=s.id;
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;
create function app_private.preach_act_session_reject(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;m uuid;reason text;begin
 perform app_private.preach_keys(p,array['id','expected','reason']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_leads_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 reason:=app_private.preach_words(p->'reason',600,true);
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase not in ('published','proposal') or s.report_version>0 or s.starts_at<=clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 update app_private.preach_sessions set phase='rejected',reject_reason=reason,reviewed_at=clock_timestamp(),reviewed_by=a,updated_at=clock_timestamp() where id=s.id;
 delete from app_private.preach_commitments where session_id=s.id;
 foreach m in array app_private.preach_current(s.id) loop
  if m<>a then perform app_private.preach_notice(m,'preach:rejected:'||s.id||':'||m,true);end if;
 end loop;
 perform app_private.preach_sync_activities(s.id);
 return jsonb_build_object('id',s.id,'version',s.version);
end $$;

-- One shared result. Any partner who accepted the current version may record it once the session has ended,
-- whether or not the other partner answered (the gap found in Gospel Planning on 2026-12-18).
create function app_private.preach_act_report_save(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare s app_private.preach_sessions;v integer;begin
 perform app_private.preach_keys(p,array['id','expected','expectedReport','outcome','note'],array['reason']);
 s:=app_private.preach_session(p,not p_check);
 if not app_private.preach_in_session(a,s.id) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 perform app_private.preach_expect(s,p);
 if s.phase<>'published' or s.ends_at>clock_timestamp() then raise exception 'PR_CLOSED' using errcode='55000';end if;
 if not exists(select 1 from app_private.preach_responses r where r.session_id=s.id and r.session_version=s.version and r.member_id=a and r.response='accepted') then
  raise exception 'PR_DENIED' using errcode='42501';end if;
 if s.report_version<>app_private.preach_natural(p->'expectedReport') then raise exception 'PR_STALE_REPORT' using errcode='40001';end if;
 if jsonb_typeof(p->'outcome')<>'string' or p->>'outcome' not in ('completed','not-held') then raise exception 'PR_INVALID' using errcode='22023';end if;
 v:=s.report_version+1;
 insert into app_private.preach_reports(session_id,version,session_version,author_id,outcome,note,correction_reason)
  values(s.id,v,s.version,a,p->>'outcome',app_private.preach_words(p->'note',1200,false),
   case when v=1 then (case when p ? 'reason' then app_private.preach_words(p->'reason',600,false) else '' end) else app_private.preach_words(p->'reason',600,true) end);
 update app_private.preach_sessions set report_version=v,updated_at=clock_timestamp() where id=s.id;
 return jsonb_build_object('id',s.id,'version',v);
end $$;

-- Places: managers only (places are shared by every group).
create function app_private.preach_place_fields(p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare label text:=app_private.preach_words(p->'label',120,true);kind text;lim integer;begin
 if length(label)<2 then raise exception 'PR_INVALID' using errcode='22023';end if;
 if jsonb_typeof(p->'kind')<>'string' or p->>'kind' not in ('campus','strip','community','other') then raise exception 'PR_INVALID' using errcode='22023';end if;
 kind:=p->>'kind';
 if p->'teamLimit' is null or p->'teamLimit'='null'::jsonb then lim:=null;
 else lim:=app_private.preach_natural(p->'teamLimit');if lim not between 1 and 20 then raise exception 'PR_INVALID' using errcode='22023';end if;end if;
 return jsonb_build_object('label',label,'region',app_private.preach_words(p->'region',60,false),'area',app_private.preach_words(p->'area',80,false),
  'address',app_private.preach_words(p->'address',200,false),'kind',kind,'teamLimit',lim);
end $$;
create function app_private.preach_act_place_add(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare f jsonb;id uuid:=gen_random_uuid();begin
 perform app_private.preach_keys(p,array['label','region','area','address','kind','teamLimit']);
 if not app_private.preach_manager(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 f:=app_private.preach_place_fields(p);
 if exists(select 1 from app_private.preach_places where active and lower(btrim(label))=lower(f->>'label')) then raise exception 'PR_DUPLICATE' using errcode='23505';end if;
 insert into app_private.preach_places(id,label,region,area,address,kind,team_limit,created_by)
  values(id,f->>'label',f->>'region',f->>'area',f->>'address',f->>'kind',(f->>'teamLimit')::integer,a);
 return jsonb_build_object('id',id,'version',1);
end $$;
create function app_private.preach_act_place_edit(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare f jsonb;pl app_private.preach_places;begin
 perform app_private.preach_keys(p,array['id','expected','label','region','area','address','kind','teamLimit']);
 if not app_private.preach_manager(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 select * into pl from app_private.preach_places where id=app_private.preach_uuid(p->'id') for update;
 if pl.id is null or not pl.active or pl.version<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;
 f:=app_private.preach_place_fields(p);
 if exists(select 1 from app_private.preach_places where active and id<>pl.id and lower(btrim(label))=lower(f->>'label')) then raise exception 'PR_DUPLICATE' using errcode='23505';end if;
 update app_private.preach_places set label=f->>'label',region=f->>'region',area=f->>'area',address=f->>'address',kind=f->>'kind',
  team_limit=(f->>'teamLimit')::integer,version=pl.version+1,updated_at=clock_timestamp() where id=pl.id;
 return jsonb_build_object('id',pl.id,'version',pl.version+1);
end $$;
create function app_private.preach_act_place_retire(a uuid,p jsonb,p_check boolean) returns jsonb language plpgsql set search_path='' as $$
declare pl app_private.preach_places;begin
 perform app_private.preach_keys(p,array['id','expected']);
 if not app_private.preach_manager(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_check then return null;end if;
 select * into pl from app_private.preach_places where id=app_private.preach_uuid(p->'id') for update;
 if pl.id is null or not pl.active or pl.version<>app_private.preach_natural(p->'expected') then raise exception 'PR_STALE' using errcode='40001';end if;
 update app_private.preach_places set active=false,version=pl.version+1,updated_at=clock_timestamp() where id=pl.id;
 return jsonb_build_object('id',pl.id,'version',pl.version+1);
end $$;

insert into app_private.preach_actions values
 ('availability.save','preach_act_availability_save'),('session.create','preach_act_session_create'),('session.revise','preach_act_session_revise'),
 ('session.publish','preach_act_session_publish'),('session.respond','preach_act_session_respond'),('session.cancel','preach_act_session_cancel'),
 ('session.review','preach_act_session_review'),('session.reject','preach_act_session_reject'),('report.save','preach_act_report_save'),
 ('place.add','preach_act_place_add'),('place.edit','preach_act_place_edit'),('place.retire','preach_act_place_retire');

-- ---- The single trusted write path ----
create function app_private.preach_command(p_action text,p jsonb,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid;handler text;rc app_private.preach_receipts;digest text;result jsonb;begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'PR_ISOLATION_REQUIRED' using errcode='25001';end if;
 perform pg_advisory_xact_lock(741085);
 a:=app_private.current_member_id();
 if a is null or not app_private.preach_access(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_action is null or p_request_id is null then raise exception 'PR_INVALID' using errcode='22023';end if;
 select x.handler into handler from app_private.preach_actions x where x.action=p_action;
 if handler is null then raise exception 'PR_INVALID' using errcode='22023';end if;
 -- Authority first, even for a retry: a receipt is served only to someone still allowed to act.
 execute format('select app_private.%I($1,$2,true)',handler) using a,p;
 digest:=encode(sha256(convert_to(p_action||':'||p::text,'UTF8')),'hex');
 select * into rc from app_private.preach_receipts where actor_id=a and request_id=p_request_id;
 if rc.actor_id is not null then
  if rc.action<>p_action or rc.payload_digest<>digest then raise exception 'PR_RETRY_CONFLICT' using errcode='22023';end if;
  return rc.result||jsonb_build_object('replayed',true);
 end if;
 execute format('select app_private.%I($1,$2,false)',handler) into result using a,p;
 result:=jsonb_build_object('id',result->'id','version',result->'version','replayed',false);
 insert into app_private.preach_receipts values(a,p_request_id,p_action,digest,(result->>'id')::uuid,result,clock_timestamp());
 insert into app_private.preach_audit(actor_id,action,resource_id,version) values(a,p_action,(result->>'id')::uuid,(result->>'version')::integer);
 return result;
end $$;

-- ---- Reading ----
create function app_private.preach_place_json(pl app_private.preach_places) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',pl.id,'version',pl.version,'label',pl.label,'region',pl.region,'area',pl.area,'address',pl.address,
  'kind',pl.kind,'teamLimit',pl.team_limit,'active',pl.active) $$;
-- Full detail: for partners and for leaders of a partner.
create function app_private.preach_session_json(a uuid,s app_private.preach_sessions) returns jsonb language sql stable set search_path='' as $$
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
     'free',case when p.member_id=a or app_private.preach_leads_member(a,p.member_id) then app_private.preach_free(p.member_id,s.starts_at,s.ends_at) end)
    order by p.member_id=a desc,app_private.preach_name(p.member_id))
   from app_private.preach_participants p
   left join app_private.preach_responses r on r.session_id=p.session_id and r.session_version=p.session_version and r.member_id=p.member_id
   where p.session_id=s.id and p.session_version=s.version),
  'report',(select jsonb_build_object('version',rp.version,'outcome',rp.outcome,'note',rp.note,'counts',rp.counts,'recordedAt',rp.recorded_at,
     'author',app_private.preach_name(rp.author_id),'authorSelf',rp.author_id=a,'corrected',rp.version>1)
   from app_private.preach_reports rp where rp.session_id=s.id and rp.version=s.report_version)) $$;
-- The group schedule: published sessions only, names, time and place. No answers, notes or availability.
create function app_private.preach_schedule_json(a uuid,s app_private.preach_sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'start',s.starts_at,'end',s.ends_at,'needsPartner',s.needs_partner,'mine',app_private.preach_in_session(a,s.id),
  'place',(select jsonb_build_object('id',pl.id,'label',pl.label,'region',pl.region) from app_private.preach_places pl where pl.id=s.place_id),
  'names',(select jsonb_agg(app_private.preach_name(x) order by app_private.preach_name(x)) from unnest(app_private.preach_current(s.id)) x)) $$;

create function app_private.preach_workspace(p_week date) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid;ap public.member_placements;mgr boolean;led uuid[];result jsonb;wk_start timestamptz;wk_end timestamptz;begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'PR_ISOLATION_REQUIRED' using errcode='25001';end if;
 a:=app_private.current_member_id();
 if a is null or not app_private.preach_access(a) then raise exception 'PR_DENIED' using errcode='42501';end if;
 if p_week is null or extract(isodow from p_week)<>1 or p_week<app_private.preach_today()-400 or p_week>app_private.preach_today()+400 then
  raise exception 'PR_INVALID' using errcode='22023';end if;
 ap:=app_private.preach_placement(a);mgr:=app_private.preach_manager(a);
 wk_start:=p_week::timestamp at time zone 'America/Los_Angeles';wk_end:=(p_week+7)::timestamp at time zone 'America/Los_Angeles';
 -- Members this person leads (group leader of their group or unit leader of their unit).
 select coalesce(array_agg(m.id order by m.display_name,m.id),'{}') into led from public.members m where app_private.preach_leads_member(a,m.id);
 select jsonb_build_object(
  'week',p_week,'today',app_private.preach_today(),'now',clock_timestamp(),
  'me',jsonb_build_object('id',a,'name',(select display_name from public.members where id=a),'placed',ap.id is not null,
   'groupId',ap.group_id,'groupName',(select name from public.church_groups where id=ap.group_id),
   'leader',cardinality(led)>0,'manager',mgr),
  'places',coalesce((select jsonb_agg(app_private.preach_place_json(pl) order by pl.region,pl.label,pl.id) from app_private.preach_places pl where pl.active),'[]'::jsonb),
  -- Partners from any group (pr-d04 c): a name only, no placement or availability.
  'members',case when ap.id is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,'self',m.id=a) order by m.display_name,m.id)
   from public.members m where m.status='active' and (app_private.preach_placement(m.id)).id is not null),'[]'::jsonb) end,
  -- Members this person leads, with their availability (leaders may see and enter it, with how and why).
  'led',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',app_private.preach_name(x.id),
    'availability',coalesce((select jsonb_build_object('version',v.version,'ranges',coalesce((select jsonb_agg(r) from jsonb_array_elements(v.ranges) r
      where r->>'kind'<>'date' or (r->>'date')::date>=app_private.preach_today()),'[]'::jsonb)) from app_private.preach_availability v where v.member_id=x.id),
     jsonb_build_object('version',0,'ranges','[]'::jsonb)))) from unnest(led) x(id)),'[]'::jsonb),
  'availability',coalesce((select jsonb_build_object('version',x.version,'ranges',coalesce((select jsonb_agg(r) from jsonb_array_elements(x.ranges) r
     where r->>'kind'<>'date' or (r->>'date')::date>=app_private.preach_today()),'[]'::jsonb),'savedAt',x.saved_at,
    'enteredBy',case when x.entered_by=a then null else app_private.preach_name(x.entered_by) end)
   from app_private.preach_availability x where x.member_id=a),jsonb_build_object('version',0,'ranges','[]'::jsonb,'savedAt',null,'enteredBy',null)),
  'mine',coalesce((select jsonb_agg(app_private.preach_session_json(a,s) order by s.starts_at,s.id) from (
    select s.* from app_private.preach_sessions s where app_private.preach_in_session(a,s.id) and (
     (s.starts_at>=wk_start and s.starts_at<wk_end) or (s.ends_at>=now()-interval '14 days' and s.starts_at<now()+interval '42 days'))
    order by s.starts_at,s.id limit 200) s),'[]'::jsonb),
  'schedule',case when ap.id is null then '[]'::jsonb else coalesce((select jsonb_agg(app_private.preach_schedule_json(a,s) order by s.starts_at,s.id) from (
    select s.* from app_private.preach_sessions s where s.phase='published' and s.starts_at>=wk_start and s.starts_at<wk_end
     and exists(select 1 from unnest(app_private.preach_current(s.id)) x where (app_private.preach_placement(x)).group_id=ap.group_id)
    order by s.starts_at,s.id limit 300) s),'[]'::jsonb) end,
  -- Teams at each place, every group, next 60 days: place and time only, for the "expected to be full" warning.
  'placeLoad',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'start',s.starts_at,'end',s.ends_at,'place',jsonb_build_object('id',s.place_id)) order by s.starts_at)
   from app_private.preach_sessions s join app_private.preach_places pl on pl.id=s.place_id and pl.team_limit is not null
   where s.phase='published' and s.ends_at>now() and s.starts_at<now()+interval '60 days'),'[]'::jsonb),
  'review',case when cardinality(led)=0 then null else coalesce((select jsonb_agg(app_private.preach_session_json(a,s) order by s.starts_at,s.id) from (
    select s.* from app_private.preach_sessions s where s.phase in ('proposal','published') and app_private.preach_current(s.id)&&led
     and ((s.starts_at>=wk_start and s.starts_at<wk_end) or (s.ends_at>=now() and s.starts_at<now()+interval '28 days'))
    order by s.starts_at,s.id limit 300) s),'[]'::jsonb) end,
  'manage',case when mgr then jsonb_build_object(
   'places',coalesce((select jsonb_agg(app_private.preach_place_json(pl) order by pl.active desc,pl.region,pl.label,pl.id) from app_private.preach_places pl),'[]'::jsonb)) end
 ) into result;
 return result;
end $$;

create function public.preaching_workspace(p_week date) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.preach_workspace(p_week) $$;
create function public.preaching_command(p_action text,p_payload jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.preach_command(p_action,p_payload,p_request_id) $$;

do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and p.proname like 'preach\_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.sig);
 end loop;
end $$;
revoke all on function public.preaching_workspace(date),public.preaching_command(text,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.preach_workspace(date),app_private.preach_command(text,jsonb,uuid),
 public.preaching_workspace(date),public.preaching_command(text,jsonb,uuid) to authenticated;

notify pgrst,'reload schema';
commit;
