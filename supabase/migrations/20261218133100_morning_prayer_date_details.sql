-- Morning Prayer: event, reading and PWP week on the page (2026-12-18).
-- Each date may carry an event label, the day's reading (reference, chapter title and a watv.org link),
-- and each PWP week its first and last day, so Home opens on the current week. Entered by coordinators
-- (dates) and reading editors (PWP weeks), or by the reviewed import. No data is seeded.
begin;
-- Only https links on watv.org or one of its subdomains.
create or replace function mpg_private.valid_reading_url(p_url text) returns boolean language sql immutable set search_path='' as $$
 select p_url is not null and length(p_url)<=300
  and p_url ~ '^https://([a-z0-9-]+[.])*watv[.]org(/[A-Za-z0-9._~%!$&''()*+,;=:@/?#-]*)?$'
$$;
alter table mpg_private.occurrences add column if not exists event_label text,
 add column if not exists reading_ref text,add column if not exists reading_title text,add column if not exists reading_url text;
alter table mpg_private.materials add column if not exists starts_on date,add column if not exists ends_on date;
do $c$ begin
 if not exists(select 1 from pg_constraint where conname='mpg_date_details_shape') then
  alter table mpg_private.occurrences add constraint mpg_date_details_shape check(
   (event_label is null or length(btrim(event_label)) between 1 and 80)
   and (reading_ref is null or length(btrim(reading_ref)) between 1 and 120)
   and (reading_title is null or length(btrim(reading_title)) between 1 and 120)
   and (reading_url is null or mpg_private.valid_reading_url(reading_url)));
 end if;
 if not exists(select 1 from pg_constraint where conname='mpg_pwp_week_dates') then
  alter table mpg_private.materials add constraint mpg_pwp_week_dates check(
   (starts_on is null and ends_on is null) or (kind='pwp' and starts_on is not null and ends_on is not null
    and ends_on>=starts_on and ends_on-starts_on<=13));
 end if;
end $c$;

-- Date details (coordinators) and PWP week dates (reading editors). Same lock, receipts and audit as
-- every other write. Changing details does not change the date's revision, so hosting requests stay valid.
create or replace function mpg_private.details_command(p_expected bigint,p_key uuid,p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid;s mpg_private.series;rec mpg_private.command_receipts;fp text;response jsonb;act text;cap text;
 v_event text;v_ref text;v_title text;v_url text;f text;v_start date;v_end date;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();act:=p_action->>'type';
 cap:=case act when 'date_details' then 'manage_schedule' when 'pwp_dates' then 'edit_materials' end;
 if sid is null or cap is null or not mpg_private.allowed(sid,'view_schedule',actor) or not mpg_private.allowed(sid,cap,actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_key is null or p_expected is null or p_expected<1 then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 select * into s from mpg_private.series where id=sid for update;
 if app_private.current_member_id() is distinct from actor or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,cap,actor) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fp:=md5(jsonb_build_object('expected',p_expected,'action',p_action)::text);
 select * into rec from mpg_private.command_receipts where series_id=sid and actor_id=actor and command_key=p_key;
 if rec.command_key is not null then
  if rec.fingerprint<>fp then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;return rec.result;end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;
 if act='date_details' then
  perform mpg_private.check_fields(p_action,array['type','occurrenceId','eventLabel','readingRef','readingTitle','readingUrl']);
  foreach f in array array['eventLabel','readingRef','readingTitle','readingUrl'] loop
   if not p_action ? f or jsonb_typeof(p_action->f) is distinct from 'string' or p_action->>f ~ '[[:cntrl:]]'
    then raise exception 'INVALID_DETAILS' using errcode='22023';end if;
  end loop;
  v_event:=nullif(btrim(p_action->>'eventLabel'),'');v_ref:=nullif(btrim(p_action->>'readingRef'),'');
  v_title:=nullif(btrim(p_action->>'readingTitle'),'');v_url:=nullif(btrim(p_action->>'readingUrl'),'');
  if length(v_event)>80 or length(v_ref)>120 or length(v_title)>120 then raise exception 'INVALID_DETAILS' using errcode='22023';end if;
  if v_url is not null and not mpg_private.valid_reading_url(v_url) then raise exception 'INVALID_READING_LINK' using errcode='22023';end if;
  update mpg_private.occurrences set event_label=v_event,reading_ref=v_ref,reading_title=v_title,reading_url=v_url,origin='app'
   where id=(p_action->>'occurrenceId')::uuid and series_id=sid;
  if not found then raise exception 'NOT_FOUND' using errcode='42501';end if;
 else
  perform mpg_private.check_fields(p_action,array['type','key','startsOn','endsOn']);
  if coalesce(p_action->>'startsOn','')!~'^\d{4}-\d{2}-\d{2}$' or coalesce(p_action->>'endsOn','')!~'^\d{4}-\d{2}-\d{2}$'
   then raise exception 'INVALID_DATES' using errcode='22023';end if;
  v_start:=(p_action->>'startsOn')::date;v_end:=(p_action->>'endsOn')::date;
  if v_end<v_start or v_end-v_start>13 then raise exception 'INVALID_DATES' using errcode='22023';end if;
  update mpg_private.materials set starts_on=v_start,ends_on=v_end
   where series_id=sid and material_key=p_action->>'key' and kind='pwp';
  if not found then raise exception 'NOT_FOUND' using errcode='42501';end if;
 end if;
 update mpg_private.series set version=version+1 where id=sid;
 insert into mpg_private.audit_events(series_id,actor_id,action,version) values(sid,actor,act,s.version+1);
 response:=jsonb_build_object('action',act,'version',s.version+1);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result) values(sid,actor,p_key,fp,response);
 return response;
