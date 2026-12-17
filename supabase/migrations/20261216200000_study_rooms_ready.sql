-- Study Rooms: ready for members to book here (Anthony, 2026-12-15 plan; docs/plans/ONE-CHURCH-APP.md).
-- Additive. Needs only the Study Rooms migrations and 20261024170000_open_access_group_placement.
-- 1. Grace: a free time slot can still be reserved for 20 minutes after it begins (a setting; 0 turns it off).
-- 2. Privacy: every other member's booking reads "Reserved". Only reservation managers see names.
-- 3. Lobby TV: today's room bookings as room name and time only, for the server (service_role) only.
-- 4. Owner settings: pause or open booking, the grace on or off, and named reservation managers.
-- Nothing here changes a booking, a grant, the calendar or the booking pause.
-- Rollback: redeploy the earlier app build; it ignores all of this. Set start_grace_minutes to 0 to
-- drop only the grace. Keep the column, grants and audit rows.
begin;

alter table app_private.study_booking_activation add column start_grace_minutes integer not null default 20
 check(start_grace_minutes between 0 and 29);

create function app_private.study_start_grace() returns integer
 language sql stable set search_path='' as $$
 select coalesce((select g.start_grace_minutes from app_private.study_booking_activation g where g.id),0)
$$;
revoke all on function app_private.study_start_grace() from public,anon,authenticated,service_role;

-- Patch the reviewed functions in place, and stop if any of them is not the version reviewed here.
do $patch$
declare item record;definition text;found_count integer;
begin
 for item in select * from (values
  ('app_private.study_room_command_r1(jsonb)'::regprocedure,
   'd+make_interval(mins=>s)<local_now','d+make_interval(mins=>s+app_private.study_start_grace())<local_now'),
  -- One clock for every booking rule, so the grace ends at the same instant in each check.
  ('app_private.study_room_command_r1(jsonb)'::regprocedure,
   'now_at:=clock_timestamp()','now_at:=app_private.study_clock()'),
  ('app_private.study_room_command_r2(jsonb)'::regprocedure,
   'd+make_interval(mins=>s)<local_time','d+make_interval(mins=>s+app_private.study_start_grace())<local_time'),
  -- Wait for the booking lock before reading the pause, so nothing is booked after a pause is saved.
  ('app_private.study_room_command(jsonb)'::regprocedure,
   E'begin\n if not coalesce((select g.bookings_open',E'begin\n perform pg_advisory_xact_lock(741085);\n if not coalesce((select g.bookings_open'),
  ('app_private.study_room_schedule_r2(date)'::regprocedure,
   'when mgr or exists(select 1 from public.member_placements mine join public.member_placements other on other.group_id=mine.group_id where mine.member_id=a and other.member_id=b.member_id and mine.ended_at is null and other.ended_at is null) then m.display_name',
   'when mgr then m.display_name')
 ) v(fn,old_piece,new_piece) loop
  definition:=pg_get_functiondef(item.fn);
  found_count:=(length(definition)-length(replace(definition,item.old_piece,'')))/length(item.old_piece);
  if found_count<>1 then raise exception 'Study Rooms reviewed function changed; manual review required: %',item.fn;end if;
  execute replace(definition,item.old_piece,item.new_piece);
 end loop;
end $patch$;

