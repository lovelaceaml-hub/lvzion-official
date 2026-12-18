-- Worship Duty rebuilt in lvz.app: the one-time import from the duty app (one app plan, thread A1; ov-d01 and wd-d09,
-- a dated exception in AGENTS.md). The move itself is a script (scripts/worship-import.mjs) that reads a backup of the
-- live duty app and matches every name to a member before anything is written; this file only adds the server-side
-- loader it calls with the server key, and nothing runs until someone runs the script with --apply after Anthony's
-- yes for that run. The loader:
--  * adds services (a service at the same start and label is reused) and fills only empty duties, so a second run
--    changes nothing and nothing entered in lvz.app is overwritten;
--  * keeps every past duty as read-only history (the assignment guard lets the loader write a duty for a service that
--    has already started, without the today's-rules checks, and nobody else);
--  * adds upcoming duties through the normal guard (a refused one is reported, never forced), the duties each member
--    takes, defaults, approved pairs, Manual only, weekly away, days away and setlists;
--  * with dryRun (the default) does all of it and then rolls it back, returning the same counts;
--  * records each run without names. Needs 20261218190000 to 20261219001000.
begin;

create table app_private.worship_import_runs (
 id uuid primary key default gen_random_uuid(),
 dry_run boolean not null,
 source_captured_at timestamptz,
 counts jsonb not null,
 refused jsonb not null default '[]'::jsonb,
 ran_at timestamptz not null default clock_timestamp()
);
alter table app_private.worship_import_runs enable row level security;
revoke all on app_private.worship_import_runs from public,anon,authenticated,service_role;

-- Date exceptions from the duty app ("not at Morning on the 9th"), kept by member, day and service time ('*' for the
-- whole day), so they reach a service whether it is in the backup, already in lvz.app, or added in lvz.app later.
create table app_private.worship_import_held_availability (
 member_id uuid not null references public.members on delete cascade,
 day date not null,
 period text not null check (period in ('*','Early Morning','Morning','Afternoon','Evening','Commemoration')),
 available boolean not null,
 primary key(member_id,day,period)
);
alter table app_private.worship_import_held_availability enable row level security;
revoke all on app_private.worship_import_held_availability from public,anon,authenticated,service_role;

-- Which service settings came from a held exception (and with what value), so they can follow the service if it moves.
create table app_private.worship_import_applied (
 member_id uuid not null references public.members on delete cascade,
 service_id uuid not null references app_private.worship_services on delete cascade,
 available boolean not null,
 primary key(member_id,service_id)
);
alter table app_private.worship_import_applied enable row level security;
revoke all on app_private.worship_import_applied from public,anon,authenticated,service_role;

-- Puts the held exceptions for one service's church day on that service: per member the service's own time wins over
-- the whole day. A setting already stored in lvz.app is kept. Returns how many settings were added.
create function app_private.worship_import_apply_held(p_service uuid) returns integer language plpgsql volatile security definer set search_path='' as $$
declare v_n integer;
begin
 with added as (
  insert into app_private.worship_service_availability(member_id,service_id,available)
   select distinct on (h.member_id) h.member_id,s.id,h.available
   from app_private.worship_services s join app_private.worship_import_held_availability h
    on h.day=(s.begins_at at time zone 'America/Los_Angeles')::date and h.period in ('*',s.period)
   where s.id=p_service and s.status<>'cancelled'
   order by h.member_id,(h.period='*')
   on conflict(member_id,service_id) do nothing
   returning member_id,service_id,available)
 insert into app_private.worship_import_applied(member_id,service_id,available) select member_id,service_id,available from added
  on conflict(member_id,service_id) do update set available=excluded.available;
 get diagnostics v_n=row_count;return v_n;
end $$;
revoke all on function app_private.worship_import_apply_held(uuid) from public,anon,authenticated,service_role;

-- A service that moves to another day or time drops the settings it got from the old day's exceptions (unless someone
-- changed one since, which then stays) and takes the new day's.
create function app_private.worship_import_held_on_service() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.begins_at is distinct from new.begins_at or old.period is distinct from new.period) then
  delete from app_private.worship_service_availability a using app_private.worship_import_applied m
   where m.service_id=new.id and a.service_id=new.id and a.member_id=m.member_id and a.available=m.available;
  delete from app_private.worship_import_applied where service_id=new.id;
 end if;
 perform app_private.worship_import_apply_held(new.id);return null;