end $$;
revoke all on function mpg_private.details_command(bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function mpg_private.details_command(bigint,uuid,jsonb) to authenticated;
create or replace function public.mpg_details_command(p_expected bigint,p_key uuid,p_action jsonb)
returns jsonb language sql security invoker set search_path='' as $$select mpg_private.details_command(p_expected,p_key,p_action)$$;
revoke all on function public.mpg_details_command(bigint,uuid,jsonb) from public,anon;
grant execute on function public.mpg_details_command(bigint,uuid,jsonb) to authenticated;

create or replace function mpg_private.workspace(p_series uuid,p_from date,p_to date)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid;manager boolean;reviewer boolean;result jsonb;
begin
 actor=app_private.current_member_id();
 if not mpg_private.allowed(p_series,'view_schedule',actor)then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>62 then raise exception 'INVALID_RANGE' using errcode='22023';end if;
 reviewer=mpg_private.allowed(p_series,'review_requests',actor);manager=reviewer or mpg_private.allowed(p_series,'manage_schedule',actor);
 result=jsonb_build_object('version',(select version from mpg_private.series where id=p_series),'occurrences',coalesce((select jsonb_agg(jsonb_build_object(
 'id',o.id,'date',o.local_date,'originalDate',o.original_date,'startsAt',o.starts_at,'endsAt',o.ends_at,'timezone',o.timezone,'kind',o.kind,'revision',o.revision,'verified',o.schedule_verified,'isMine',o.host_id=actor,'hostConfirmed',o.host_confirmed,
 'readingKey',o.reading_key,'host',case when o.kind='app_day' then 'No live gathering' when o.kind='cancelled' then 'Cancelled' when o.host_id is null and o.host_label is not null then o.host_label when o.host_id is null then 'Host needed' when o.host_id=actor then 'You'
 else m.display_name end,'hostIsName',o.host_id is null and o.host_label is not null,
 'eventLabel',o.event_label,'readingRef',o.reading_ref,'readingTitle',o.reading_title,'readingUrl',o.reading_url
 )order by o.starts_at)from mpg_private.occurrences o left join public.members m on m.id=o.host_id where o.series_id=p_series and o.local_date between p_from and p_to),'[]'::jsonb),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'occurrenceId',r.occurrence_id,'date',o.local_date,'kind',r.kind,'status',r.status,'revision',r.revision,'isMine',r.member_id=actor,'requester',case when reviewer then m.display_name else 'You' end,'note',coalesce(n.note,''))order by r.created_at desc)
 from mpg_private.host_requests r join mpg_private.occurrences o on o.id=r.occurrence_id join public.members m on m.id=r.member_id left join mpg_private.request_notes n on n.request_id=r.id
 where r.series_id=p_series and (o.local_date between p_from and p_to or (r.status='pending' and o.local_date>=(now() at time zone 'America/Los_Angeles')::date))
 and (r.member_id=actor or reviewer)),'[]'::jsonb));
 if mpg_private.allowed(p_series,'view_materials',actor) then
  result=result||jsonb_build_object('materials',coalesce((select jsonb_agg(jsonb_build_object('key',m.material_key,'kind',m.kind,'revision',v.revision,'body',v.body,'startsOn',m.starts_on,'endsOn',m.ends_on))from mpg_private.materials m join mpg_private.material_publications p on p.material_id=m.id join mpg_private.material_versions v on v.id=p.version_id where m.series_id=p_series),'[]'::jsonb));
 end if;
 return result;
