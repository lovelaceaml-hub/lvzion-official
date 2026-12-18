-- Morning Prayer ready for 2027, step 5: a yearly schedule and PWP import with a review step.
-- A manager loads the year's schedule file in the app, reviews every row (new, unchanged, changed,
-- kept because it was changed in the app, dates in the app that the file leaves out), ticks that it
-- matches the official schedule, then saves it in parts of at most 62 dates. Dates are never deleted.
-- PWP weeks are saved as checked drafts with their days; publishing stays a separate step.
-- No names or dates live in this file: the data comes only from the manager's upload.

-- Host names compare like the old app: spaces collapsed, case ignored, a one-letter title ("B. ") dropped.
create or replace function mpg_private.host_key(p_name text) returns text language sql immutable set search_path='' as $$
 select lower(regexp_replace(btrim(regexp_replace(coalesce(p_name,''),'\s+',' ','g')),'^[A-Za-z][.] ',''))
$$;

-- The plan for each row of an upload: what the date would become and how it compares with the app.
-- Malformed rows stop the whole upload (22023). Shared by the preview and the save.
create or replace function mpg_private.import_plan(p_series uuid,p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb;out jsonb:='[]';v_date date;dates date[]:='{}';o mpg_private.occurrences;host jsonb;
 v_kind text;v_host uuid;v_label text;v_conf boolean;v_match text;v_name text;n int;f text;
 v_event text;v_ref text;v_title text;v_url text;status text;v_moved date;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  perform mpg_private.check_fields(r,array['date','host','eventLabel','readingRef','readingTitle','readingUrl']);
  if coalesce(r->>'date','')!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'INVALID_IMPORT_DATE' using errcode='22023';end if;
  begin v_date:=(r->>'date')::date;exception when others then raise exception 'INVALID_IMPORT_DATE' using errcode='22023';end;
  if to_char(v_date,'YYYY-MM-DD')<>r->>'date' or v_date=any(dates) then raise exception 'INVALID_IMPORT_DATE' using errcode='22023';end if;
  dates:=array_append(dates,v_date);
  foreach f in array array['eventLabel','readingRef','readingTitle','readingUrl'] loop
   if jsonb_typeof(r->f) is distinct from 'string' or r->>f ~ '[[:cntrl:]]' then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  end loop;
  v_event:=nullif(btrim(r->>'eventLabel'),'');v_ref:=nullif(btrim(r->>'readingRef'),'');
  v_title:=nullif(btrim(r->>'readingTitle'),'');v_url:=nullif(btrim(r->>'readingUrl'),'');
  if length(v_event)>80 or length(v_ref)>120 or length(v_title)>120 then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  if v_url is not null and not mpg_private.valid_reading_url(v_url) then raise exception 'INVALID_READING_LINK' using errcode='22023';end if;
  host:=r->'host';
  if jsonb_typeof(host) is distinct from 'object' then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  v_kind:='gathering';v_host:=null;v_label:=null;v_conf:=false;v_match:=null;v_name:=null;v_moved:=null;
  if host->>'kind'='app_day' then perform mpg_private.check_fields(host,array['kind']);v_kind:='app_day';
  elsif host->>'kind'='open' then perform mpg_private.check_fields(host,array['kind']);
  elsif host->>'kind'='name' then
   perform mpg_private.check_fields(host,array['kind','name']);
   v_label:=btrim(regexp_replace(coalesce(host->>'name',''),'\s+',' ','g'));
   if jsonb_typeof(host->'name') is distinct from 'string' or length(v_label) not between 1 and 60 or v_label ~ '[[:cntrl:]]'
    then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
   select count(*) into n from public.members m where m.status='active' and mpg_private.host_key(m.display_name)=mpg_private.host_key(v_label);
   if n=1 then
    select m.id,m.display_name into v_host,v_name from public.members m
     where m.status='active' and mpg_private.host_key(m.display_name)=mpg_private.host_key(v_label);
    if mpg_private.can_host(p_series,v_host) then
     v_match:='member';v_label:=null;
     -- Someone who cannot sign in cannot confirm; the official schedule stands for them.
     v_conf:=not exists(select 1 from app_private.account_links a where a.member_id=v_host and a.enabled and a.technical_enabled);
    else v_match:='paused';v_host:=null;v_name:=null;end if;
   else v_match:=case when n>1 then 'ambiguous' else 'name' end;end if;
   -- A name only has nobody who could confirm it, so the official schedule stands (as assign does).
   if v_host is null then v_conf:=true;end if;
  else raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  select * into o from mpg_private.occurrences where series_id=p_series and local_date=v_date;
  -- A gathering moved away from this date in the app keeps its first date as original_date:
  -- the date is not new, so the move is kept and the date is not added again.
  if o.id is null then
   select * into o from mpg_private.occurrences where series_id=p_series and original_date=v_date and local_date<>v_date
    order by local_date limit 1;
   if o.id is not null then status:='conflict';v_moved:=o.local_date;else status:='new';end if;
  elsif o.kind=v_kind and o.host_id is not distinct from v_host and o.host_label is not distinct from v_label
   and o.event_label is not distinct from v_event and o.reading_ref is not distinct from v_ref
   and o.reading_title is not distinct from v_title and o.reading_url is not distinct from v_url
   and (o.schedule_verified or v_kind<>'gathering') then status:='unchanged';
  elsif o.origin='app' then status:='conflict';
  else status:='update';end if;
  out:=out||jsonb_build_array(jsonb_build_object('date',v_date,'status',status,'occurrenceId',o.id,'kind',v_kind,
   'hostId',v_host,'hostName',coalesce(v_name,v_label),'hostLabel',v_label,'hostConfirmed',v_conf,'match',v_match,
   'losesHost',o.id is not null and (o.host_id is not null or o.host_label is not null) and v_host is null and v_label is null,
   'eventLabel',v_event,'readingRef',v_ref,'readingTitle',v_title,'readingUrl',v_url,'movedTo',v_moved,
   -- What the manager reviewed for this date; Save must send it back unchanged (see import_command).
   'reviewKey',md5(concat_ws('|',v_date,status,v_kind,v_host,v_label,v_match,v_conf,v_moved))));
 end loop;
 return out;
end $$;
revoke all on function mpg_private.host_key(text),mpg_private.import_plan(uuid,jsonb) from public,anon,authenticated;

-- Review before saving: changes nothing. Lists the dates already in the app between the file's first
-- and last date that the file leaves out; they are kept, never deleted.
create or replace function mpg_private.import_preview(p_rows jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid;sid uuid;plan jsonb;first_date date;last_date date;missing jsonb;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();
 if sid is null or not mpg_private.allowed(sid,'view_schedule',actor) or not mpg_private.allowed(sid,'manage_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 400
  then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
 plan:=mpg_private.import_plan(sid,p_rows);
 select min((e->>'date')::date),max((e->>'date')::date) into first_date,last_date from jsonb_array_elements(plan) e;
 select coalesce(jsonb_agg(o.local_date order by o.local_date),'[]') into missing from mpg_private.occurrences o
  where o.series_id=sid and o.local_date between first_date and last_date
  and not exists(select 1 from jsonb_array_elements(plan) e where (e->>'date')::date=o.local_date);
 return jsonb_build_object('rows',plan,'missing',missing,'version',(select version from mpg_private.series where id=sid));
end $$;
revoke all on function mpg_private.import_preview(jsonb) from public,anon,authenticated;
grant execute on function mpg_private.import_preview(jsonb) to authenticated;
create or replace function public.mpg_import_preview(p_rows jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$select mpg_private.import_preview(p_rows)$$;
revoke all on function public.mpg_import_preview(jsonb) from public,anon;
grant execute on function public.mpg_import_preview(jsonb) to authenticated;

-- Save one part of a reviewed upload. schedule_import (manage_schedule): new dates are added as
-- confirmed, rows from an earlier import are updated, rows changed in the app are kept and listed.
-- A part that would take the host off 30 or more dates stops. pwp_import (edit_materials): PWP weeks
-- as checked drafts with their days. publish_checked (publish_materials): publishes every checked draft.
create or replace function mpg_private.import_command(p_expected bigint,p_key uuid,p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid;s mpg_private.series;rec mpg_private.command_receipts;fp text;response jsonb;act text;cap text;k text;
 plan jsonb;e jsonb;w jsonb;new_count int:=0;updated int:=0;unchanged int:=0;conflicts jsonb:='[]';
 v_start date;v_end date;mat mpg_private.materials;latest mpg_private.material_versions;rev int;published int:=0;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();act:=p_action->>'type';
 cap:=case act when 'schedule_import' then 'manage_schedule' when 'pwp_import' then 'edit_materials' when 'publish_checked' then 'publish_materials' end;
 if sid is null or cap is null or not mpg_private.allowed(sid,'view_schedule',actor) or not mpg_private.allowed(sid,cap,actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_key is null or p_expected is null or p_expected<1 or jsonb_typeof(p_action) is distinct from 'object' or octet_length(p_action::text)>120000
  then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 for k in select jsonb_object_keys(p_action) loop
  if not(k=any(case act when 'schedule_import' then array['type','rows','checked','reviewed'] when 'pwp_import' then array['type','weeks','checked'] else array['type'] end))
   then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 end loop;
 if act<>'publish_checked' and p_action->'checked' is distinct from 'true'::jsonb then raise exception 'IMPORT_NOT_CHECKED' using errcode='22023';end if;
 select * into s from mpg_private.series where id=sid for update;
 if app_private.current_member_id() is distinct from actor or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,cap,actor) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fp:=md5(jsonb_build_object('expected',p_expected,'action',p_action)::text);
 select * into rec from mpg_private.command_receipts where series_id=sid and actor_id=actor and command_key=p_key;
 if rec.command_key is not null then
  if rec.fingerprint<>fp then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;return rec.result;end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;

 if act='schedule_import' then
  if jsonb_typeof(p_action->'rows') is distinct from 'array' or jsonb_array_length(p_action->'rows') not between 1 and 62
   then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  plan:=mpg_private.import_plan(sid,p_action->'rows');
  -- Members can be added, renamed or paused after the review without changing the series version,
  -- so each row must still resolve exactly as reviewed (same status, host match and confirmation).
  if p_action->'reviewed' is distinct from (select jsonb_agg(x.value->'reviewKey' order by x.ordinality) from jsonb_array_elements(plan) with ordinality x)
   then raise exception 'IMPORT_REVIEW_STALE' using errcode='40001';end if;
  if (select count(*) from jsonb_array_elements(plan) x where x->>'status'='update' and (x->>'losesHost')::boolean)>=30
   then raise exception 'IMPORT_SAFETY_STOP' using errcode='22023';end if;
  for e in select value from jsonb_array_elements(plan) loop
   if e->>'status'='new' then
    insert into mpg_private.occurrences(series_id,original_date,local_date,starts_at,ends_at,timezone,kind,host_id,host_label,
      host_confirmed,schedule_verified,origin,event_label,reading_ref,reading_title,reading_url)
    values(sid,(e->>'date')::date,(e->>'date')::date,
     (((e->>'date')::date+time '07:00') at time zone 'America/Los_Angeles'),(((e->>'date')::date+time '07:30') at time zone 'America/Los_Angeles'),
     'America/Los_Angeles',e->>'kind',(e->>'hostId')::uuid,e->>'hostLabel',coalesce((e->>'hostConfirmed')::boolean,false),
     e->>'kind'='gathering','reference',e->>'eventLabel',e->>'readingRef',e->>'readingTitle',e->>'readingUrl');
    new_count:=new_count+1;
   elsif e->>'status'='update' then
    -- A new host or kind supersedes pending requests and bumps the revision (as the schedule command
    -- does); an event or reading change alone keeps both (as details_command does).
    update mpg_private.host_requests q set status='superseded',revision=q.revision+1,resolved_by=actor,resolved_at=clock_timestamp()
     from mpg_private.occurrences o where q.occurrence_id=o.id and q.status='pending' and o.id=(e->>'occurrenceId')::uuid and o.series_id=sid
     and (o.kind<>e->>'kind' or o.host_id is distinct from (e->>'hostId')::uuid or o.host_label is distinct from e->>'hostLabel');
    update mpg_private.occurrences o set
      access_epoch=case when o.kind<>e->>'kind' then o.access_epoch+1 else o.access_epoch end,
      kind=e->>'kind',host_id=(e->>'hostId')::uuid,host_label=e->>'hostLabel',
      host_confirmed=case when o.host_id is not distinct from (e->>'hostId')::uuid and o.host_label is not distinct from e->>'hostLabel'
       then o.host_confirmed else coalesce((e->>'hostConfirmed')::boolean,false) end,
      schedule_verified=e->>'kind'='gathering',event_label=e->>'eventLabel',reading_ref=e->>'readingRef',
      reading_title=e->>'readingTitle',reading_url=e->>'readingUrl',
      revision=case when o.kind<>e->>'kind' or o.host_id is distinct from (e->>'hostId')::uuid or o.host_label is distinct from e->>'hostLabel'
       then o.revision+1 else o.revision end
     where o.id=(e->>'occurrenceId')::uuid and o.series_id=sid;
    updated:=updated+1;
   elsif e->>'status'='conflict' then conflicts:=conflicts||jsonb_build_array(e->'date');
   else unchanged:=unchanged+1;end if;
  end loop;
  response:=jsonb_build_object('added',new_count,'updated',updated,'unchanged',unchanged,'kept',conflicts);

 elsif act='pwp_import' then
  if jsonb_typeof(p_action->'weeks') is distinct from 'array' or jsonb_array_length(p_action->'weeks') not between 1 and 60
   then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
  for w in select value from jsonb_array_elements(p_action->'weeks') loop
   perform mpg_private.check_fields(w,array['key','startsOn','endsOn','body']);
   if coalesce(w->>'key','')!~'^pwp-[0-9]{4}-(0[1-9]|1[0-2])-week-[1-5]$'
    or coalesce(w->>'startsOn','')!~'^\d{4}-\d{2}-\d{2}$' or coalesce(w->>'endsOn','')!~'^\d{4}-\d{2}-\d{2}$'
    then raise exception 'INVALID_IMPORT' using errcode='22023';end if;
   v_start:=(w->>'startsOn')::date;v_end:=(w->>'endsOn')::date;
   if v_end<v_start or v_end-v_start>13 then raise exception 'INVALID_DATES' using errcode='22023';end if;
   perform mpg_private.check_material(w->'body');
   select * into mat from mpg_private.materials where series_id=sid and material_key=w->>'key';
   if mat.id is null then
    insert into mpg_private.materials(series_id,material_key,kind,starts_on,ends_on) values(sid,w->>'key','pwp',v_start,v_end) returning * into mat;
   elsif mat.kind<>'pwp' then raise exception 'INVALID_IMPORT' using errcode='22023';
   else update mpg_private.materials set starts_on=v_start,ends_on=v_end where id=mat.id;end if;
   select * into latest from mpg_private.material_versions where material_id=mat.id order by revision desc limit 1;
   if latest.id is not null and latest.body=w->'body' and latest.source_state='checked' then unchanged:=unchanged+1;
   else
    rev:=coalesce(latest.revision,0)+1;
    insert into mpg_private.material_versions(material_id,revision,body,source_state,created_by) values(mat.id,rev,w->'body','checked',actor);
    if latest.id is null then new_count:=new_count+1;else updated:=updated+1;end if;
   end if;
  end loop;
  response:=jsonb_build_object('added',new_count,'updated',updated,'unchanged',unchanged);

 else
  -- Publish the newest version of every material whose newest version is checked and not yet published.
  for latest in select distinct on (v.material_id) v.* from mpg_private.material_versions v
    join mpg_private.materials m on m.id=v.material_id where m.series_id=sid order by v.material_id,v.revision desc loop
   if latest.source_state='checked' and not exists(select 1 from mpg_private.material_publications p where p.material_id=latest.material_id and p.version_id=latest.id) then
    perform mpg_private.check_material(latest.body);
    insert into mpg_private.material_publications(material_id,version_id,published_by) values(latest.material_id,latest.id,actor)
     on conflict(material_id) do update set version_id=excluded.version_id,published_by=excluded.published_by,published_at=clock_timestamp();
    published:=published+1;
   end if;
  end loop;
  response:=jsonb_build_object('published',published);
 end if;
 update mpg_private.series set version=version+1 where id=sid;
 insert into mpg_private.audit_events(series_id,actor_id,action,version) values(sid,actor,act,s.version+1);
 response:=response||jsonb_build_object('action',act,'version',s.version+1);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result) values(sid,actor,p_key,fp,response);
 return response;
end $$;
revoke all on function mpg_private.import_command(bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function mpg_private.import_command(bigint,uuid,jsonb) to authenticated;
create or replace function public.mpg_import_command(p_expected bigint,p_key uuid,p_action jsonb)
returns jsonb language sql security invoker set search_path='' as $$select mpg_private.import_command(p_expected,p_key,p_action)$$;
revoke all on function public.mpg_import_command(bigint,uuid,jsonb) from public,anon;
grant execute on function public.mpg_import_command(bigint,uuid,jsonb) to authenticated;
