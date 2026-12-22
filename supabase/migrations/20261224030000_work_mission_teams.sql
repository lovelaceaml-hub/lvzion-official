-- Prepare team-aware routing. The migration itself starts no series and changes no grants or dates.
begin;

alter table mpg_private.series add column team_key text check(team_key in ('brothers','sisters'));
create unique index work_mission_series_team on mpg_private.series(module_id,team_key) where team_key is not null;

create table mpg_private.work_mission_team_cutover(
 singleton boolean primary key default true check(singleton),
 legacy_series_id uuid not null references mpg_private.series(id) on delete restrict
);
alter table mpg_private.work_mission_team_cutover enable row level security;
revoke all on mpg_private.work_mission_team_cutover from public,anon,authenticated,service_role;

create or replace function mpg_private.live_series() returns uuid
language sql stable set search_path='' as $$
 with request as (
  select nullif(current_setting('request.headers',true),'')::jsonb->>'x-lvz-work-mission-team' as team
 )
 select (array_agg(s.id))[1]
 from mpg_private.series s join app_private.app_modules m on m.id=s.module_id cross join request
 where m.module_key='work-mission-prayer' and m.status='approved' and s.enabled
  and s.team_key is not distinct from request.team
  -- A split deployment never falls back to a legacy series, even if that row is accidentally enabled.
  and (request.team is not null or not exists(
   select 1 from mpg_private.series t where t.module_id=m.id and t.enabled and t.team_key is not null))
 having count(*)=1
$$;

-- Keep existing direct-ID entry points bound to the request's series too. Shared calendar and reminder
-- projections intentionally continue to use allowed(series,capability,member) across enabled series.
do $patch$
declare edit record; definition text; updated text;
begin
 for edit in select * from (values
  ('mpg_private.command(uuid,bigint,uuid,jsonb)',
   'actor:=app_private.current_member_id();',
   'if mpg_private.live_series() is distinct from p_series or p_series is null then raise exception ''NOT_AUTHORIZED'' using errcode=''42501'';end if;
 actor:=app_private.current_member_id();'),
  ('mpg_private.workspace(uuid,date,date)',
   'actor=app_private.current_member_id();',
   'if mpg_private.live_series() is distinct from p_series or p_series is null then raise exception ''NOT_AUTHORIZED'' using errcode=''42501'';end if;
 actor=app_private.current_member_id();'),
  ('mpg_private.join_ready(uuid)',
   'where id=p_occurrence;',
   'where id=p_occurrence and series_id=mpg_private.live_series();'),
  -- Team previews bind their review key to the series even when both date plans look identical.
  ('mpg_private.import_plan(uuid,jsonb)',
   $old$md5(concat_ws('|',v_date,status,v_kind,v_host,v_label,v_match,v_conf,v_moved))$old$,
   $new$md5(concat_ws('|',v_date,status,v_kind,v_host,v_label,v_match,v_conf,v_moved,
     (select s.id from mpg_private.series s where s.id=p_series and s.team_key is not null)))$new$)
 ) changes(signature,anchor,replacement)
 loop
  definition:=pg_get_functiondef(edit.signature::regprocedure);
  updated:=replace(definition,edit.anchor,edit.replacement);
  if length(updated)-length(definition)<>length(edit.replacement)-length(edit.anchor)
   then raise exception 'Work Mission entry point changed: %',edit.signature;end if;
  execute updated;
 end loop;

 -- Team access uses only the existing series grant storage. Revoking management on one side
 -- must not end a module-wide grant or implicitly pause an ordinary host on that side.
 definition:=pg_get_functiondef('mpg_private.owner_access_command(bigint,uuid,jsonb)'::regprocedure);
 updated:=replace(definition,'  update app_private.module_access_grants',
  '  if s.team_key is null then'||chr(10)||'  update app_private.module_access_grants');
 if (length(updated)-length(definition))<>2*length('  if s.team_key is null then'||chr(10))
  then raise exception 'Work Mission global access updates changed';end if;
 definition:=updated;
 updated:=replace(definition,$old$    'Explicit Morning Prayer member permission selection',actor);$old$,$new$    'Explicit Morning Prayer member permission selection',actor);
  end if;$new$);
 if updated=definition then raise exception 'Work Mission global grant insertion changed';end if;
 definition:=updated;
 updated:=replace(definition,$old$   where module_id=mid and member_id=target and ended_at is null;
  update mpg_private.host_eligibility set enabled=false,reviewed_by=actor
   where series_id=sid and member_id=target;$old$,$new$   where module_id=mid and member_id=target and ended_at is null;
  update mpg_private.host_eligibility set enabled=false,reviewed_by=actor
   where series_id=sid and member_id=target;
  end if;$new$);
 if updated=definition then raise exception 'Work Mission global revoke changed';end if;
 definition:=updated;
 updated:=replace(definition,'if not (''volunteer_host''=any(caps)) then',
  'if s.team_key is null and not (''volunteer_host''=any(caps)) then');
 if updated=definition then raise exception 'Work Mission legacy host update changed';end if;
 execute updated;

 -- The existing Manage People control uses moduleAccess to offer Revoke. For team requests
 -- it must reflect explicit grants in the selected series, not the global app grant.
 definition:=pg_get_functiondef('mpg_private.owner_roster()'::regprocedure);
 updated:=replace(definition,$old$    'moduleAccess',exists(select 1 from app_private.module_access_grants ag$old$,
 $new$    'moduleAccess',case when (select team_key from mpg_private.series where id=sid) is not null
     then exists(select 1 from mpg_private.grants c where c.series_id=sid and c.member_id=m.id
      and c.ended_at is null and c.granted_at<=now())
     else exists(select 1 from app_private.module_access_grants ag$new$);
 if updated=definition then raise exception 'Work Mission owner roster changed';end if;
 definition:=updated;
 updated:=replace(definition,$old$and mod.module_key='work-mission-prayer')$old$,
 $new$and mod.module_key='work-mission-prayer') end$new$);
 if updated=definition then raise exception 'Work Mission owner roster grant predicate changed';end if;
 execute updated;