end $$;

create or replace function mpg_private.live_home(p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare sid uuid;actor uuid;result jsonb;caps jsonb;paused jsonb;open_dates jsonb;drafts jsonb;candidates jsonb;
meeting_states jsonb;next_rows jsonb;forward jsonb;catalog jsonb;own_hosting jsonb;
begin
 sid:=mpg_private.live_series();actor:=app_private.current_member_id();
 if sid is null or not mpg_private.allowed(sid,'view_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 result:=mpg_private.workspace(sid,p_from,p_to);
 -- Capabilities come from the same rule every command uses (mpg_private.allowed), so members with
 -- use access see Join and Materials without a grant row, and the owner sees all eight.
 select coalesce(jsonb_agg(c order by c),'[]'::jsonb) into caps
 from unnest(array['edit_materials','join_gathering','manage_schedule','publish_materials',
  'review_requests','view_materials','view_schedule','volunteer_host']) c
 where mpg_private.allowed(sid,c,actor) and (c<>'volunteer_host' or mpg_private.eligible(sid,actor));
 if mpg_private.allowed(sid,'edit_materials',actor) or mpg_private.allowed(sid,'publish_materials',actor) then
  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'key',m.material_key,'kind',m.kind,
    'revision',v.revision,'sourceState',v.source_state,'body',v.body)
      order by v.created_at desc),'[]'::jsonb) into drafts
  from mpg_private.material_versions v join mpg_private.materials m on m.id=v.material_id
  left join mpg_private.material_publications p on p.material_id=m.id
  left join mpg_private.material_versions published on published.id=p.version_id
  where m.series_id=sid and (published.id is null or v.revision>published.revision);
 else drafts:='[]'::jsonb;end if;
 if mpg_private.allowed(sid,'manage_schedule',actor) then
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name,
     'canSignIn',exists(select 1 from app_private.account_links a where a.member_id=m.id and a.enabled and a.technical_enabled))
     order by m.display_name),'[]'::jsonb) into candidates
   from public.members m where mpg_private.can_host(sid,m.id);
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name),'[]'::jsonb) into paused
   from public.members m join mpg_private.host_eligibility h on h.member_id=m.id and h.series_id=sid where not h.enabled;
 else candidates:='[]'::jsonb;paused:='[]'::jsonb;end if;
 -- Reuse the same safe host-name and placement projection across calendar/Home/Me.
 forward:=mpg_private.workspace(sid,(clock_timestamp() at time zone 'America/Los_Angeles')::date,
  (clock_timestamp() at time zone 'America/Los_Angeles')::date+62);
 select coalesce(jsonb_agg(row order by row->>'startsAt'),'[]'::jsonb) into next_rows
 from (select row from jsonb_array_elements(forward->'occurrences') row
  where row->>'kind'='gathering' and (row->>'endsAt')::timestamptz>clock_timestamp()
  order by row->>'startsAt' limit 12) future;
 -- Open, confirmed dates a member may ask to host: this month and next.
 select coalesce(jsonb_agg(row order by row->>'startsAt'),'[]'::jsonb) into open_dates
 from jsonb_array_elements(forward->'occurrences') row
 where row->>'kind'='gathering' and row->>'host'='Host needed' and row->'verified'='true'::jsonb
  and (row->>'startsAt')::timestamptz>clock_timestamp()
  and (row->>'date')::date<(date_trunc('month',(clock_timestamp() at time zone 'America/Los_Angeles')::date)+interval '2 months')::date;
 select coalesce(jsonb_agg(row order by row->>'startsAt'),'[]'::jsonb) into own_hosting
 from jsonb_array_elements(forward->'occurrences') row
 where row->>'kind'='gathering' and row->'isMine'='true'::jsonb
  and (row->>'endsAt')::timestamptz>clock_timestamp();
 select coalesce(jsonb_agg(jsonb_build_object('occurrenceId',o.id,
   'ready',case when mpg_private.allowed(sid,'join_gathering',actor)
    then mpg_private.join_ready(o.id) else false end,
   'configured',case when mpg_private.allowed(sid,'manage_schedule',actor)
    then mpg_private.meeting_secret(o.id) is not null else false end,
   'source',case when not mpg_private.allowed(sid,'manage_schedule',actor) then null
    when exists(select 1 from mpg_private.access_references a where a.occurrence_id=o.id and a.revoked_at is not null) then 'stopped'
    when exists(select 1 from mpg_private.access_references a where a.occurrence_id=o.id and a.vault_secret_id is not null) then 'date'
    else 'series' end
   )),'[]'::jsonb) into meeting_states
 from mpg_private.occurrences o where o.series_id=sid and
  (o.local_date between p_from and p_to or o.id in
   (select (row->>'id')::uuid from jsonb_array_elements(next_rows) row));
 if mpg_private.allowed(sid,'edit_materials',actor) or mpg_private.allowed(sid,'publish_materials',actor) then
  select coalesce(jsonb_agg(jsonb_build_object('key',m.material_key,'kind',m.kind,'startsOn',m.starts_on,'endsOn',m.ends_on,
   'revision',latest.revision,'body',latest.body,'sourceState',latest.source_state,
   'publishedRevision',published.revision) order by m.material_key),'[]'::jsonb) into catalog
  from mpg_private.materials m
  join lateral (select * from mpg_private.material_versions v where v.material_id=m.id
   order by v.revision desc limit 1) latest on true
  left join mpg_private.material_publications p on p.material_id=m.id
  left join mpg_private.material_versions published on published.id=p.version_id
  where m.series_id=sid;
 else catalog:='[]'::jsonb;end if;
 return result||jsonb_build_object(
   'capabilities',caps,'drafts',drafts,'eligibleHosts',candidates,'pausedHosts',paused,'openDates',open_dates,
   'meetingStates',meeting_states,'upcoming',next_rows,'ownHosting',own_hosting,'materialCatalog',catalog,
   'joinWindowMinutes',(select join_window_minutes from mpg_private.series where id=sid),
   'seriesMeeting',case when mpg_private.allowed(sid,'manage_schedule',actor)
    then (select jsonb_build_object('set',meeting_set_at is not null,'setAt',meeting_set_at) from mpg_private.series where id=sid) else null end,
   'timezone','America/Los_Angeles','setupComplete',true);
end $$;
commit;
