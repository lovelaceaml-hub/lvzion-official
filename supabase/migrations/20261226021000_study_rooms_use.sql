-- Room use numbers for room managers (Anthony's plan choice sr-s05, "Room use insights for managers").
-- One new read, no tables. Counts and hours only: no names, purposes, details, reasons or booking ids.
-- It reads bookings of rooms made here. Holds are left out. Nothing about booking or the switch dates changes.
-- Rollback: scripts/rollback/study-rooms-use.sql.
begin;

-- The last 4, 8 or 12 whole weeks, ending yesterday.
create function app_private.study_room_use(p_weeks integer) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();last_day date;first_day date;
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') or not app_private.study_is_manager(a)
 then raise exception 'Reservation manager required' using errcode='42501';end if;
 if p_weeks is null or p_weeks not in (4,8,12) then raise exception 'Choose 4, 8 or 12 weeks' using errcode='22023';end if;
 last_day:=(app_private.study_clock() at time zone 'America/Los_Angeles')::date-1;first_day:=last_day-7*p_weeks+1;
 return (with booked as materialized (
   select b.id,b.member_id,b.book_day,b.state,b.start_min,coalesce(b.released_from,b.end_min) end_min,r.id room_id
   from app_private.study_bookings b join app_private.study_booking_resources br on br.booking_id=b.id
   join app_private.study_resources r on r.id=br.resource_id and r.kind='room'
   where b.book_day between first_day and last_day and b.purpose<>'hold'),
  used as (select * from booked where state in ('confirmed','ended')),
  slots as (select u.room_id,u.book_day,m from used u cross join lateral generate_series(u.start_min,u.end_min-30,30) m),
  -- One line per booking: moved, shortened or replaced by a priority booking; released or ended by a manager; or neither.
  change as (select b.id,b.state,
    exists(select 1 from app_private.study_audit x where x.booking_id=b.id and x.action like 'takeover.%') bumped,
    exists(select 1 from app_private.study_audit x where x.booking_id=b.id and x.action in ('cancel','end_early') and x.actor_id<>b.member_id) released
   from booked b)
  select jsonb_build_object('weeks',p_weeks,'from',first_day,'to',last_day,
   'bookings',(select count(*) from used),'minutes',(select count(*)*30 from slots),
   'cancelled',(select count(*) from change where state='cancelled' and not bumped and not released),
   'released',(select count(*) from change where released and not bumped),
   'bumped',(select count(*) from change where bumped),
   -- Sunday first; minutes booked on that weekday.
   'days',(select jsonb_agg((select count(*)*30 from slots where extract(dow from book_day)=d) order by d) from generate_series(0,6) d),
   -- Minutes booked in each hour from 10 AM to 10 PM.
   'hours',(select jsonb_agg((select count(*)*30 from slots where m/60=h) order by h) from generate_series(10,22) h),
   'rooms',coalesce((select jsonb_agg(jsonb_build_object('name',r.name,'bookings',(select count(*) from used u where u.room_id=r.id),
     'minutes',(select count(*)*30 from slots s where s.room_id=r.id)) order by r.sort_order,r.id)
    from app_private.study_resources r where r.kind='room' and (r.active or exists(select 1 from used u where u.room_id=r.id))),'[]'::jsonb)));
end $$;
create function public.study_room_use(p_weeks integer) returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.study_room_use(p_weeks)$$;
revoke all on function app_private.study_room_use(integer),public.study_room_use(integer) from public,anon,authenticated,service_role;
grant execute on function app_private.study_room_use(integer),public.study_room_use(integer) to authenticated;
commit;
