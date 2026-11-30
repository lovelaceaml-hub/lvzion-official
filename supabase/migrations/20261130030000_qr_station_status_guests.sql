begin;

-- Lobby stations: status now carries the whole guest list (sorted by name, no contact
-- details), so a tablet refreshes with one request. The unused find action and recent
-- arrivals list are removed; list remains as an alias of the guest list. Walk-ins now lock
-- the event row before the capacity check (two tablets cannot overbook the last seats) and
-- stations together may add at most 80 walk-in attendees per hour, which bounds ticket email
-- from a leaked PIN.
create or replace function app_private.concert_station(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  event app_private.concert_events;
  ticket app_private.concert_tickets;
  action text := p->>'action';
  station text := left(coalesce(nullif(btrim(p->>'station'), ''), 'Lobby station'), 40);
  name text := btrim(coalesce(p->>'name', ''));
  digest text;
  entry jsonb;
  lead uuid;
  v_email text := lower(btrim(coalesce(p->>'email', '')));
  v_inviter text := btrim(coalesce(p->>'inviterName', ''));
  idx integer := 0;
  guests jsonb;
begin
  select * into event from app_private.concert_events e where e.status = 'active';
  if action in ('status', 'list') and event.id is not null then
    guests := coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.guest_name, 'partySize', t.party_size,
        'checkedInAt', t.checked_in_at,
        'vip', exists(select 1 from app_private.concert_named_invites i where i.ticket_id = coalesce(t.registration_id, t.id) and i.vip is not null))
      order by lower(t.guest_name), t.id)
      from app_private.concert_tickets t where t.event_id = event.id and t.status = 'active'), '[]'::jsonb);
  end if;
  if action = 'list' then return coalesce(guests, '[]'::jsonb); end if;
  if action = 'status' then
    return jsonb_build_object('event', case when event.id is not null then app_private.concert_event_json(event) end,
      'expected', jsonb_array_length(coalesce(guests, '[]'::jsonb)),
      'arrived', (select count(*) from jsonb_array_elements(coalesce(guests, '[]'::jsonb)) g where g->>'checkedInAt' is not null),
      'guests', coalesce(guests, '[]'::jsonb));
  end if;
  if event.id is null then raise exception 'No active concert' using errcode = '23514'; end if;

  if action = 'scan' then
    digest := p->>'digest';
    if digest is null or digest !~ '^[0-9a-f]{64}$' then return jsonb_build_object('result', 'invalid'); end if;
    select * into ticket from app_private.concert_tickets where token_digest = digest for update;
    if not found then return jsonb_build_object('result', 'invalid'); end if;
  elsif action = 'check' then
    select * into ticket from app_private.concert_tickets t where t.id = (p->>'id')::uuid and t.event_id = event.id for update;
    if not found then return jsonb_build_object('result', 'invalid'); end if;
  elsif action = 'walk' then
    -- Walk-ins give the same details as the public guest form: every attendee's name,
    -- an email for the tickets and who invited them. The whole party is checked in at once.
    if jsonb_typeof(p->'tickets') is distinct from 'array' or jsonb_array_length(p->'tickets') not between 1 and 10
      or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' or char_length(v_inviter) not between 1 and 120 then
      raise exception 'Invalid walk-in' using errcode = '22023';
    end if;
    name := btrim(coalesce(p->'tickets'->0->>'name', ''));
    lead := (p->'tickets'->0->>'id')::uuid;
    if char_length(name) < 2 or lead is null then raise exception 'Name required' using errcode = '22023'; end if;
    if exists(select 1 from app_private.concert_tickets t where t.event_id = event.id and t.status = 'active' and lower(t.email) = v_email) then
      raise exception 'Email registered' using errcode = 'LVZDE';
    end if;
    if p->>'confirm' is distinct from 'true' and exists(select 1 from app_private.concert_tickets t
      where t.event_id = event.id and t.status = 'active' and lower(t.guest_name) = lower(name)) then
      raise exception 'Matching guest' using errcode = 'LVZDM';
    end if;
    perform 1 from app_private.concert_events e where e.id = event.id for update;
    if (select count(*) from app_private.concert_audit a where a.event_id = event.id and a.operation = 'rsvp_guest'
        and a.detail->>'via' = 'station' and a.created_at > clock_timestamp() - interval '1 hour') + jsonb_array_length(p->'tickets') > 80 then
      raise exception 'Walk-in limit' using errcode = 'LVZWL';
    end if;
    if not app_private.concert_has_room(event.id, jsonb_array_length(p->'tickets')) then raise exception 'Concert full' using errcode = 'LVZCF'; end if;
    for entry in select value from jsonb_array_elements(p->'tickets') loop
      if char_length(btrim(coalesce(entry->>'name', ''))) < 2 then raise exception 'Name required' using errcode = '22023'; end if;
      insert into app_private.concert_tickets(id, event_id, token_digest, guest_name, email, registration_id, guest_inviter_name,
          checked_in_at, checked_in_station)
        values ((entry->>'id')::uuid, event.id, entry->>'digest', btrim(entry->>'name'), case when idx = 0 then v_email end, lead, v_inviter,
          clock_timestamp(), station);
      insert into app_private.concert_audit(event_id, ticket_id, operation, detail)
        values (event.id, (entry->>'id')::uuid, 'rsvp_guest', jsonb_build_object('via', 'station', 'station', station)),
               (event.id, (entry->>'id')::uuid, 'checkin', jsonb_build_object('via', 'station', 'station', station));
      idx := idx + 1;
    end loop;
    insert into app_private.concert_mail(kind, reference_id) values ('tickets', lead);
    return jsonb_build_object('result', 'ok', 'ticketId', lead, 'name', name, 'partySize', idx,
      'checkedInAt', clock_timestamp(), 'vip', false, 'delivery', lead);
  else
    raise exception 'Invalid station action' using errcode = '22023';
  end if;

  if ticket.status <> 'active' then return jsonb_build_object('result', 'cancelled', 'name', ticket.guest_name); end if;
  if ticket.event_id is distinct from event.id then return jsonb_build_object('result', 'other_event', 'name', ticket.guest_name); end if;
  if ticket.checked_in_at is not null then
    return jsonb_build_object('result', 'already', 'ticketId', ticket.id, 'name', ticket.guest_name,
      'partySize', ticket.party_size, 'checkedInAt', ticket.checked_in_at,
      'vip', exists(select 1 from app_private.concert_named_invites i where i.ticket_id = coalesce(ticket.registration_id, ticket.id) and i.vip is not null));
  end if;
  update app_private.concert_tickets set checked_in_at = clock_timestamp(), checked_in_station = station
    where id = ticket.id returning * into ticket;
  insert into app_private.concert_audit(event_id, ticket_id, operation, detail)
    values (ticket.event_id, ticket.id, 'checkin', jsonb_build_object('via', 'station', 'station', station));
  return jsonb_build_object('result', 'ok', 'ticketId', ticket.id, 'name', ticket.guest_name, 'partySize', ticket.party_size,
    'checkedInAt', ticket.checked_in_at,
    'vip', exists(select 1 from app_private.concert_named_invites i where i.ticket_id = coalesce(ticket.registration_id, ticket.id) and i.vip is not null));
end $$;

revoke all on function public.concert_station(jsonb), app_private.concert_station(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.concert_station(jsonb), app_private.concert_station(jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
