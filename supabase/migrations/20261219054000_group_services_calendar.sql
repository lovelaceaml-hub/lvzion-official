-- Our Group, slice 4 of the Group merge (thread B1, 2026-12-18).
-- 1. og-d04 a / og-p07: attendance can be taken for a service on the shared church services list
--    (app_private.church_services, from 20261218190000_worship_catalog_services). The group leader picks it and still
--    opens the attendance session by hand; date and name come from the shared list. Group-made gatherings stay as
--    before (typed name and date).
-- 2. og-s01: an Our Group event the member answered Going to appears in their private calendar link, through the
--    shared module_activities rows the link already reads (title, place and time only; never details or who else goes).
--    The row is cancelled when the answer changes, the event is cancelled, or the member can no longer see the event.
--    Events with no start time stay out until the link can carry all-day items.
-- Rollback: drop the five triggers (gg_rsvps_calendar, gg_events_calendar, gg_placements_calendar, gg_roles_calendar,
-- gg_church_services_follow)
-- and their functions; cancel module_activities rows whose
-- external_reference starts with 'gg-event:'; restore group_hub_command and group_hub_workspace from their definitions
-- before this file (20261202190000 as patched by 20261219020000); drop gg_services_church_one and the column.
-- No member data is added; existing Going answers on upcoming events get their calendar rows.
begin;

alter table app_private.gg_services add column church_service_id uuid references app_private.church_services(id) on delete restrict;
create unique index gg_services_church_one on app_private.gg_services(group_id,church_service_id)
 where church_service_id is not null and cancelled_at is null;

do $patch$
declare fn regprocedure;definition text;n integer;
 old_create constant text:=$o$ elsif op='service.create' then
  perform app_private.gg_keys(p,array['op','requestId','groupId','date','title']);
  v_group:=app_private.gg_uuid(p->'groupId');v_day:=app_private.gg_day(p->'date');v_text:=app_private.gg_text(p->'title',80,false);
  if not app_private.gg_group_leader(a,v_group) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if v_day not between today-60 and today+60 then raise exception 'GG_DATE' using errcode='23514';end if;
  insert into app_private.gg_services(group_id,service_on,title,created_by) values(v_group,v_day,v_text,a) returning * into v_service;$o$;
 new_create constant text:=$o$ elsif op='service.create' then
  -- A church service from the shared list (date and name come from it), or a group gathering typed by hand.
  if p ? 'churchServiceId' then
   perform app_private.gg_keys(p,array['op','requestId','groupId','churchServiceId']);
   v_group:=app_private.gg_uuid(p->'groupId');v_id:=app_private.gg_uuid(p->'churchServiceId');
   if not app_private.gg_group_leader(a,v_group) then raise exception 'GG_DENIED' using errcode='42501';end if;
   select (cs.starts_at at time zone 'America/Los_Angeles')::date,left(cs.kind||' '||cs.label,80) into v_day,v_text
    from app_private.church_services cs where cs.id=v_id and cs.status='scheduled';
   if v_day is null then raise exception 'GG_DENIED' using errcode='42501';end if;
   if v_day not between today-60 and today+60 then raise exception 'GG_DATE' using errcode='23514';end if;
   if exists(select 1 from app_private.gg_services where group_id=v_group and church_service_id=v_id and cancelled_at is null) then
    raise exception 'GG_STALE' using errcode='40001';end if;
   insert into app_private.gg_services(group_id,service_on,title,created_by,church_service_id) values(v_group,v_day,v_text,a,v_id) returning * into v_service;
  else
  perform app_private.gg_keys(p,array['op','requestId','groupId','date','title']);
  v_group:=app_private.gg_uuid(p->'groupId');v_day:=app_private.gg_day(p->'date');v_text:=app_private.gg_text(p->'title',80,false);
  if not app_private.gg_group_leader(a,v_group) then raise exception 'GG_DENIED' using errcode='42501';end if;
  if v_text is null or length(v_text)<2 then raise exception 'GG_EMPTY' using errcode='23514';end if;
  if v_day not between today-60 and today+60 then raise exception 'GG_DATE' using errcode='23514';end if;
  insert into app_private.gg_services(group_id,service_on,title,created_by) values(v_group,v_day,v_text,a) returning * into v_service;
  end if;$o$;
 old_title constant text:=$o$'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.service_on,'title',s.title,$o$;
 new_title constant text:=$o$'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.service_on,'title',s.title,'fromChurchList',s.church_service_id is not null,$o$;
 old_manage constant text:=$o$'canManageServices',gl,$o$;
 -- Group leaders pick from the shared list: scheduled services two weeks either side of today not yet opened here.
 new_manage constant text:=$o$'canManageServices',gl,
  'churchServices',case when gl then coalesce((select jsonb_agg(jsonb_build_object('id',cs.id,'date',(cs.starts_at at time zone 'America/Los_Angeles')::date,
    'title',left(cs.kind||' '||cs.label,80),'startsAt',cs.starts_at) order by cs.starts_at,cs.id)
   from app_private.church_services cs where cs.status='scheduled'
    and (cs.starts_at at time zone 'America/Los_Angeles')::date between today-14 and today+14
    and not exists(select 1 from app_private.gg_services g where g.group_id=cg and g.church_service_id=cs.id and g.cancelled_at is null)),'[]'::jsonb)
   else '[]'::jsonb end,$o$;