end $$;
revoke all on function app_private.worship_import_held_on_service() from public,anon,authenticated,service_role;
create trigger worship_import_held_on_service after insert or update of begins_at,period,status on app_private.worship_services
 for each row execute function app_private.worship_import_held_on_service();

-- Past duties written by the loader skip today's rules (the member may have left or the duty changed since).
create or replace function app_private.worship_assignment_guard() returns trigger language plpgsql set search_path='' as $$
 declare s app_private.worship_services;others text[];
 begin
  select * into s from app_private.worship_services where id=new.service_id for update;
  if not found or not app_private.worship_has_duty(s.worship_type,s.period,new.duty_id) then
   if not(coalesce(current_setting('lvz.worship_history_import',true),'')='on' and found and s.begins_at<=clock_timestamp()) then
    raise exception 'Duty does not apply to this service' using errcode='23514';
   end if;
  end if;
  if new.member_id is null then return new;end if;
  if coalesce(current_setting('lvz.worship_history_import',true),'')='on' and s.begins_at<=clock_timestamp() then return new;end if;
  if not app_private.worship_eligible(new.member_id,new.duty_id) then raise exception 'Active, qualified department member required' using errcode='23514';end if;
  if not app_private.worship_available(new.member_id,new.service_id) then raise exception 'Member unavailable for this service' using errcode='23514';end if;
  select coalesce(array_agg(duty_id),'{}'::text[]) into others from app_private.worship_assignments where service_id=new.service_id and member_id=new.member_id and duty_id<>new.duty_id;
  if not app_private.worship_allowed_together(others||array[new.duty_id]) then raise exception 'Conflicting assignment' using errcode='23514';end if;
  return new;
 end
$$;

-- Members the script matches names against: id, name, status and current departments. Server key only.
create function app_private.worship_import_people() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('people',coalesce(jsonb_agg(jsonb_build_object('memberId',m.id,'name',m.display_name,'status',m.status,
  'departments',coalesce((select jsonb_agg(w.department_key order by w.sort_order) from app_private.worship_departments w
   join public.department_memberships dm on dm.department_id=w.department_id and dm.member_id=m.id and dm.ended_at is null),'[]'::jsonb)) order by m.display_name,m.id),'[]'::jsonb))
 from public.members m
$$;

create function app_private.worship_import_duty(p_name text) returns text language sql stable set search_path='' as $$
 select duty_id from app_private.worship_duty_names where lower(name)=lower(btrim(p_name))
$$;
create function app_private.worship_import_department(p_name text) returns text language sql stable set search_path='' as $$
 select department_key from app_private.worship_departments
 where lower(department_key)=lower(btrim(p_name)) or lower(regexp_replace(department_key,'[^A-Za-z0-9]+','-','g'))=lower(btrim(p_name)) limit 1
$$;

