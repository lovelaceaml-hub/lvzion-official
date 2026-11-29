begin;

-- Shared lobby check-in stations (lvz.app/qr). A station unlocks with a PIN held in the
-- server environment and acts through this service-only function. Station check-ins are
-- recorded with the station's label instead of a member.
alter table app_private.concert_tickets
  add column checked_in_station text check (checked_in_station ~ '[^[:space:]]' and char_length(checked_in_station) <= 40);
alter table app_private.concert_tickets drop constraint concert_tickets_check;
alter table app_private.concert_tickets add constraint concert_tickets_check
  check ((checked_in_at is null) = (checked_in_by is null and checked_in_station is null));

-- Undo and other resets clear checked_in_at and checked_in_by; clear the station label too.
create function app_private.concert_clear_station() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checked_in_at is null then new.checked_in_station := null; end if;
  return new;
end $$;
create trigger concert_clear_station before insert or update on app_private.concert_tickets
  for each row execute function app_private.concert_clear_station();

create function app_private.concert_station(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  event app_private.concert_events;
  ticket app_private.concert_tickets;
  action text := p->>'action';
  station text := left(coalesce(nullif(btrim(p->>'station'), ''), 'Lobby station'), 40);
  name text := btrim(coalesce(p->>'name', ''));
  digest text;
begin
  select * into event from app_private.concert_events e where e.status = 'active';
  if action = 'status' then
    return jsonb_build_object('event', case when event.id is not null then app_private.concert_event_json(event) end,
      'expected', (select count(*) from app_private.concert_tickets t where t.event_id = event.id and t.status = 'active'),
      'arrived', (select count(*) from app_private.concert_tickets t where t.event_id = event.id and t.status = 'active' and t.checked_in_at is not null));
  end if;
  if event.id is null then raise exception 'No active concert' using errcode = '23514'; end if;

  if action = 'find' then
    if char_length(name) < 2 then return '[]'::jsonb; end if;
    return coalesce((select jsonb_agg(to_jsonb(r)) from (
      select t.id, t.guest_name as name, t.party_size as "partySize", t.checked_in_at as "checkedInAt",
        exists(select 1 from app_private.concert_named_invites i where i.ticket_id = coalesce(t.registration_id, t.id) and i.vip is not null) as vip
      from app_private.concert_tickets t where t.event_id = event.id and t.status = 'active'
        and strpos(lower(t.guest_name), lower(name)) > 0 order by lower(t.guest_name), t.id limit 12) r), '[]'::jsonb);
  end if;

  if action = 'scan' then
    digest := p->>'digest';
    if digest is null or digest !~ '^[0-9a-f]{64}$' then return jsonb_build_object('result', 'invalid'); end if;
    select * into ticket from app_private.concert_tickets where token_digest = digest for update;
    if not found then return jsonb_build_object('result', 'invalid'); end if;
  elsif action = 'check' then
    select * into ticket from app_private.concert_tickets t where t.id = (p->>'id')::uuid and t.event_id = event.id for update;
    if not found then return jsonb_build_object('result', 'invalid'); end if;
  elsif action = 'walk' then
    if char_length(name) < 2 then raise exception 'Name required' using errcode = '22023'; end if;
    if p->>'confirm' is distinct from 'true' and exists(select 1 from app_private.concert_tickets t
      where t.event_id = event.id and t.status = 'active' and lower(t.guest_name) = lower(name)) then
      raise exception 'Matching guest' using errcode = 'LVZDM';
    end if;
    if not app_private.concert_has_room(event.id, 1) then raise exception 'Concert full' using errcode = 'LVZCF'; end if;
    insert into app_private.concert_tickets(id, event_id, token_digest, guest_name)
      values ((p->>'id')::uuid, event.id, p->>'digest', name) returning * into ticket;
    insert into app_private.concert_audit(event_id, ticket_id, operation, detail)
      values (event.id, ticket.id, 'rsvp_guest', jsonb_build_object('via', 'station', 'station', station));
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

create function public.concert_station(p jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select app_private.concert_station(p) $$;
revoke all on function public.concert_station(jsonb), app_private.concert_station(jsonb), app_private.concert_clear_station()
  from public, anon, authenticated, service_role;
grant execute on function public.concert_station(jsonb), app_private.concert_station(jsonb) to service_role;

-- Managers' attendance list shows the station when no member checked the guest in.
create or replace function app_private.concert_attendance() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid:=app_private.current_member_id();v_event app_private.concert_events;
begin
 if auth.uid() is null or actor is null or not coalesce(app_private.module_manager(actor,app_private.concert_module_id()),false) then raise exception 'Not authorized' using errcode='42501';end if;
 select * into v_event from app_private.concert_events where status='active';
 if not found then return jsonb_build_object('event',null,'tickets','[]'::jsonb);end if;
 return jsonb_build_object('event',app_private.concert_event_json(v_event),'tickets',coalesce((
  select jsonb_agg(jsonb_build_object('id',t.id,'name',t.guest_name,'email',t.email,'phone',t.phone,'partySize',t.party_size,
   'member',t.member_id is not null,'invitedBy',coalesce(t.guest_inviter_name,i.sender_name,inv.display_name),'additionalNames',t.additional_guest_names,'createdAt',t.created_at,'checkedInAt',t.checked_in_at,'checkedInBy',coalesce(chk.display_name,t.checked_in_station))
   order by lower(t.guest_name),t.id)
  from app_private.concert_tickets t left join public.members inv on inv.id=t.invited_by left join public.members chk on chk.id=t.checked_in_by
  left join app_private.concert_named_invites i on i.ticket_id=t.id
  where t.event_id=v_event.id and t.status='active'),'[]'::jsonb));
end $$;

notify pgrst, 'reload schema';
commit;
