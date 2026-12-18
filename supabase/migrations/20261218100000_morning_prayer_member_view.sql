-- Morning Prayer: ordinary members get Join and Materials (2026-12-18).
-- The 2026-10-24 open-access change updated mpg_private.allowed() but live_home still listed only
-- explicit grant rows, so a member without a grant saw no Join button and no Materials. The page now
-- lists every capability that allowed() grants. Function replacement only; no data changes.
begin;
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
    then exists(select 1 from mpg_private.access_references a where a.occurrence_id=o.id
      and a.vault_secret_id is not null and a.verified_at is not null
      and a.verified_epoch=o.access_epoch and a.expires_at>clock_timestamp()) else false end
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
   'timezone','America/Los_Angeles','setupComplete',true);
end $$;
commit;
