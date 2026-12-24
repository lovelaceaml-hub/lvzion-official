-- Undo of 20261226030000_study_rooms_use.sql. Room use then says it could not be loaded. No data is touched.
begin;
drop function if exists public.study_room_use(integer);
drop function if exists app_private.study_room_use(integer);
commit;
