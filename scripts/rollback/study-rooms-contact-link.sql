-- Undo of 20261226030000_study_rooms_contact_link.sql. Bookings stay; the earlier command and schedule return exactly.
-- The links are kept (nobody can read them) so that nothing a member saved is deleted here. Drop the table
-- app_private.study_booking_contacts separately, with Anthony's yes.
-- Deploy the earlier app build first, or a booking that names a contact is refused until the page is reloaded.
begin;
drop function public.study_room_contacts();
drop function app_private.study_room_contacts();
drop function app_private.study_room_command(jsonb);
alter function app_private.study_room_command_base(jsonb) rename to study_room_command;
drop function app_private.study_room_schedule(date);
alter function app_private.study_room_schedule_base(date) rename to study_room_schedule;
grant execute on function app_private.study_room_command(jsonb),app_private.study_room_schedule(date) to authenticated;
drop function app_private.study_own_contacts(uuid,uuid);
commit;