begin
 fn:='app_private.group_hub_command(jsonb)'::regprocedure;definition:=pg_get_functiondef(fn);
 n:=(length(definition)-length(replace(definition,old_create,'')))/length(old_create);
 if n<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (service create)',fn;end if;
 execute replace(definition,old_create,new_create);

 fn:='app_private.group_hub_workspace(uuid)'::regprocedure;definition:=pg_get_functiondef(fn);
 n:=(length(definition)-length(replace(definition,old_title,'')))/length(old_title);
 if n<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (services)',fn;end if;
 n:=(length(definition)-length(replace(definition,old_manage,'')))/length(old_manage);
 if n<>1 then raise exception 'Our Group reviewed function changed; manual review required: % (church services)',fn;end if;
 execute replace(replace(definition,old_title,new_title),old_manage,new_manage);
end $patch$;

-- A service opened from the shared list follows it: a new date, time or name is copied over, and a cancelled
-- church service cancels the attendance session (its marks stay, as with a leader's Remove).
create function app_private.gg_church_service_follow() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='cancelled' then
  update app_private.gg_services set cancelled_at=clock_timestamp() where church_service_id=new.id and cancelled_at is null;
 else
  update app_private.gg_services set service_on=(new.starts_at at time zone 'America/Los_Angeles')::date,title=left(new.kind||' '||new.label,80)
   where church_service_id=new.id and cancelled_at is null
    and (service_on,title) is distinct from ((new.starts_at at time zone 'America/Los_Angeles')::date,left(new.kind||' '||new.label,80));
 end if;
 return null;
end $$;
create trigger gg_church_services_follow after update on app_private.church_services
 for each row execute function app_private.gg_church_service_follow();

-- og-s01: Going answers feed the private calendar link, only while the member may still see the event (the same
-- rule as the hub: placement, unit and leadership). Times are Las Vegas local; one with a start but no end shows as
-- one hour. An event with no start time stays out of the link until the link can carry all-day items.
-- Who may see an event, for the calendar rows. The same rule as app_private.gg_reads_event (placement group or unit,
-- unit and group leaders), but a placement or appointment counts from the moment it is written (clock_timestamp)
-- rather than from the start of the transaction, so the re-check that runs inside a move already sees the new one.
create function app_private.gg_calendar_sees(p_member uuid,e app_private.gg_events) returns boolean language sql stable set search_path='' as $$
 with pl as (select p.group_id,p.unit_id from public.member_placements p
   join public.church_groups g on g.id=p.group_id and g.is_active
   join public.age_categories c on c.id=g.age_category_id and c.is_active
   left join public.church_units u on u.id=p.unit_id
   where p.member_id=p_member and p.ended_at is null and p.started_at<=clock_timestamp()
    and (p.unit_id is null or (u.group_id=p.group_id and u.is_active)) limit 1),
 lead as (select r.role_key,coalesce(r.unit_id,r.group_id) scope from app_private.role_assignments r
   join public.members m on m.id=r.member_id and m.status='active'
   where r.member_id=p_member and r.ended_at is null and r.appointed_at<=clock_timestamp() and r.role_key in ('group_leader','unit_leader'))
 select coalesce(exists(select 1 from lead where role_key='group_leader' and scope=e.group_id)
  or case when e.unit_id is null then exists(select 1 from pl where pl.group_id=e.group_id)
   else exists(select 1 from public.church_units u where u.id=e.unit_id and u.group_id=e.group_id and u.is_active)
    and (exists(select 1 from pl where pl.unit_id=e.unit_id) or exists(select 1 from lead where role_key='unit_leader' and scope=e.unit_id)) end,false) $$;
create function app_private.gg_sync_event_activities(p_event uuid) returns void language plpgsql set search_path='' as $$
declare e app_private.gg_events;starts timestamptz;ends timestamptz;begin
 select * into e from app_private.gg_events where id=p_event;
 if e.id is null then return;end if;
 update app_private.module_activities x set status='cancelled'
  where x.module_id=app_private.gg_module_id() and x.external_reference like 'gg-event:'||e.id||':%' and x.status='scheduled'
   and (e.cancelled_at is not null or e.start_time is null
    or not app_private.gg_calendar_sees(split_part(x.external_reference,':',3)::uuid,e)
    or not exists(select 1 from app_private.gg_rsvps r where r.event_id=e.id and r.answer='going'
     and r.member_id::text=split_part(x.external_reference,':',3)));
 if e.cancelled_at is not null or e.start_time is null then return;end if;
 starts:=(e.starts_on+e.start_time) at time zone 'America/Los_Angeles';
 ends:=case when e.end_time is not null then (e.starts_on+e.end_time) at time zone 'America/Los_Angeles' else starts+interval '1 hour' end;
 -- A wall time that falls in the spring-forward gap can collapse onto the start; keep the row valid.
 if ends<=starts then ends:=starts+interval '1 hour';end if;
 insert into app_private.module_activities(module_id,recipient_member_id,title,context,location_label,begins_at,ends_at,status,external_reference)
 select app_private.gg_module_id(),r.member_id,e.title,'Our Group event',left(e.place,140),starts,ends,'scheduled','gg-event:'||e.id||':'||r.member_id
  from app_private.gg_rsvps r where r.event_id=e.id and r.answer='going' and app_private.gg_calendar_sees(r.member_id,e)
 on conflict (module_id,external_reference) where external_reference is not null do update
  set title=excluded.title,context=excluded.context,location_label=excluded.location_label,begins_at=excluded.begins_at,ends_at=excluded.ends_at,status='scheduled';
end $$;
create function app_private.gg_event_activity_trigger() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='gg_rsvps' then perform app_private.gg_sync_event_activities(case when tg_op='DELETE' then old.event_id else new.event_id end);
 else perform app_private.gg_sync_event_activities(new.id);end if;
 return null;
end $$;
-- A change of placement or leadership re-checks that member's answered events, so a member who moves to another
-- group or unit stops receiving the old one's events (and gets them back if they return).
create function app_private.gg_recheck_member_events(p_member uuid) returns void language plpgsql set search_path='' as $$
declare ev uuid;begin
 for ev in select distinct r.event_id from app_private.gg_rsvps r join app_private.gg_events e on e.id=r.event_id
  where r.member_id=p_member and r.answer='going' and e.cancelled_at is null and e.starts_on>=app_private.gg_today()-1
 loop perform app_private.gg_sync_event_activities(ev);end loop;
end $$;
create function app_private.gg_member_access_trigger() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op in ('UPDATE','DELETE') and old.member_id is not null then perform app_private.gg_recheck_member_events(old.member_id);end if;
 if tg_op in ('INSERT','UPDATE') and new.member_id is not null and (tg_op='INSERT' or new.member_id is distinct from old.member_id) then
  perform app_private.gg_recheck_member_events(new.member_id);end if;
 return null;
end $$;
create trigger gg_placements_calendar after insert or update or delete on public.member_placements
 for each row execute function app_private.gg_member_access_trigger();
create trigger gg_roles_calendar after insert or update or delete on app_private.role_assignments
 for each row execute function app_private.gg_member_access_trigger();
create trigger gg_rsvps_calendar after insert or update or delete on app_private.gg_rsvps
 for each row execute function app_private.gg_event_activity_trigger();
create trigger gg_events_calendar after update on app_private.gg_events
 for each row execute function app_private.gg_event_activity_trigger();
-- Going answers given before this migration reach the link too (upcoming, not cancelled events only).
do $backfill$ declare ev uuid;begin
 for ev in select distinct r.event_id from app_private.gg_rsvps r join app_private.gg_events e on e.id=r.event_id
  where r.answer='going' and e.cancelled_at is null and e.starts_on>=app_private.gg_today()-1
 loop perform app_private.gg_sync_event_activities(ev);end loop;
end $backfill$;
revoke all on function app_private.gg_calendar_sees(uuid,app_private.gg_events),app_private.gg_sync_event_activities(uuid),app_private.gg_church_service_follow(),app_private.gg_event_activity_trigger(),
 app_private.gg_recheck_member_events(uuid),app_private.gg_member_access_trigger() from public,anon,authenticated,service_role;
commit;