create or replace function app_private.study_room_schedule(p_day date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result_data jsonb;
begin
 result_data:=app_private.study_room_schedule_open_impl(p_day);
 return result_data||jsonb_build_object('startGrace',app_private.study_start_grace(),'bookingsOpen',
  coalesce((select g.bookings_open from app_private.study_booking_activation g where g.id=true),false));
end $$;

-- Today's room bookings for the Church Display. Room and time only: no member, purpose, reason or id,
-- and a hold looks like any other booking. Whiteboards and TVs are left out.
create function public.study_rooms_tv_today() returns jsonb
 language sql stable security definer set search_path='' as $$
 with today as (select (app_private.study_clock() at time zone 'America/Los_Angeles')::date d),
 booked as (
  select left(btrim(r.name),40) room,r.sort_order,b.start_min,coalesce(b.released_from,b.end_min) end_min
  from today join app_private.study_bookings b on b.book_day=today.d and b.state in ('confirmed','ended')
  join app_private.study_booking_resources br on br.booking_id=b.id
  join app_private.study_resources r on r.id=br.resource_id and r.kind='room'
  order by b.start_min,r.sort_order,r.id limit 60
 )
 select jsonb_build_object('date',(select d::text from today),'bookings',coalesce((select jsonb_agg(jsonb_build_object(
  'room',room,
  'start',to_char(make_interval(mins=>start_min),'HH24:MI'),
  'end',to_char(make_interval(mins=>end_min),'HH24:MI')
 ) order by start_min,sort_order,room) from booked),'[]'::jsonb))
$$;
revoke all on function public.study_rooms_tv_today() from public,anon,authenticated;
grant execute on function public.study_rooms_tv_today() to service_role;

-- The owner's settings. Reservation managers are named members with a manager grant, never a shared PIN.
-- Each action sets a state, so a repeat changes nothing and writes no second audit event.
create function app_private.study_room_settings(p_command jsonb default null) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 study constant uuid:='91000000-0000-4000-8000-000000000001';
 actor uuid;act text;field text;target uuid;flag boolean;gate app_private.study_booking_activation%rowtype;
 held app_private.module_access_grants%rowtype;at_time timestamptz;
begin
 -- The same lock as bookings and member changes, so a pause never races a booking.
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.current_member_id();
 if actor is null or not app_private.module_allowed(actor,study) or not app_private.is_owner(actor)
 then raise exception 'Owner required' using errcode='42501';end if;
 if p_command is not null then
  if jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>1024 then raise exception 'Invalid settings' using errcode='22023';end if;
  act:=p_command->>'action';
  field:=case act when 'booking.set' then 'on' when 'grace.set' then 'on' when 'manager.add' then 'memberId' when 'manager.remove' then 'memberId' end;
  if field is null or not p_command ? field or exists(select 1 from jsonb_object_keys(p_command) k where k not in ('action',field))
   or jsonb_typeof(p_command->field)<>(case field when 'on' then 'boolean' else 'string' end)
  then raise exception 'Invalid settings' using errcode='22023';end if;
  at_time:=clock_timestamp();
  if field='on' then
   flag:=(p_command->>'on')::boolean;
   select * into gate from app_private.study_booking_activation where id for update;
   if act='booking.set' and gate.bookings_open<>flag then
    update app_private.study_booking_activation set bookings_open=flag,updated_at=at_time,
     opened_at=case when flag then at_time else opened_at end,opened_by=case when flag then actor else opened_by end where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.booking.set',case when flag then 'Study Rooms booking opened by the owner' else 'Study Rooms booking paused by the owner' end,
      jsonb_build_object('bookingsOpen',gate.bookings_open),jsonb_build_object('bookingsOpen',flag));
   elsif act='grace.set' and (gate.start_grace_minutes>0)<>flag then
    update app_private.study_booking_activation set start_grace_minutes=case when flag then 20 else 0 end,updated_at=at_time where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.grace.set','Study Rooms start grace changed by the owner',
      jsonb_build_object('startGrace',gate.start_grace_minutes),jsonb_build_object('startGrace',case when flag then 20 else 0 end));
   end if;
  else
   begin target:=(p_command->>'memberId')::uuid;exception when others then raise exception 'Invalid member' using errcode='22023';end;
   if app_private.is_owner(target) then raise exception 'The owner always manages' using errcode='22023';end if;
   select * into held from app_private.module_access_grants where member_id=target and module_id=study and ended_at is null for update;
   if act='manager.add' and held.permission is distinct from 'manager' then
    -- Only a member who can sign in and is active may manage.
    if not app_private.has_member_account(target) or not exists(select 1 from public.members m where m.id=target and m.status='active')
    then raise exception 'Invalid member' using errcode='22023';end if;
    if held.id is not null then update app_private.module_access_grants set ended_at=at_time,ended_by=actor where id=held.id;end if;
    insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at)
     values(target,study,'manager','Study Rooms manager named by the owner',actor,now());
    insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,before_state,after_state)
     values(actor,'study_rooms.manager.add',target,'Study Rooms manager named by the owner',
      jsonb_build_object('permission',held.permission),jsonb_build_object('permission','manager'));
   elsif act='manager.remove' and held.permission='manager' then
    update app_private.module_access_grants set ended_at=at_time,ended_by=actor where id=held.id;
    insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,before_state,after_state)
     values(actor,'study_rooms.manager.remove',target,'Study Rooms manager removed by the owner',
      jsonb_build_object('permission','manager'),jsonb_build_object('permission',null));
   end if;
  end if;
 end if;
 return jsonb_build_object(
  'bookingsOpen',coalesce((select bookings_open from app_private.study_booking_activation where id),false),
  'startGrace',app_private.study_start_grace(),
  'managers',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from app_private.module_access_grants g join public.members m on m.id=g.member_id
   where g.module_id=study and g.permission='manager' and g.ended_at is null and not app_private.is_owner(m.id)),'[]'::jsonb),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from public.members m where m.status='active' and app_private.has_member_account(m.id) and not app_private.is_owner(m.id)
    and not exists(select 1 from app_private.module_access_grants g where g.member_id=m.id and g.module_id=study and g.permission='manager' and g.ended_at is null)),'[]'::jsonb));
end $$;
create function public.study_room_settings(p_command jsonb default null) returns jsonb
 language sql security invoker set search_path='' as $$select app_private.study_room_settings(p_command)$$;
revoke all on function app_private.study_room_settings(jsonb),public.study_room_settings(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.study_room_settings(jsonb),public.study_room_settings(jsonb) to authenticated;

commit;
