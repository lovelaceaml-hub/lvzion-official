-- Study Rooms: the first day that can be booked here (docs/plans/ONE-CHURCH-APP.md, item 7).
-- Members still book at the old address. Until the owner's chosen day, only the old address may take a
-- booking, so one room is never booked twice around the switch. Off by default: with no day set nothing changes.
-- Additive. Needs 20261216200000_study_rooms_ready.
-- 1. A nullable first day beside the booking pause. It stops counting by itself once that day arrives.
-- 2. The booking function refuses every reserve, hold and reschedule to an earlier day, for managers and the
--    owner too. Cancel and End early keep working, and an early booking can move to an allowed day.
-- 3. The schedule and the owner's settings return it, and the owner can set or clear it (audited).
-- Nothing here changes a booking, a grant, the calendar, the grace or the booking pause.
-- Rollback: clear the day first (owner settings), then redeploy the earlier app build; it ignores all of this.
begin;

alter table app_private.study_booking_activation add column first_book_day date;

create function app_private.study_first_day() returns date
 language sql stable set search_path='' as $$
 select g.first_book_day from app_private.study_booking_activation g
 where g.id and g.first_book_day>(app_private.study_clock() at time zone 'America/Los_Angeles')::date
$$;
revoke all on function app_private.study_first_day() from public,anon,authenticated,service_role;

-- Patch the reviewed booking function in place, and stop if it is not the version reviewed here. The check
-- runs after sign-in, the shared lock, receipt replay and the version check, and before closures or taken times are looked up.
do $patch$
declare
 fn constant regprocedure:='app_private.study_room_command_open_impl(jsonb)'::regprocedure;
 old_piece constant text:='d:=(p_command->>''day'')::date;s:=(p_command->>''start'')::integer;e:=(p_command->>''end'')::integer;';
 new_piece constant text:='
  if d<app_private.study_first_day() then raise exception ''Booking here starts later'' using errcode=''22023'';end if;';
 definition text;found_count integer;
begin
 definition:=pg_get_functiondef(fn);
 found_count:=(length(definition)-length(replace(definition,old_piece,'')))/length(old_piece);
 if found_count<>1 then raise exception 'Study Rooms reviewed function changed; manual review required: %',fn;end if;
 execute replace(definition,old_piece,old_piece||new_piece);
end $patch$;

create or replace function app_private.study_room_schedule(p_day date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result_data jsonb;
begin
 result_data:=app_private.study_room_schedule_open_impl(p_day);
 return result_data||jsonb_build_object('startGrace',app_private.study_start_grace(),'firstDay',app_private.study_first_day(),'bookingsOpen',
  coalesce((select g.bookings_open from app_private.study_booking_activation g where g.id=true),false));
end $$;

-- The owner's settings, as in 20261216200000_study_rooms_ready plus firstDay.set, firstDay and earlyBookings.
-- create or replace keeps the existing grants.
create or replace function app_private.study_room_settings(p_command jsonb default null) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 study constant uuid:='91000000-0000-4000-8000-000000000001';
 actor uuid;act text;field text;target uuid;flag boolean;gate app_private.study_booking_activation%rowtype;
 held app_private.module_access_grants%rowtype;at_time timestamptz;today date;first_day date;
begin
 -- The same lock as bookings and member changes, so a pause never races a booking.
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.current_member_id();
 if actor is null or not app_private.module_allowed(actor,study) or not app_private.is_owner(actor)
 then raise exception 'Owner required' using errcode='42501';end if;
 if p_command is not null then
  if jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>1024 then raise exception 'Invalid settings' using errcode='22023';end if;
  act:=p_command->>'action';
  field:=case act when 'booking.set' then 'on' when 'grace.set' then 'on' when 'manager.add' then 'memberId' when 'manager.remove' then 'memberId' when 'firstDay.set' then 'day' end;
  if field is null or not p_command ? field or exists(select 1 from jsonb_object_keys(p_command) k where k not in ('action',field))
   or (jsonb_typeof(p_command->field)<>(case field when 'on' then 'boolean' else 'string' end)
    and not (field='day' and jsonb_typeof(p_command->field)='null'))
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
  elsif field='day' then
   today:=(app_private.study_clock() at time zone 'America/Los_Angeles')::date;
   if p_command->>'day' is not null then
    if p_command->>'day'!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid first day' using errcode='22023';end if;
    begin first_day:=(p_command->>'day')::date;exception when others then raise exception 'Invalid first day' using errcode='22023';end;
    if first_day<=today or first_day>today+365 then raise exception 'Invalid first day' using errcode='22023';end if;
   end if;
   select * into gate from app_private.study_booking_activation where id for update;
   -- Compare with the limit in force, so clearing a day that has already arrived writes nothing.
   if app_private.study_first_day() is distinct from first_day then
    update app_private.study_booking_activation set first_book_day=first_day,updated_at=at_time where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.first_day.set',case when first_day is null then 'Study Rooms first bookable day cleared by the owner' else 'Study Rooms first bookable day set by the owner' end,
      jsonb_build_object('firstDay',gate.first_book_day),jsonb_build_object('firstDay',first_day));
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
  'firstDay',app_private.study_first_day(),
  -- Confirmed bookings and holds that have not finished and are dated before the first day.
  'earlyBookings',(select count(*) from app_private.study_bookings b where b.state='confirmed' and b.book_day<app_private.study_first_day()
   and b.book_day+make_interval(mins=>b.end_min)>app_private.study_clock() at time zone 'America/Los_Angeles'),
  'managers',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from app_private.module_access_grants g join public.members m on m.id=g.member_id
   where g.module_id=study and g.permission='manager' and g.ended_at is null and not app_private.is_owner(m.id)),'[]'::jsonb),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from public.members m where m.status='active' and app_private.has_member_account(m.id) and not app_private.is_owner(m.id)
    and not exists(select 1 from app_private.module_access_grants g where g.member_id=m.id and g.module_id=study and g.permission='manager' and g.ended_at is null)),'[]'::jsonb));
end $$;

commit;