-- p: {dryRun, capturedAt, services:[{date,time,label,worship,minutes?,duties:[{duty,memberId|null}]}],
--  takes:[{memberId,duty}], defaults:[{duty,memberId}], pairs:[{a,b}], manualOnly:[{memberId,department}],
--  weeklyAway:[{memberId,period}], daysOff:[{memberId,day}] (the whole day), serviceAvailability:[{memberId,day,label|null,available}]
--  (one service time that day, or null for every service that day; held so it reaches a service added later too; a service's own setting wins over the day's), setlists:[{date,label,worship,songs:[key]}],
--  memberships:[{memberId,department}] (only when the script is asked to place members in departments)}
create function app_private.worship_import_load(p jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_dry boolean;v_owner uuid;v_counts jsonb;v_refused jsonb:='[]'::jsonb;v_item jsonb;v_cell jsonb;v_service app_private.worship_services;v_start timestamptz;
 v_duty text;v_dept text;v_key text;v_n integer;v_past boolean;v_sid uuid;v_before integer;
 c_created int:=0;c_found int:=0;c_past int:=0;c_future int:=0;c_kept int:=0;c_unmatched int:=0;c_refused int:=0;c_takes int:=0;c_defaults int:=0;c_pairs int:=0;
 c_manual int:=0;c_weekly int:=0;c_days int:=0;c_setlists int:=0;c_members int:=0;c_unknown int:=0;c_avail int:=0;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>8388608 then raise exception 'invalid_payload' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p) k where k not in ('dryRun','capturedAt','services','takes','defaults','pairs','manualOnly','weeklyAway','daysOff','serviceAvailability','setlists','memberships')) then raise exception 'invalid_payload' using errcode='22023';end if;
 v_dry:=coalesce((p->>'dryRun')::boolean,true);
 select l.member_id into v_owner from app_private.bootstrap_receipts b join app_private.account_links l on l.auth_user_id=b.auth_user_id;
 perform pg_advisory_xact_lock(741085);
 begin
  perform set_config('lvz.worship_history_import','on',true);
  for v_item in select value from jsonb_array_elements(coalesce(p->'memberships','[]'::jsonb)) loop
   v_dept:=app_private.worship_import_department(v_item->>'department');
   if v_dept is null then c_unknown:=c_unknown+1;continue;end if;
   insert into public.department_memberships(member_id,department_id)
    select (v_item->>'memberId')::uuid,w.department_id from app_private.worship_departments w where w.department_key=v_dept and w.department_id is not null
    on conflict do nothing;
   get diagnostics v_n=row_count;c_members:=c_members+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'takes','[]'::jsonb)) loop
   v_duty:=app_private.worship_import_duty(v_item->>'duty');
   if v_duty is null then c_unknown:=c_unknown+1;continue;end if;
   insert into app_private.worship_qualifications(member_id,duty_id) values((v_item->>'memberId')::uuid,v_duty) on conflict do nothing;
   get diagnostics v_n=row_count;c_takes:=c_takes+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'weeklyAway','[]'::jsonb)) loop
   insert into app_private.worship_weekly_unavailable(member_id,period) values((v_item->>'memberId')::uuid,v_item->>'period') on conflict do nothing;
   get diagnostics v_n=row_count;c_weekly:=c_weekly+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'daysOff','[]'::jsonb)) loop
   insert into app_private.worship_days_off(member_id,day) values((v_item->>'memberId')::uuid,(v_item->>'day')::date) on conflict do nothing;
   get diagnostics v_n=row_count;c_days:=c_days+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'manualOnly','[]'::jsonb)) loop
   v_dept:=app_private.worship_import_department(v_item->>'department');
   if v_dept is null then c_unknown:=c_unknown+1;continue;end if;
   insert into app_private.worship_roster_preferences(member_id,department_key,manual_only) values((v_item->>'memberId')::uuid,v_dept,true)
    on conflict(member_id,department_key) do nothing;
   get diagnostics v_n=row_count;c_manual:=c_manual+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'defaults','[]'::jsonb)) loop
   v_duty:=app_private.worship_import_duty(v_item->>'duty');
   if v_duty is null or v_owner is null then c_unknown:=c_unknown+1;continue;end if;
   insert into app_private.worship_duty_defaults(duty_id,member_id,set_by) values(v_duty,(v_item->>'memberId')::uuid,v_owner) on conflict do nothing;
   get diagnostics v_n=row_count;c_defaults:=c_defaults+v_n;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'pairs','[]'::jsonb)) loop
   v_duty:=app_private.worship_import_duty(v_item->>'a');v_key:=app_private.worship_import_duty(v_item->>'b');
   if v_duty is null or v_key is null or v_duty=v_key or 'opening_prayer' in (v_duty,v_key) or v_owner is null then c_unknown:=c_unknown+1;continue;end if;
   insert into app_private.worship_approved_pairs(duty_a,duty_b,approved_by,reason) values(least(v_duty,v_key),greatest(v_duty,v_key),v_owner,'Approved in the duty app before the move')
    on conflict do nothing;
   get diagnostics v_n=row_count;c_pairs:=c_pairs+v_n;
  end loop;
  -- Date exceptions are held first, so every service on their day gets them: services in this run, services already in
  -- lvz.app (just below) and services added later (the trigger above). A held entry already stored is kept.
  for v_item in select value from jsonb_array_elements(coalesce(p->'serviceAvailability','[]'::jsonb)) loop
   if coalesce(v_item->>'day','')!~'^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(v_item->'available') is distinct from 'boolean'
    or coalesce(v_item->>'label','*') not in ('*','Early Morning','Morning','Afternoon','Evening','Commemoration') then c_unknown:=c_unknown+1;continue;end if;
   insert into app_private.worship_import_held_availability(member_id,day,period,available)
    values((v_item->>'memberId')::uuid,(v_item->>'day')::date,coalesce(v_item->>'label','*'),(v_item->>'available')::boolean) on conflict do nothing;
   get diagnostics v_n=row_count;c_avail:=c_avail+v_n;
  end loop;
  for v_sid in select s.id from app_private.worship_services s
   where (s.begins_at at time zone 'America/Los_Angeles')::date in (select distinct (x->>'day')::date from jsonb_array_elements(coalesce(p->'serviceAvailability','[]'::jsonb)) x
    where coalesce(x->>'day','')~'^\d{4}-\d{2}-\d{2}$') loop
   perform app_private.worship_import_apply_held(v_sid);
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'services','[]'::jsonb)) loop
   if v_item->>'label' not in ('Early Morning','Morning','Afternoon','Evening','Commemoration') or coalesce(v_item->>'date','')!~'^\d{4}-\d{2}-\d{2}$'
    or coalesce(v_item->>'time','')!~'^\d{2}:\d{2}$' or length(btrim(coalesce(v_item->>'worship','')))<2 then
    v_refused:=v_refused||jsonb_build_object('date',v_item->>'date','label',v_item->>'label','reason','service details');c_refused:=c_refused+1;continue;
   end if;
   -- A time that does not exist or repeats in Las Vegas (the clock change) is refused and reported, never shifted.
   begin
    v_start:=app_private.church_local_instant((v_item->>'date')::date,v_item->>'time');
   exception when sqlstate '22023' or sqlstate '22008' or sqlstate '22007' then
    v_refused:=v_refused||jsonb_build_object('date',v_item->>'date','label',v_item->>'label','reason','time');c_refused:=c_refused+1;continue;
   end;
   select * into v_service from app_private.worship_services where begins_at=v_start and period=v_item->>'label' and status<>'cancelled' limit 1;
   if found then c_found:=c_found+1;
   else
    insert into app_private.worship_services(worship_type,period,begins_at,ends_at,status)
     values(btrim(v_item->>'worship'),v_item->>'label',v_start,v_start+make_interval(mins=>least(greatest(coalesce((v_item->>'minutes')::int,120),30),600)),'published')
     returning * into v_service;
    c_created:=c_created+1;
   end if;
   v_past:=v_service.begins_at<=clock_timestamp();
   -- Held date exceptions for this service, before its duties are placed (a new service already got them from the trigger).
   perform app_private.worship_import_apply_held(v_service.id);
   v_before:=c_future;
   for v_cell in select value from jsonb_array_elements(coalesce(v_item->'duties','[]'::jsonb)) loop
    v_duty:=app_private.worship_import_duty(v_cell->>'duty');
    if v_duty is null then c_unknown:=c_unknown+1;continue;end if;
    if v_cell->>'memberId' is null then c_unmatched:=c_unmatched+1;continue;end if;
    if exists(select 1 from app_private.worship_assignments a where a.service_id=v_service.id and a.duty_id=v_duty and a.member_id is not null) then c_kept:=c_kept+1;continue;end if;
    begin
     if v_past then
      insert into app_private.worship_assignments(service_id,duty_id,member_id) values(v_service.id,v_duty,(v_cell->>'memberId')::uuid)
       on conflict(service_id,duty_id) do update set member_id=excluded.member_id,version=app_private.worship_assignments.version+1,updated_at=clock_timestamp();
      c_past:=c_past+1;
     else
      perform app_private.worship_set_assignment(v_owner,v_service.id,v_duty,(v_cell->>'memberId')::uuid);
      c_future:=c_future+1;
     end if;
    exception when others then
     v_refused:=v_refused||jsonb_build_object('date',v_item->>'date','label',v_item->>'label','duty',v_duty,'reason',left(sqlerrm,80));c_refused:=c_refused+1;
    end;
   end loop;
   -- Upcoming duties placed: the service's version moves on, so a Fill, paste or edit prepared before the move is refused.
   if c_future>v_before then update app_private.worship_services set version=version+1 where id=v_service.id;end if;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p->'setlists','[]'::jsonb)) loop
   if coalesce(v_item->>'date','')!~'^\d{4}-\d{2}-\d{2}$' or v_item->>'label' not in ('Early Morning','Morning','Afternoon','Evening','Commemoration')
    or jsonb_typeof(v_item->'songs') is distinct from 'array' or jsonb_array_length(v_item->'songs') not between 1 and 60
    or exists(select 1 from jsonb_array_elements(v_item->'songs') x where jsonb_typeof(x)<>'string' or x#>>'{}'!~'^[a-z0-9][a-z0-9-]{0,119}$') then
    v_refused:=v_refused||jsonb_build_object('date',v_item->>'date','label',v_item->>'label','reason','setlist details');c_refused:=c_refused+1;continue;
   end if;
   v_key:=app_private.worship_setlist_key((v_item->>'date')::date,v_item->>'label');
   -- A list already recorded in lvz.app keeps its songs and order; songs from the backup it lacks are added after them
   -- (like a song editor's record), so a partial record never loses the rest of that service's history.
   if exists(select 1 from app_private.worship_setlists where setlist_key=v_key) then
    insert into app_private.worship_setlist_songs(setlist_key,position,song_key)
     select v_key,(select coalesce(max(position),0) from app_private.worship_setlist_songs where setlist_key=v_key)+row_number() over(order by o),x
     from (select distinct on (x) x,o from jsonb_array_elements_text(v_item->'songs') with ordinality t(x,o) order by x,o) d
     where not exists(select 1 from app_private.worship_setlist_songs e where e.setlist_key=v_key and e.song_key=d.x);
    get diagnostics v_n=row_count;if v_n>0 then c_setlists:=c_setlists+1;end if;
    continue;
   end if;
   insert into app_private.worship_setlists(setlist_key,sung_on,service_label,worship_type,source)
    values(v_key,(v_item->>'date')::date,v_item->>'label',left(coalesce(nullif(btrim(v_item->>'worship'),''),'Worship'),120),'import');
   insert into app_private.worship_setlist_songs(setlist_key,position,song_key)
    select v_key,o,x from (select distinct on (x) x,o from jsonb_array_elements_text(v_item->'songs') with ordinality t(x,o) order by x,o) d order by o;
   c_setlists:=c_setlists+1;
  end loop;
  perform set_config('lvz.worship_history_import','',true);
  v_counts:=jsonb_build_object('servicesCreated',c_created,'servicesFound',c_found,'pastDuties',c_past,'upcomingDuties',c_future,'keptAsIs',c_kept,
   'unmatchedNames',c_unmatched,'refused',c_refused,'unknownNames',c_unknown,'takes',c_takes,'defaults',c_defaults,'pairs',c_pairs,'manualOnly',c_manual,
   'weeklyAway',c_weekly,'daysOff',c_days,'serviceAvailability',c_avail,'setlists',c_setlists,'departmentPlacements',c_members);
  if v_dry then raise exception 'worship_import_dry_run' using errcode='P0001';end if;
 exception when sqlstate 'P0001' then
  if sqlerrm<>'worship_import_dry_run' then raise;end if;
 end;
 perform set_config('lvz.worship_history_import','',true);
 insert into app_private.worship_import_runs(dry_run,source_captured_at,counts,refused)
  values(v_dry,case when coalesce(p->>'capturedAt','')~'^\d{4}-\d{2}-\d{2}T' then (p->>'capturedAt')::timestamptz end,v_counts,v_refused);
 return jsonb_build_object('dryRun',v_dry,'counts',v_counts,'refused',v_refused);
end $$;

-- The side by side check (scripts/worship-compare.mjs): every service in a date range with each duty's member id,
-- for comparing with the duty app day by day until the switch. Server key only; ids, never names.
create function app_private.worship_import_compare(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>400 then raise exception 'invalid_range' using errcode='22023';end if;
 return jsonb_build_object('from',p_from,'to',p_to,
  'names',(select coalesce(jsonb_object_agg(lower(name),duty_id),'{}'::jsonb) from app_private.worship_duty_names),'services',coalesce((select jsonb_agg(jsonb_build_object(
   'date',(s.begins_at at time zone 'America/Los_Angeles')::date,'time',to_char(s.begins_at at time zone 'America/Los_Angeles','HH24:MI'),'label',s.period,'worship',s.worship_type,
   'duties',coalesce((select jsonb_object_agg(a.duty_id,a.member_id) from app_private.worship_assignments a where a.service_id=s.id and a.member_id is not null),'{}'::jsonb)) order by s.begins_at,s.id)
  from app_private.worship_services s where s.status<>'cancelled' and s.begins_at>=(p_from::timestamp at time zone 'America/Los_Angeles') and s.begins_at<((p_to+1)::timestamp at time zone 'America/Los_Angeles')),'[]'::jsonb));
end $$;
create function public.worship_import_compare(p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_import_compare(p_from,p_to)$$;

create function public.worship_import_people() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.worship_import_people()$$;
create function public.worship_import_load(p jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.worship_import_load(p)$$;
revoke all on function app_private.worship_import_compare(date,date),public.worship_import_compare(date,date),app_private.worship_import_people(),app_private.worship_import_load(jsonb),app_private.worship_import_duty(text),app_private.worship_import_department(text),
 public.worship_import_people(),public.worship_import_load(jsonb) from public,anon,authenticated;
grant execute on function app_private.worship_import_compare(date,date),public.worship_import_compare(date,date),app_private.worship_import_people(),app_private.worship_import_load(jsonb),public.worship_import_people(),public.worship_import_load(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
