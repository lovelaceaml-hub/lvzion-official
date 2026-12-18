-- Morning Prayer: hosting that fits how the church works (2026-12-18; plan decision mp-d04, recommended
-- option while unanswered). Any active member placed in a group may ask to host; the owner may host and
-- may be assigned; a manager may pause a person, assign an active member who has no login yet, or a
-- name only for someone not in LV Zion. Each request still needs approval and nobody approves their own.
-- Every signed-in member sees host names, as the old app showed them. No data is seeded.
begin;
alter table mpg_private.occurrences add column if not exists host_label text;
do $c$ begin
 if not exists(select 1 from pg_constraint where conname='mpg_host_label_shape') then
  alter table mpg_private.occurrences add constraint mpg_host_label_shape check(host_label is null or
   (length(btrim(host_label)) between 1 and 60 and host_id is null and kind='gathering'));
 end if;
end $c$;
-- A name-only host gives way to a member host and disappears when the date stops being a gathering.
create or replace function mpg_private.host_label_guard() returns trigger language plpgsql set search_path='' as $$
begin if new.kind<>'gathering' or new.host_id is not null then new.host_label:=null;end if;return new;end $$;
drop trigger if exists mpg_host_label_guard on mpg_private.occurrences;
create trigger mpg_host_label_guard before insert or update on mpg_private.occurrences for each row execute function mpg_private.host_label_guard();

-- Every member with use access may ask to host (pausing is per person, below).
create or replace function mpg_private.allowed(p_series uuid,p_cap text,p_member uuid) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and exists(select 1 from mpg_private.series s
 where s.id=p_series and s.enabled and app_private.module_allowed(p_member,s.module_id)
 and (app_private.is_owner(p_member)
  or p_cap in ('view_schedule','join_gathering','view_materials','volunteer_host')
  or exists(select 1 from mpg_private.grants g where g.series_id=s.id and g.member_id=p_member and g.capability=p_cap and g.ended_at is null and g.granted_at<=now())))