end $patch$;

-- Operator-only cutover. Both team rows are fresh on the first enable and retain all their data on rollback.
create function mpg_private.configure_work_mission_teams(p_legacy_series uuid,p_enable boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare legacy mpg_private.series; recorded uuid; team uuid; material uuid; version_id uuid;
 key text; publication record;
begin
 if p_legacy_series is null or p_enable is null then raise exception 'INVALID_CUTOVER' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('lvz:work-mission-team-cutover',0));
 select s.* into legacy from mpg_private.series s join app_private.app_modules m on m.id=s.module_id
 where s.id=p_legacy_series and s.team_key is null and m.module_key='work-mission-prayer'
  and (not p_enable or m.status='approved');
 if not found then raise exception 'INVALID_LEGACY_SERIES' using errcode='22023';end if;
 -- Existing joins, schedule writes, and grant changes already share these row locks.
 perform 1 from mpg_private.series where module_id=legacy.module_id order by id for update;
 select legacy_series_id into recorded from mpg_private.work_mission_team_cutover where singleton;
 if recorded is not null and recorded<>p_legacy_series then raise exception 'LEGACY_SERIES_CHANGED' using errcode='22023';end if;
 if p_enable then
  if exists(select 1 from mpg_private.series where module_id=legacy.module_id and enabled
      and team_key is null and id<>legacy.id) then raise exception 'MULTIPLE_LEGACY_SERIES' using errcode='22023';end if;
  if recorded is null then
   if not (select enabled from mpg_private.series where id=legacy.id)
     or exists(select 1 from mpg_private.series where module_id=legacy.module_id and team_key is not null)
    then raise exception 'CUTOVER_NOT_FRESH' using errcode='22023';end if;
   insert into mpg_private.work_mission_team_cutover(legacy_series_id) values(legacy.id);
   foreach key in array array['brothers','sisters'] loop
    insert into mpg_private.series(module_id,name,enabled,timezone,team_key)
     values(legacy.module_id,'Work Mission · '||initcap(key),false,'America/Los_Angeles',key)
     returning id into team;
    -- Copy only the already-published December PWP snapshot. Originals and all other history stay in place.
    for publication in
     select m.material_key,m.starts_on,m.ends_on,v.body,v.source_state,v.created_by,v.created_at,
      p.published_by,p.published_at
     from mpg_private.materials m
     join mpg_private.material_publications p on p.material_id=m.id
     join mpg_private.material_versions v on v.id=p.version_id
     where m.series_id=legacy.id and m.kind='pwp' and m.material_key~'^pwp-2026-12-week-[1-5]$'
    loop
     insert into mpg_private.materials(series_id,material_key,kind,starts_on,ends_on)
      values(team,publication.material_key,'pwp',publication.starts_on,publication.ends_on) returning id into material;
     insert into mpg_private.material_versions(material_id,revision,body,source_state,created_by,created_at)
      values(material,1,publication.body,publication.source_state,publication.created_by,publication.created_at) returning id into version_id;
     insert into mpg_private.material_publications(material_id,version_id,published_by,published_at)
      values(material,version_id,publication.published_by,publication.published_at);
    end loop;
   end loop;
  end if;
  if (select count(*) from mpg_private.series where module_id=legacy.module_id and team_key is not null)<>2
   then raise exception 'TEAMS_INCOMPLETE' using errcode='22023';end if;
  update mpg_private.series set enabled=(team_key is not null)
   where module_id=legacy.module_id and (id=legacy.id or team_key is not null)
    and enabled is distinct from (team_key is not null);
 else
  if recorded is null then raise exception 'CUTOVER_NOT_CONFIGURED' using errcode='22023';end if;
  update mpg_private.series set enabled=(id=legacy.id)
   where module_id=legacy.module_id and (id=legacy.id or team_key is not null)
    and enabled is distinct from (id=legacy.id);
 end if;
end $$;

revoke all on function mpg_private.configure_work_mission_teams(uuid,boolean) from public,anon,authenticated,service_role;

commit;
