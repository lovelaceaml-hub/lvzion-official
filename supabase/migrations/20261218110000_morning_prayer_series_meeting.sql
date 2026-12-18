-- Morning Prayer: one recurring Zoom link (2026-12-18).
-- The series keeps one link in Vault, used by every confirmed gathering inside its joining window. A date
-- may still carry its own link, or be stopped. Zoom passcodes may contain a dot (the church's link does).
-- The link never appears in page data, receipts, audit or errors. No data is seeded.
begin;
alter table mpg_private.series add column if not exists meeting_secret_id uuid,
 add column if not exists meeting_set_at timestamptz;
alter table mpg_private.access_references add column if not exists revoked_at timestamptz;
-- The Vault secret a gathering joins with, ignoring the joining window: a date stopped by a manager has
-- none; a date with its own link uses it only while verified for the current schedule; every other
-- date uses the recurring series link while it is set. Never granted to a browser role.
create or replace function mpg_private.meeting_secret(p_occurrence uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select case
  when a.revoked_at is not null then null
  when a.vault_secret_id is not null then case when a.verified_at is not null and a.verified_epoch=o.access_epoch
   and (a.expires_at is null or a.expires_at>now()) then a.vault_secret_id end
  when s.meeting_set_at is not null then s.meeting_secret_id end
 from mpg_private.occurrences o join mpg_private.series s on s.id=o.series_id
 left join mpg_private.access_references a on a.occurrence_id=o.id
 where o.id=p_occurrence
$$;
revoke all on function mpg_private.meeting_secret(uuid) from public,anon,authenticated;

create or replace function mpg_private.meeting_settings(
 p_expected bigint,p_key uuid,p_action jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;sid uuid;s mpg_private.series;o mpg_private.occurrences;series_secret uuid;
 rec mpg_private.command_receipts;fp text;response jsonb;
 act text;url text;secret_id uuid;occ_id uuid;window_mins integer;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();
 if sid is null or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,'manage_schedule',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_key is null or p_expected is null or p_expected<1 then
  raise exception 'INVALID_COMMAND' using errcode='22023';end if;
 perform mpg_private.check_fields(p_action,array['type','occurrenceId','url','windowMinutes']);
 act:=p_action->>'type';
 if act not in ('set_window','configure_meeting','revoke_meeting','restore_meeting','set_series_meeting','stop_series_meeting') then
   raise exception 'INVALID_ACTION' using errcode='22023';end if;
 select * into s from mpg_private.series where id=sid for update;
 if app_private.current_member_id() is distinct from actor
  or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,'manage_schedule',actor)
 then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 fp:=md5(jsonb_build_object('expected',p_expected,'action',p_action)::text);
 select * into rec from mpg_private.command_receipts
  where series_id=sid and actor_id=actor and command_key=p_key;
 if rec.command_key is not null then
  if rec.fingerprint<>fp then raise exception 'IDEMPOTENCY_MISMATCH' using errcode='22023';end if;
  return rec.result;end if;
 if s.version<>p_expected then raise exception 'REVISION_CONFLICT' using errcode='40001';end if;
 if act='set_window' then
  if p_action ? 'url' or p_action ? 'occurrenceId'
     or jsonb_typeof(p_action->'windowMinutes') is distinct from 'number'
     then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
  if (p_action->>'windowMinutes')::numeric<>trunc((p_action->>'windowMinutes')::numeric)
  then raise exception 'INVALID_WINDOW' using errcode='22023';end if;
  window_mins:=(p_action->>'windowMinutes')::integer;
  if window_mins not between 0 and 30
    then raise exception 'INVALID_WINDOW' using errcode='22023';end if;
  update mpg_private.series set join_window_minutes=window_mins where id=sid;
 elsif act='set_series_meeting' then
  -- One recurring link for every confirmed gathering. Stored only in Vault; never returned.
  if p_action ? 'occurrenceId' or p_action ? 'windowMinutes' then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
  url:=p_action->>'url';
  if url is null or length(url)>400 or url !~ '^https://([a-z0-9-]+[.])?zoom[.]us/j/[0-9]{8,12}([?]pwd=[A-Za-z0-9_.-]{1,128})?$'
   then raise exception 'INVALID_ZOOM_URL' using errcode='22023';end if;
  if s.meeting_secret_id is null then series_secret:=vault.create_secret(url);
  else series_secret:=s.meeting_secret_id;perform vault.update_secret(series_secret,url);end if;
  update mpg_private.series set meeting_secret_id=series_secret,meeting_set_at=clock_timestamp() where id=sid;
 elsif act='stop_series_meeting' then
  if p_action ? 'occurrenceId' or p_action ? 'windowMinutes' or p_action ? 'url' then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
  update mpg_private.series set meeting_set_at=null where id=sid;
 else
  if p_action ? 'windowMinutes' then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
  occ_id:=(p_action->>'occurrenceId')::uuid;
  select * into o from mpg_private.occurrences where id=occ_id and series_id=sid for update;
  if o.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
  if act='configure_meeting' then
    url:=p_action->>'url';
    if o.kind<>'gathering' or not o.schedule_verified or o.starts_at<=clock_timestamp()
     or s.join_window_minutes is null
     then raise exception 'SCHEDULE_OR_WINDOW_UNVERIFIED' using errcode='22023';end if;
    -- Only official Zoom HTTPS join paths; no shorteners or arbitrary redirects.
    if url is null or length(url)>400 or url !~
      '^https://([a-z0-9-]+[.])?zoom[.]us/j/[0-9]{8,12}([?]pwd=[A-Za-z0-9_.-]{1,128})?$'
     then raise exception 'INVALID_ZOOM_URL' using errcode='22023';end if;
    select a.vault_secret_id into secret_id from mpg_private.access_references a
      where a.occurrence_id=o.id;
    if secret_id is null then
      secret_id:=vault.create_secret(url);
    else
      perform vault.update_secret(secret_id,url);
    end if;
    insert into mpg_private.access_references(occurrence_id,protected_reference,
      vault_secret_id,verified_epoch,verified_at,expires_at)
    values(o.id,null,secret_id,o.access_epoch,clock_timestamp(),o.ends_at)
    on conflict(occurrence_id) do update set
      vault_secret_id=excluded.vault_secret_id,protected_reference=null,
      verified_epoch=excluded.verified_epoch,verified_at=excluded.verified_at,
      expires_at=excluded.expires_at,revoked_at=null;
  elsif act='revoke_meeting' then
    -- Stops joining for this date, also when it would use the recurring link.
    if p_action ? 'url' then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
    insert into mpg_private.access_references(occurrence_id,protected_reference,revoked_at)
    values(o.id,null,clock_timestamp())
    on conflict(occurrence_id) do update set verified_at=null,verified_epoch=null,revoked_at=clock_timestamp();
  else
    -- Back to the recurring link: the date's own link, if any, is no longer used.
    if p_action ? 'url' then raise exception 'INVALID_COMMAND' using errcode='22023';end if;
    update mpg_private.access_references set vault_secret_id=null,verified_at=null,verified_epoch=null,revoked_at=null
      where occurrence_id=o.id;
  end if;
 end if;
 update mpg_private.series set version=version+1 where id=sid;
 insert into mpg_private.audit_events(series_id,actor_id,action,version)
  values(sid,actor,'meeting_'||act,s.version+1);
 response:=jsonb_build_object('action',act,'version',s.version+1);
 insert into mpg_private.command_receipts(series_id,actor_id,command_key,fingerprint,result)
  values(sid,actor,p_key,fp,response);
 return response;
end $$;

create or replace function mpg_private.join_ready(p_occurrence uuid)returns boolean language plpgsql stable security definer set search_path='' as $$
declare actor uuid;o mpg_private.occurrences;
begin
 actor=app_private.current_member_id();select * into o from mpg_private.occurrences where id=p_occurrence;
 if o.id is null or not mpg_private.allowed(o.series_id,'view_schedule',actor) or not mpg_private.allowed(o.series_id,'join_gathering',actor)then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 return o.kind='gathering' and o.schedule_verified and mpg_private.meeting_secret(o.id) is not null
 and exists(select 1 from mpg_private.series s where s.id=o.series_id and s.join_window_minutes is not null
 and now()>=o.starts_at-s.join_window_minutes*interval '1 minute' and now()<o.ends_at);
end $$;

create or replace function mpg_private.live_join(p_occurrence uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid;sid uuid;o mpg_private.occurrences; join_url text;
begin
 actor:=app_private.current_member_id();sid:=mpg_private.live_series();
 if sid is null or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,'join_gathering',actor)
  then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 -- Share the series lock with grant/revoke and meeting writes. Recheck after waiting.
 perform 1 from mpg_private.series where id=sid for share;
 if app_private.current_member_id() is distinct from actor
  or not mpg_private.allowed(sid,'view_schedule',actor)
  or not mpg_private.allowed(sid,'join_gathering',actor)
 then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 select * into o from mpg_private.occurrences where id=p_occurrence and series_id=sid;
 if o.id is null then raise exception 'NOT_FOUND' using errcode='42501';end if;
 if not mpg_private.join_ready(o.id) then
  raise exception 'MEETING_NOT_AVAILABLE' using errcode='42501';end if;
 select v.decrypted_secret into join_url from vault.decrypted_secrets v where v.id=mpg_private.meeting_secret(o.id);
 if join_url is null or join_url !~
      '^https://([a-z0-9-]+[.])?zoom[.]us/j/[0-9]{8,12}([?]pwd=[A-Za-z0-9_.-]{1,128})?$'
   then raise exception 'MEETING_NOT_AVAILABLE' using errcode='42501';end if;
 return jsonb_build_object('joinUrl',join_url,'date',o.local_date);
end $$;

create or replace function mpg_private.live_home(p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare sid uuid;actor uuid;result jsonb;caps jsonb;drafts jsonb;candidates jsonb;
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
 where mpg_private.allowed(sid,c,actor);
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
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name)
     order by m.display_name),'[]'::jsonb) into candidates
   from public.members m join mpg_private.host_eligibility h on h.member_id=m.id
    where h.series_id=sid and mpg_private.eligible(sid,m.id);
 else candidates:='[]'::jsonb;end if;
 -- Reuse the same safe host-name and placement projection across calendar/Home/Me.
 forward:=mpg_private.workspace(sid,(clock_timestamp() at time zone 'America/Los_Angeles')::date,
  (clock_timestamp() at time zone 'America/Los_Angeles')::date+62);
 select coalesce(jsonb_agg(row order by row->>'startsAt'),'[]'::jsonb) into next_rows
 from (select row from jsonb_array_elements(forward->'occurrences') row
  where row->>'kind'='gathering' and (row->>'endsAt')::timestamptz>clock_timestamp()
  order by row->>'startsAt' limit 12) future;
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
   'capabilities',caps,'drafts',drafts,'eligibleHosts',candidates,
   'meetingStates',meeting_states,'upcoming',next_rows,'ownHosting',own_hosting,'materialCatalog',catalog,
   'joinWindowMinutes',(select join_window_minutes from mpg_private.series where id=sid),
   'seriesMeeting',case when mpg_private.allowed(sid,'manage_schedule',actor)
    then (select jsonb_build_object('set',meeting_set_at is not null,'setAt',meeting_set_at) from mpg_private.series where id=sid) else null end,
   'timezone','America/Los_Angeles','setupComplete',true);
end $$;
commit;