$$;
-- Who may be the host of a date: an active member placed in a group (or the owner), not paused.
-- A host_eligibility row with enabled=false is a pause; no row means not paused.
create or replace function mpg_private.can_host(p_series uuid,p_member uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_member is not null and exists(select 1 from mpg_private.series s where s.id=p_series and s.enabled)
 and (app_private.is_owner(p_member) or (exists(select 1 from public.members m where m.id=p_member and m.status='active')
  and exists(select 1 from public.member_placements p where p.member_id=p_member and p.ended_at is null and p.started_at<=now())))
 and not exists(select 1 from mpg_private.host_eligibility h where h.series_id=p_series and h.member_id=p_member and not h.enabled)
$$;
-- Who may ask for, or confirm, their own hosting: may host, has the use capability and a working sign-in.
create or replace function mpg_private.eligible(p_series uuid,p_member uuid) returns boolean language sql stable set search_path='' as $$
 select mpg_private.allowed(p_series,'volunteer_host',p_member) and mpg_private.can_host(p_series,p_member)
 and exists(select 1 from app_private.account_links a where a.member_id=p_member and a.enabled and a.technical_enabled)
$$;
revoke all on function mpg_private.can_host(uuid,uuid),mpg_private.host_label_guard() from public,anon,authenticated;

-- Pause or resume one person's hosting. Managers of the schedule, audited, same lock as every write.
create or replace function mpg_private.hosting_command(p_expected bigint,p_key uuid,p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid;s mpg_private.series;rec mpg_private.command_receipts;fp text;response jsonb;act text;target uuid;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();
 if sid is null or not mpg_private.allowed(sid,'view_schedule',actor) or not mpg_private.allowed(sid,'manage_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_key is null or p_expected is null or p_expected<1 then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 perform mpg_private.check_fields(p_action,array['type','memberId']);
 act:=p_action->>'type';
 if act not in ('pause_host','resume_host') or coalesce(p_action->>'memberId','')!~'^[0-9a-fA-F-]{36}$' then raise exception 'INVALID_ACTION' using errcode='22023';end if;
 target:=(p_action->>'memberId')::uuid;
 select * into s from mpg_private.series where id=sid for update;
 if app_private.current_member_id() is distinct from actor or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,'manage_schedule',actor) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fp:=md5(jsonb_build_object('expected',p_expected,'action',p_action)::text);
 select * into rec from mpg_private.command_receipts where series_id=sid and actor_id=actor and command_key=p_key;
 if rec.command_key is not null then
  if rec.fingerprint<>fp then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;return rec.result;end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;
 if not exists(select 1 from public.members where id=target) then raise exception 'NOT_FOUND' using errcode='42501';end if;
 if app_private.is_owner(target) then raise exception 'OWNER_CANNOT_BE_CHANGED' using errcode='42501';end if;
 insert into mpg_private.host_eligibility(series_id,member_id,enabled,reviewed_by)
  values(sid,target,act='resume_host',actor)
  on conflict(series_id,member_id) do update set enabled=excluded.enabled,valid_from=clock_timestamp(),valid_until=null,reviewed_by=actor;
 update mpg_private.series set version=version+1 where id=sid;
 insert into mpg_private.access_events(series_id,member_id,actor_id,action,capabilities,enabled,version)
  values(sid,target,actor,'eligibility','{}',act='resume_host',s.version+1);
 insert into mpg_private.audit_events(series_id,actor_id,action,version) values(sid,actor,act,s.version+1);
 response:=jsonb_build_object('action',act,'version',s.version+1);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result) values(sid,actor,p_key,fp,response);
 return response;
end $$;
revoke all on function mpg_private.hosting_command(bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function mpg_private.hosting_command(bigint,uuid,jsonb) to authenticated;
create or replace function public.mpg_hosting_command(p_expected bigint,p_key uuid,p_action jsonb)
returns jsonb language sql security invoker set search_path='' as $$select mpg_private.hosting_command(p_expected,p_key,p_action)$$;
revoke all on function public.mpg_hosting_command(bigint,uuid,jsonb) from public,anon;
grant execute on function public.mpg_hosting_command(bigint,uuid,jsonb) to authenticated;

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
 else m.display_name end,'hostIsName',o.host_id is null and o.host_label is not null
 )order by o.starts_at)from mpg_private.occurrences o left join public.members m on m.id=o.host_id where o.series_id=p_series and o.local_date between p_from and p_to),'[]'::jsonb),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'occurrenceId',r.occurrence_id,'date',o.local_date,'kind',r.kind,'status',r.status,'revision',r.revision,'isMine',r.member_id=actor,'requester',case when reviewer then m.display_name else 'You' end,'note',coalesce(n.note,''))order by r.created_at desc)
 from mpg_private.host_requests r join mpg_private.occurrences o on o.id=r.occurrence_id join public.members m on m.id=r.member_id left join mpg_private.request_notes n on n.request_id=r.id
 where r.series_id=p_series and (o.local_date between p_from and p_to or (r.status='pending' and o.local_date>=(now() at time zone 'America/Los_Angeles')::date))
 and (r.member_id=actor or reviewer)),'[]'::jsonb));
 if mpg_private.allowed(p_series,'view_materials',actor) then
  result=result||jsonb_build_object('materials',coalesce((select jsonb_agg(jsonb_build_object('key',m.material_key,'kind',m.kind,'revision',v.revision,'body',v.body))from mpg_private.materials m join mpg_private.material_publications p on p.material_id=m.id join mpg_private.material_versions v on v.id=p.version_id where m.series_id=p_series),'[]'::jsonb));
 end if;
 return result;
end $$;

