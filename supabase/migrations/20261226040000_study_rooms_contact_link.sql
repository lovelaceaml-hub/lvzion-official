-- A Contact booking can point to one of the booker's own contacts (Anthony's plan choice ct-d02 a,
-- "Optional link, never visible to others").
-- 1. The link is optional and lives in its own table. Only the booker ever reads it.
-- 2. The database checks that the contact belongs to the booker. A contact shared with them does not count, and a
--    manager cannot link a contact to someone else's booking.
-- 3. A linked booking stores "Private contact" where a typed name would go, so room managers, history and the
--    calendar never hold the contact's name.
-- 4. Links go with the other booking details after 56 days.
-- Booking stays shut until the switch dates are set: the booking command still makes every decision about that.
-- The two booking functions in app_private are not touched. Only the public entry points change, so the group rule
-- (20261226020000), its undo and this file work in any order.
-- Rollback: scripts/rollback/study-rooms-contact-link.sql.
begin;

create table app_private.study_booking_contacts(
 booking_id uuid primary key references app_private.study_bookings(id) on delete cascade,
 contact_id uuid not null,
 linked_at timestamptz not null default clock_timestamp());
create index study_booking_contacts_contact on app_private.study_booking_contacts(contact_id);
alter table app_private.study_booking_contacts enable row level security;
revoke all on table app_private.study_booking_contacts from public,anon,authenticated,service_role;
do $$begin
 if to_regclass('contacts_private.records') is not null then
  alter table app_private.study_booking_contacts add constraint study_booking_contacts_contact_fkey
   foreign key(contact_id) references contacts_private.records(id) on delete cascade;
 end if;
end$$;

-- The member's own open contacts, id and name only: what the booking form offers. One contact when p_contact is given,
-- then closed ones count too, so a name stays readable on an earlier booking.
create function app_private.study_own_contacts(p_member uuid,p_contact uuid default null) returns table(id uuid,name text)
 language plpgsql stable security definer set search_path='' as $$
begin
 if to_regclass('contacts_private.records') is null
  or not exists(select 1 from app_private.app_modules m where m.module_key='contacts' and app_private.module_allowed(p_member,m.id)) then return;end if;
 return query select r.id,r.display_name from contacts_private.records r where r.owner_member_id=p_member
  and case when p_contact is null then r.archived_at is null and r.lifecycle<>'closed' else r.id=p_contact end
  order by lower(r.display_name),r.id limit 500;
end $$;
revoke all on function app_private.study_own_contacts(uuid,uuid) from public,anon,authenticated,service_role;

create function app_private.study_room_contacts() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') then raise exception 'Not authorized' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by lower(c.name),c.id) from app_private.study_own_contacts(a) c),'[]'::jsonb);
end $$;
create function public.study_room_contacts() returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.study_room_contacts()$$;
revoke all on function app_private.study_room_contacts(),public.study_room_contacts() from public,anon,authenticated,service_role;
grant execute on function app_private.study_room_contacts(),public.study_room_contacts() to authenticated;

-- The booking command keeps every rule. This only takes contactId off the request, checks it and saves the link.
create function app_private.study_room_command_linked(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();act text;contact uuid;repeated boolean;cmd jsonb:=p_command;result_data jsonb;b app_private.study_bookings%rowtype;
begin
 perform pg_advisory_xact_lock(741085);
 if p_command is not null and jsonb_typeof(p_command)='object' then
  act:=p_command->>'action';
  delete from app_private.study_booking_contacts c using app_private.study_bookings o
   where o.id=c.booking_id and o.book_day<(app_private.study_clock() at time zone 'America/Los_Angeles')::date-56;
  if p_command ? 'contactId' then
   if a is null then raise exception 'Not authorized' using errcode='42501';end if;
   if act is null or act not in ('reserve','takeover','reschedule') or p_command->>'purpose' is distinct from 'contact'
    or jsonb_typeof(p_command->'contactId')<>'string' or p_command->>'contactId'!~*'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   then raise exception 'Invalid contact' using errcode='22023';end if;
   contact:=(p_command->>'contactId')::uuid;
   if not exists(select 1 from app_private.study_own_contacts(a,contact)) then raise exception 'Choose one of your own contacts' using errcode='22023';end if;
   if act='reschedule' and not exists(select 1 from app_private.study_bookings o where o.id::text=lower(p_command->>'bookingId') and o.member_id=a)
   then raise exception 'Choose one of your own contacts' using errcode='22023';end if;
   cmd:=(p_command-'contactId')||jsonb_build_object('detail','Private contact');
  end if;
 end if;
 -- A repeated request only gets its earlier answer back, so it never changes a link.
 repeated:=exists(select 1 from app_private.study_request_receipts r where r.member_id=a and r.request_id::text=lower(p_command->>'requestId'));
 result_data:=app_private.study_room_command(cmd);
 if act in ('reserve','takeover','reschedule') and not repeated then
  select * into b from app_private.study_bookings where id=(result_data->>'bookingId')::uuid;
  -- Only the booker changes their link. A manager's change leaves it, and the booker sees it while the purpose is Contact.
  if b.member_id=a and b.purpose='contact' and b.private_detail='Private contact' then
   if contact is not null then
    insert into app_private.study_booking_contacts(booking_id,contact_id) values(b.id,contact)
    on conflict (booking_id) do update set contact_id=excluded.contact_id,linked_at=clock_timestamp();
   end if;
  elsif b.member_id=a then
   -- A typed name or another purpose replaces the link.
   delete from app_private.study_booking_contacts where booking_id=b.id;
  end if;
 end if;
 return result_data;
end $$;
revoke all on function app_private.study_room_command_linked(jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.study_room_command_linked(jsonb) to authenticated;
create or replace function public.study_room_command(p_command jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select app_private.study_room_command_linked(p_command)$$;

-- The schedule, plus the linked contact on the asker's own bookings. Nobody else's row ever carries it.
create function app_private.study_room_schedule_linked(p_day date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result_data jsonb:=app_private.study_room_schedule(p_day);a uuid:=app_private.current_member_id();links jsonb;
begin
 select jsonb_object_agg(b.id,jsonb_build_object('id',c.id,'name',c.name)) into links
  from app_private.study_bookings b join app_private.study_booking_contacts l on l.booking_id=b.id
  cross join lateral app_private.study_own_contacts(a,l.contact_id) c where b.book_day=p_day and b.member_id=a and b.purpose='contact';
 if links is null then return result_data;end if;
 return jsonb_set(result_data,'{bookings}',(select jsonb_agg(case when (x->>'mine')::boolean and links ? (x->>'id')
   then x||jsonb_build_object('contact',links->(x->>'id')) else x end order by o)
  from jsonb_array_elements(result_data->'bookings') with ordinality t(x,o)));
end $$;
revoke all on function app_private.study_room_schedule_linked(date) from public,anon,authenticated,service_role;
grant execute on function app_private.study_room_schedule_linked(date) to authenticated;
create or replace function public.study_room_schedule(p_day date) returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.study_room_schedule_linked(p_day)$$;

commit;
