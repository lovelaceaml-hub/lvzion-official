-- Undo of 20261226040000_study_rooms_contact_link.sql. Bookings stay; the earlier public command and schedule return exactly.
-- The links are kept (nobody can read them) so that nothing a member saved is deleted here. Drop the table
-- app_private.study_booking_contacts separately, with Anthony's yes.
-- Deploy the earlier app build first, or a booking that names a contact is refused until the page is reloaded.
begin;
drop function public.study_room_contacts();
drop function app_private.study_room_contacts();
create or replace function public.study_room_command(p_command jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select app_private.study_room_command(p_command)$$;
create or replace function public.study_room_schedule(p_day date) returns jsonb
 language sql stable security invoker set search_path='' as $$select app_private.study_room_schedule(p_day)$$;
drop function app_private.study_room_command_linked(jsonb);
drop function app_private.study_room_schedule_linked(date);
drop function app_private.study_own_contacts(uuid,uuid);
commit;