create or replace function mpg_private.command_legacy_impl(p_series uuid,p_expected bigint,p_key uuid,p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;cap text;act text;s mpg_private.series;o mpg_private.occurrences;r mpg_private.host_requests;previous_host uuid;
 receipt mpg_private.command_receipts;fingerprint text;result jsonb;ids uuid[];oid uuid;rid uuid;target uuid;changed boolean:=false;new_start timestamptz;new_end timestamptz;mode text;
 material mpg_private.materials;mv mpg_private.material_versions;rev integer;request_ids jsonb:='[]';previous_material uuid;
begin
 actor=app_private.current_member_id();act=p_action->>'type';
 cap=case act when 'volunteer' then 'volunteer_host' when 'request_change' then 'view_schedule' when 'withdraw' then 'view_schedule' when 'review' then 'review_requests' when 'assign' then 'manage_schedule' when 'unassign' then 'manage_schedule' when 'confirm_host' then 'view_schedule' when 'schedule' then 'manage_schedule' when 'material_draft' then 'edit_materials' when 'material_publish' then 'publish_materials' end;
 if actor is null or cap is null or not mpg_private.allowed(p_series,'view_schedule',actor) or not mpg_private.allowed(p_series,cap,actor) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_expected is null or p_expected<1 or p_key is null then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 -- Coarse series lock deliberately serializes all hosting decisions, batches and schedule edits.
 select * into s from mpg_private.series where id=p_series for update;
 if app_private.current_member_id() is distinct from actor or not mpg_private.allowed(p_series,'view_schedule',actor) or not mpg_private.allowed(p_series,cap,actor) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fingerprint=md5(jsonb_build_object('expected',p_expected,'action',p_action)::text);
 select * into receipt from mpg_private.command_receipts where series_id=p_series and actor_id=actor and command_key=p_key;
 if receipt.command_key is not null then
  if receipt.fingerprint<>fingerprint then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;return receipt.result;
 end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;
 if act='volunteer' then
  perform mpg_private.check_fields(p_action,array['type','occurrenceIds']);
  if jsonb_typeof(p_action->'occurrenceIds') is distinct from 'array' then raise exception 'INVALID_DATES' using errcode='22023';end if;
  select array_agg(value::uuid order by value) into ids from jsonb_array_elements_text(p_action->'occurrenceIds');
  if coalesce(cardinality(ids),0) not between 1 and 12 or array_position(ids,null) is not null or cardinality(ids)<>(select count(distinct x) from unnest(ids)x) then raise exception 'INVALID_DATES' using errcode='22023';end if;
  if not mpg_private.eligible(p_series,actor) then raise exception 'HOST_INELIGIBLE' using errcode='42501';end if;
  foreach oid in array ids loop
   select * into o from mpg_private.occurrences where id=oid and series_id=p_series;
   if o.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
   if o.kind<>'gathering' or not o.schedule_verified or o.starts_at<=clock_timestamp() then raise exception 'DATE_UNAVAILABLE' using errcode='22023';end if;
   if o.host_id is not null or o.host_label is not null then raise exception 'HOST_ALREADY_ASSIGNED' using errcode='40001';end if;
   if exists(select 1 from mpg_private.host_requests where occurrence_id=o.id and member_id=actor and status='pending') then raise exception 'REQUEST_EXISTS' using errcode='23505';end if;
   insert into mpg_private.host_requests(series_id,occurrence_id,member_id,kind,occurrence_revision) values(p_series,o.id,actor,'volunteer',o.revision) returning id into rid;
   request_ids=request_ids||jsonb_build_array(rid);
  end loop;
 elsif act='withdraw' then
  perform mpg_private.check_fields(p_action,array['type','requestId']);
  select * into r from mpg_private.host_requests where id=(p_action->>'requestId')::uuid and series_id=p_series;
  if r.id is null or r.member_id<>actor then raise exception 'NOT_YOUR_REQUEST' using errcode='42501';end if;
  if r.status<>'pending' then raise exception 'REQUEST_RESOLVED' using errcode='40001';end if;
  update mpg_private.host_requests set status='withdrawn',revision=revision+1,resolved_by=actor,resolved_at=clock_timestamp() where id=r.id;
 elsif act='review' then
  perform mpg_private.check_fields(p_action,array['type','requestId','decision']);
  if coalesce(p_action->>'decision','') not in ('approve','decline')then raise exception 'INVALID_DECISION' using errcode='22023';end if;
  select * into r from mpg_private.host_requests where id=(p_action->>'requestId')::uuid and series_id=p_series;
  if r.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
  if r.status<>'pending' then raise exception 'REQUEST_RESOLVED' using errcode='40001';end if;
  select * into o from mpg_private.occurrences where id=r.occurrence_id;
  if o.kind<>'gathering' or o.starts_at<=clock_timestamp() then raise exception 'DATE_UNAVAILABLE' using errcode='22023';end if;
  if p_action->>'decision'='approve' then
   if not o.schedule_verified then raise exception 'SCHEDULE_UNVERIFIED' using errcode='22023';end if;
   if r.occurrence_revision<>o.revision then raise exception 'STALE_REQUEST' using errcode='40001';end if;
   previous_host=o.host_id;
   if r.kind='volunteer' then
    if o.host_id is not null or o.host_label is not null then raise exception 'HOST_ALREADY_ASSIGNED' using errcode='40001';end if;
    if not mpg_private.eligible(p_series,r.member_id) then raise exception 'HOST_INELIGIBLE' using errcode='42501';end if;
    update mpg_private.occurrences set host_id=r.member_id,host_confirmed=true,origin='app',revision=revision+1 where id=o.id;
   else
    if o.host_id is distinct from r.member_id then raise exception 'STALE_REQUEST' using errcode='40001';end if;
    update mpg_private.occurrences set host_id=null,host_confirmed=false,origin='app',revision=revision+1 where id=o.id;
   end if;
   changed=true;
   update mpg_private.host_requests set status='approved',revision=revision+1,resolved_by=actor,resolved_at=clock_timestamp() where id=r.id;
  else
   update mpg_private.host_requests set status='declined',revision=revision+1,resolved_by=actor,resolved_at=clock_timestamp() where id=r.id;
  end if;
 elsif act in ('request_change','assign','unassign','confirm_host','schedule') then
  select * into o from mpg_private.occurrences where id=(p_action->>'occurrenceId')::uuid and series_id=p_series;
  if o.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
  if o.starts_at<=clock_timestamp()then raise exception 'DATE_PASSED' using errcode='22023';end if;
  previous_host=o.host_id;
  if act='request_change' then
   perform mpg_private.check_fields(p_action,array['type','occurrenceId','note']);
   if o.kind<>'gathering' or o.host_id is distinct from actor then raise exception 'NOT_YOUR_HOSTING_DATE' using errcode='42501';end if;
   if p_action?'note' and (jsonb_typeof(p_action->'note') is distinct from 'string' or length(p_action->>'note')>200)then raise exception 'INVALID_NOTE' using errcode='22023';end if;
   insert into mpg_private.host_requests(series_id,occurrence_id,member_id,kind,occurrence_revision) values(p_series,o.id,actor,'change',o.revision) returning id into rid;
   if coalesce(p_action->>'note','')<>'' then insert into mpg_private.request_notes values(rid,p_action->>'note');end if;request_ids=jsonb_build_array(rid);
  elsif act='assign' then
   -- A member who may host (a login is not needed; the owner may host), or a name only for someone
   -- who is not in LV Zion. Exactly one of memberId or hostName.
   perform mpg_private.check_fields(p_action,array['type','occurrenceId','memberId','hostName']);
   if (p_action ? 'memberId')=(p_action ? 'hostName') then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
   if o.kind<>'gathering' or not o.schedule_verified then raise exception 'DATE_UNAVAILABLE' using errcode='22023';end if;
   if p_action ? 'memberId' then
    target=(p_action->>'memberId')::uuid;
    if not mpg_private.can_host(p_series,target) then raise exception 'HOST_INELIGIBLE' using errcode='42501';end if;
    if o.host_id=target then raise exception 'ALREADY_ASSIGNED' using errcode='22023';end if;
    -- Someone who cannot sign in cannot confirm; the coordinator's assignment stands for them.
    update mpg_private.occurrences set host_id=target,host_label=null,
     host_confirmed=not exists(select 1 from app_private.account_links a where a.member_id=target and a.enabled and a.technical_enabled),
     origin='app',revision=revision+1 where id=o.id;
   else
    if jsonb_typeof(p_action->'hostName') is distinct from 'string' or length(btrim(p_action->>'hostName')) not between 1 and 60
     or p_action->>'hostName' ~ '[[:cntrl:]]' then raise exception 'INVALID_HOST_NAME' using errcode='22023';end if;
    update mpg_private.occurrences set host_id=null,host_label=btrim(regexp_replace(p_action->>'hostName','\s+',' ','g')),host_confirmed=true,
     origin='app',revision=revision+1 where id=o.id;
   end if;
   changed=true;
  elsif act='unassign' then
   perform mpg_private.check_fields(p_action,array['type','occurrenceId']);
   if o.kind<>'gathering' or (o.host_id is null and o.host_label is null) then raise exception 'NO_HOST' using errcode='22023';end if;
   update mpg_private.occurrences set host_id=null,host_label=null,host_confirmed=false,origin='app',revision=revision+1 where id=o.id;changed=true;
  elsif act='confirm_host' then
   perform mpg_private.check_fields(p_action,array['type','occurrenceId']);
   if o.kind<>'gathering' or o.host_id is distinct from actor then raise exception 'NOT_YOUR_HOSTING_DATE' using errcode='42501';end if;
   if not o.schedule_verified or o.host_confirmed then raise exception 'CONFIRMATION_UNAVAILABLE' using errcode='22023';end if;
   if not mpg_private.eligible(p_series,actor) then raise exception 'HOST_INELIGIBLE' using errcode='42501';end if;
   update mpg_private.occurrences set host_confirmed=true,revision=revision+1 where id=o.id;changed=true;
  else
   perform mpg_private.check_fields(p_action,array['type','occurrenceId','mode','startsAt','endsAt']);mode=p_action->>'mode';
   if coalesce(mode,'') not in ('move','verify','cancel','app_day','restore')then raise exception 'INVALID_SCHEDULE_ACTION' using errcode='22023';end if;
   if mode<>'move' and (p_action?'startsAt' or p_action?'endsAt') then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
   if mode='move' then
    if coalesce(p_action->>'startsAt','')!~'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' or coalesce(p_action->>'endsAt','')!~'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$' then raise exception 'INVALID_TIME' using errcode='22023';end if;
    new_start=(p_action->>'startsAt')::timestamptz;new_end=(p_action->>'endsAt')::timestamptz;
    if new_start<=clock_timestamp() or new_end<=new_start then raise exception 'INVALID_TIME' using errcode='22023';end if;
    -- A name-only host or a host who cannot sign in cannot reconfirm, so a move keeps their confirmation.
    update mpg_private.occurrences set local_date=(new_start at time zone timezone)::date,starts_at=new_start,ends_at=new_end,
     host_confirmed=host_label is not null or (host_id is not null and not exists(select 1 from app_private.account_links a where a.member_id=host_id and a.enabled and a.technical_enabled)),schedule_verified=false,access_epoch=access_epoch+1,origin='app',revision=revision+1 where id=o.id;
   elsif mode='restore' then
    if o.kind='gathering' then raise exception 'ALREADY_A_GATHERING' using errcode='22023';end if;
    update mpg_private.occurrences set kind='gathering',host_id=null,host_confirmed=false,
     schedule_verified=false,access_epoch=access_epoch+1,origin='app',revision=revision+1 where id=o.id;
   elsif mode='verify' then
    if o.kind<>'gathering' then raise exception 'NO_LIVE_GATHERING' using errcode='22023';end if;
    update mpg_private.occurrences set schedule_verified=true,access_epoch=access_epoch+1,origin='app',revision=revision+1 where id=o.id;
   else
    update mpg_private.occurrences set kind=case mode when 'cancel' then 'cancelled' else 'app_day' end,host_id=null,host_confirmed=false,schedule_verified=false,access_epoch=access_epoch+1,origin='app',revision=revision+1 where id=o.id;
   end if;
   update mpg_private.access_references set verified_at=null,verified_epoch=null where occurrence_id=o.id;changed=true;
  end if;
 elsif act='material_draft' then
  perform mpg_private.check_fields(p_action,array['type','key','body','sourceChecked']);
  select * into material from mpg_private.materials where series_id=p_series and material_key=p_action->>'key';
  if material.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
  if jsonb_typeof(p_action->'sourceChecked') is distinct from 'boolean' then raise exception 'INVALID_SOURCE_STATE' using errcode='22023';end if;
  perform mpg_private.check_material(p_action->'body');select coalesce(max(revision)+1,1) into rev from mpg_private.material_versions where material_id=material.id;
  insert into mpg_private.material_versions(material_id,revision,body,source_state,created_by) values(material.id,rev,p_action->'body',case when (p_action->>'sourceChecked')::boolean then 'checked' else 'incomplete' end,actor) returning id into rid;
 elsif act='material_publish' then
  perform mpg_private.check_fields(p_action,array['type','materialId']);
  select v.* into mv from mpg_private.material_versions v join mpg_private.materials m on m.id=v.material_id where v.id=(p_action->>'materialId')::uuid and m.series_id=p_series;
  if mv.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
  if mv.source_state<>'checked' then raise exception 'SOURCE_INCOMPLETE' using errcode='22023';end if;
  if exists(select 1 from mpg_private.material_publications where material_id=mv.material_id and version_id=mv.id)then raise exception 'ALREADY_PUBLISHED' using errcode='22023';end if;
  select version_id into previous_material from mpg_private.material_publications where material_id=mv.material_id;
  if exists(select 1 from mpg_private.material_versions where id=previous_material and revision>=mv.revision) then raise exception 'MATERIAL_REVISION_CONFLICT' using errcode='40001';end if;
  perform mpg_private.check_material(mv.body);
  insert into mpg_private.material_publications(material_id,version_id,published_by) values(mv.material_id,mv.id,actor)
  on conflict(material_id)do update set version_id=excluded.version_id,published_by=excluded.published_by,published_at=clock_timestamp();rid=mv.id;
 end if;
 if changed then
  update mpg_private.host_requests set status='superseded',revision=revision+1,resolved_by=actor,resolved_at=clock_timestamp() where occurrence_id=o.id and status='pending';
  insert into mpg_private.assignment_history(series_id,occurrence_id,previous_host,new_host,action,actor_id,version) select p_series,o.id,previous_host,host_id,case when act='schedule' then 'schedule_'||mode else act end,actor,s.version+1 from mpg_private.occurrences where id=o.id;
 end if;
 update mpg_private.series set version=version+1 where id=p_series;
 insert into mpg_private.audit_events(series_id,actor_id,action,version,material_version_id,previous_material_version_id)values(p_series,actor,act,s.version+1,case when act in ('material_draft','material_publish') then rid else null end,previous_material);
 result=jsonb_build_object('version',s.version+1,'action',act,'requestIds',request_ids,'materialId',case when act in ('material_draft','material_publish') then rid else null end);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result)values(p_series,actor,p_key,fingerprint,result);
 return result;
