begin;

-- Assisted registrations issue a door ticket without starting account setup.
alter table app_private.concert_registration_intake alter column email drop not null;

create function app_private.concert_register_assisted_member(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  event app_private.concert_events;
  intake jsonb := p->'intake';
  new_ticket_id uuid := (p->>'id')::uuid;
  attendee_name text := btrim(concat_ws(' ', intake->>'firstName', intake->>'lastName'));
  attendee_leader text := btrim(intake->>'leader');
begin
  if not app_private.concert_module_open() then
    raise exception 'Registration unavailable' using errcode = '42501';
  end if;
  if new_ticket_id is null or char_length(attendee_name) not between 2 and 120 or
      attendee_leader is null or char_length(attendee_leader) not between 1 and 120 then
    raise exception 'Invalid member details' using errcode = '22023';
  end if;
  perform app_private.concert_check_digest(p->>'digest');

  select * into event from app_private.concert_events e
    where e.id = (p->>'eventId')::uuid and e.status = 'active' and e.public_rsvp
    for update;
  if not found then raise exception 'Registration closed' using errcode = '23514'; end if;

  -- Only the original submission can retrieve the ticket without its QR link.
  if exists (
    select 1 from app_private.concert_tickets t
    join app_private.concert_registration_intake i on i.ticket_id = t.id
    where t.id = new_ticket_id and t.event_id = event.id and t.status = 'active'
      and t.token_digest = p->>'digest' and i.email is null
      and t.guest_name = attendee_name and i.leader_name = attendee_leader
  ) then
    return jsonb_build_object('tickets', app_private.concert_registration_records(new_ticket_id));
  end if;
  if not event.rsvp_open then raise exception 'Registration closed' using errcode = '23514'; end if;
  if exists (
    select 1 from app_private.concert_tickets t
    join app_private.concert_registration_intake i on i.ticket_id = t.id
    where t.event_id = event.id and t.status = 'active'
      and lower(t.guest_name) = lower(attendee_name) and lower(i.leader_name) = lower(attendee_leader)
  ) then
    return jsonb_build_object('existing', true);
  end if;
  if not app_private.concert_has_room(event.id, 1) then
    raise exception 'Concert full' using errcode = 'LVZCF';
  end if;

  insert into app_private.concert_tickets(id, event_id, token_digest, guest_name, registration_id)
    values (new_ticket_id, event.id, p->>'digest', attendee_name, new_ticket_id);
  insert into app_private.concert_registration_intake
    (ticket_id, church_title, first_name, last_name, zion_location, leader_name)
    values (new_ticket_id, intake->>'title', intake->>'firstName', intake->>'lastName', intake->>'location', attendee_leader);
  insert into app_private.concert_audit(event_id, ticket_id, operation, detail)
    values (event.id, new_ticket_id, 'rsvp_member', '{"via":"assisted"}');
  return jsonb_build_object('tickets', app_private.concert_registration_records(new_ticket_id));
end;
$$;

create function public.concert_register_assisted_member(p jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select app_private.concert_register_assisted_member(p);
$$;
revoke all on function app_private.concert_register_assisted_member(jsonb),
  public.concert_register_assisted_member(jsonb) from public, anon, authenticated, service_role;
grant execute on function app_private.concert_register_assisted_member(jsonb),
  public.concert_register_assisted_member(jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
