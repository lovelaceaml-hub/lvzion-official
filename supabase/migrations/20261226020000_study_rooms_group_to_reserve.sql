-- Study Rooms: a new time needs a group (project coordinator's decision, 2026-12-24, reversible; not a decision by Anthony).
-- Every signed-in member still sees the free times. Reserving, moving a booking to another time and priority booking need a
-- current group, or a leader appointment, or room manager access. Existing bookings are not touched: their owner can still
-- cancel them or end them early. Undo: scripts/rollback/study-rooms-group-to-reserve.sql.
begin;

create function app_private.study_can_reserve(p_member uuid) returns boolean
 language sql stable set search_path='' as $$
 select app_private.study_placed(p_member) or app_private.study_leader_access(p_member) or app_private.study_is_manager(p_member)
$$;
revoke all on function app_private.study_can_reserve(uuid) from public,anon,authenticated,service_role;

create or replace function app_private.study_room_command(p_command jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare act text:=coalesce(p_command->>'action','');a uuid;before app_private.study_bookings%rowtype;result_data jsonb;
begin
 perform pg_advisory_xact_lock(741085);
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>8192 then raise exception 'Invalid command' using errcode='22023';end if;
 perform app_private.study_clear_old_details();
 if act='notice_seen' then return app_private.study_notice_seen(p_command);end if;
 if act='note' then return app_private.study_room_note(p_command);end if;
 if not coalesce((select g.bookings_open from app_private.study_booking_activation g where g.id=true),false)
    and act not in ('cancel','end_early','release') then
  raise exception 'Reservations are paused' using errcode='42501';
 end if;
 if act not in ('cancel','end_early','release') and not app_private.study_switch_ready() then
  raise exception 'Booking here has not opened yet' using errcode='22023';
 end if;
 -- A new time needs a group (coordinator's decision, 2026-12-24). Leaders and room managers always may. Cancel, end early,
 -- release and a retry of a request already accepted never reach this. A signed-out or shut account is refused further down.
 a:=app_private.current_member_id();
 if act not in ('cancel','end_early','release') and app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001')
    and not app_private.study_can_reserve(a)
    and not exists(select 1 from app_private.study_request_receipts r where r.member_id=a and r.request_id::text=lower(p_command->>'requestId')) then
  raise exception 'A group is needed to reserve' using errcode='42501';
 end if;
 if act='release' then return app_private.study_room_release(p_command);end if;
 if act='takeover_preview' then return app_private.study_takeover_preview(p_command);end if;
 if act='takeover' then return app_private.study_room_takeover(p_command);end if;
 if act in ('cancel','end_early','reschedule') and coalesce(p_command->>'bookingId','')~*'^[0-9a-f-]{36}$' then
  select * into before from app_private.study_bookings where id=(p_command->>'bookingId')::uuid;
 end if;
 result_data:=app_private.study_room_command_open_impl(p_command);
 -- A manager's change to someone else's booking always reaches that member.
 if before.id is not null and before.member_id<>a and before.purpose<>'hold' then
  perform app_private.study_notify(before.id,case when act='reschedule' then 'changed' else 'released' end,p_command->>'reason',
   'change:'||a||':'||(p_command->>'requestId'));
 end if;
 return result_data;
end $$;

create or replace function app_private.study_room_schedule(p_day date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result_data jsonb;a uuid:=app_private.current_member_id();mgr boolean;placed boolean;g app_private.study_booking_activation%rowtype;
begin
 result_data:=app_private.study_room_schedule_open_impl(p_day);
 mgr:=app_private.study_is_manager(a);placed:=app_private.study_placed(a);
 select * into g from app_private.study_booking_activation where id;
 result_data:=jsonb_set(result_data,'{bookings}',coalesce((select jsonb_agg(case
   when mgr then x||jsonb_strip_nulls(jsonb_build_object('note',(select n.note from app_private.study_booking_notes n where n.booking_id=b.id)))
   when (x->>'mine')::boolean or (x->>'hold')::boolean or not placed then x
   else x||jsonb_strip_nulls(jsonb_build_object('label',app_private.study_short_name(b.member_id,b.book_day),'purpose',b.purpose,
    'detail',case when b.purpose='other' then b.private_detail end,'shared',true)) end order by o)
  from jsonb_array_elements(result_data->'bookings') with ordinality t(x,o) join app_private.study_bookings b on b.id=(x->>'id')::uuid),'[]'::jsonb));
 return result_data||jsonb_build_object('startGrace',app_private.study_start_grace(),'firstDay',app_private.study_first_day(),
  'bookingsOpen',coalesce(g.bookings_open,false),'ready',app_private.study_switch_ready(),
  'takeover',coalesce(g.takeover_on,false) and app_private.study_switch_ready(),'placed',placed,'canReserve',placed or mgr or app_private.study_leader_access(a),
  'notices',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'reason',n.reason,'createdAt',n.created_at)||n.detail order by n.created_at desc)
   from (select * from app_private.study_notices where member_id=a and seen_at is null and created_at>clock_timestamp()-interval '30 days'
    order by created_at desc limit 20) n),'[]'::jsonb));
end $$;

commit;
