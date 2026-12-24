-- Takes the made-up member's sign-in away at once: its sessions end and it cannot sign in again. Nothing else changes.
-- Removing its records as well deletes rows, so that is a separate step with Anthony's yes (second block).
update app_private.account_links set enabled=false,session_valid_after=clock_timestamp()
 where member_id in (select id from public.members where status='test');

-- Second block, only with his yes. It touches only the test member and the test group, and stops if anything else points at them.
-- do $gone$ declare m uuid;g uuid;u uuid;begin
--  select id into strict m from public.members where status='test';select id into strict g from public.church_groups where is_test;
--  select auth_user_id into strict u from app_private.account_links where member_id=m;
--  delete from app_private.account_links where member_id=m;delete from auth.users where id=u;
--  delete from public.member_placements where member_id=m;delete from app_private.talk_spaces where group_id=g;
--  delete from public.members where id=m;delete from public.church_groups where id=g;end $gone$;