end $$;

create or replace function mpg_private.owner_roster()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid; sid uuid; result jsonb;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();
 if sid is null or not mpg_private.is_bootstrap_owner(actor)
    or not mpg_private.allowed(sid,'view_schedule',actor) then
  raise exception 'NOT_AUTHORIZED' using errcode='42501';
 end if;
 select jsonb_build_object(
  'ownerId',actor,
  'version',(select version from mpg_private.series where id=sid),
  'members',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',m.id,'name',m.display_name,'status',m.status,
    'placement',coalesce(g.name,'Unassigned'),
    'enabled',a.enabled and a.technical_enabled,
    'capabilities',coalesce((select jsonb_agg(c.capability order by c.capability)
      from mpg_private.grants c where c.series_id=sid
      and c.member_id=m.id and c.ended_at is null and c.granted_at<=now()),'[]'::jsonb),
    'hostEligible',mpg_private.can_host(sid,m.id),
    'moduleAccess',exists(select 1 from app_private.module_access_grants ag
     join app_private.app_modules mod on mod.id=ag.module_id
     where ag.member_id=m.id and ag.ended_at is null
     and ag.granted_at<=now() and mod.module_key='work-mission-prayer')
    ) order by m.display_name)
   from public.members m
   join app_private.account_links a on a.member_id=m.id
   left join lateral (
     select cg.name from public.member_placements p
      join public.church_groups cg on cg.id=p.group_id
      where p.member_id=m.id and p.ended_at is null
      order by p.started_at desc limit 1
   ) g on true
   where m.status in ('intake','active','inactive')
  ),'[]'::jsonb)
 ) into result;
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
  select coalesce(jsonb_agg(jsonb_build_object('key',m.material_key,'kind',m.kind,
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
