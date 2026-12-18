-- Our Group, slice 5 of the Group merge (thread B1, 2026-12-18): an event with no start time now reaches the
-- private calendar link as an all-day item (module_activities.all_day from 20261219061500_all_day_activities):
-- Las Vegas midnight to the next midnight, one row, since an Our Group event is one day. Timed events are unchanged.
-- Hosted: after 20261219054000_group_services_calendar and 20261219061500_all_day_activities.
-- Rollback: restore app_private.gg_sync_event_activities from 20261219054000 (untimed rows are then cancelled on
-- the next change to their event). No member data is added; existing Going answers on upcoming untimed events get
-- their calendar rows.
begin;

create or replace function app_private.gg_sync_event_activities(p_event uuid) returns void language plpgsql set search_path='' as $$
declare e app_private.gg_events;starts timestamptz;ends timestamptz;whole boolean;begin
 select * into e from app_private.gg_events where id=p_event;
 if e.id is null then return;end if;
 update app_private.module_activities x set status='cancelled'
  where x.module_id=app_private.gg_module_id() and x.external_reference like 'gg-event:'||e.id||':%' and x.status='scheduled'
   and (e.cancelled_at is not null
    or not app_private.gg_calendar_sees(split_part(x.external_reference,':',3)::uuid,e)
    or not exists(select 1 from app_private.gg_rsvps r where r.event_id=e.id and r.answer='going'
     and r.member_id::text=split_part(x.external_reference,':',3)));
 if e.cancelled_at is not null then return;end if;
 whole:=e.start_time is null;
 if whole then
  starts:=e.starts_on::timestamp at time zone 'America/Los_Angeles';
  ends:=(e.starts_on+1)::timestamp at time zone 'America/Los_Angeles';
 else
  starts:=(e.starts_on+e.start_time) at time zone 'America/Los_Angeles';
  ends:=case when e.end_time is not null then (e.starts_on+e.end_time) at time zone 'America/Los_Angeles' else starts+interval '1 hour' end;
  -- A wall time that falls in the spring-forward gap can collapse onto the start; keep the row valid.
  if ends<=starts then ends:=starts+interval '1 hour';end if;
 end if;
 insert into app_private.module_activities(module_id,recipient_member_id,title,context,location_label,begins_at,ends_at,status,external_reference,all_day)
 select app_private.gg_module_id(),r.member_id,e.title,'Our Group event',left(e.place,140),starts,ends,'scheduled','gg-event:'||e.id||':'||r.member_id,whole
  from app_private.gg_rsvps r where r.event_id=e.id and r.answer='going' and app_private.gg_calendar_sees(r.member_id,e)
 on conflict (module_id,external_reference) where external_reference is not null do update
  set title=excluded.title,context=excluded.context,location_label=excluded.location_label,begins_at=excluded.begins_at,ends_at=excluded.ends_at,
   all_day=excluded.all_day,status='scheduled';
end $$;
revoke all on function app_private.gg_sync_event_activities(uuid) from public,anon,authenticated,service_role;

-- Going answers on upcoming events with no start time get their rows now.
do $backfill$ declare ev uuid;begin
 for ev in select distinct r.event_id from app_private.gg_rsvps r join app_private.gg_events e on e.id=r.event_id
  where r.answer='going' and e.cancelled_at is null and e.start_time is null and e.starts_on>=app_private.gg_today()-1
 loop perform app_private.gg_sync_event_activities(ev);end loop;
end $backfill$;
commit;
