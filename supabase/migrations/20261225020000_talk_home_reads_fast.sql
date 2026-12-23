-- Home: quicker reads for the header dot, Home activity and the member list. The answers do not change.
--
-- Measured on the hosted database on 2026-12-23, with no Talk messages at all: talk_unread took 30 ms at
-- best and 246 ms on average on every member page, talk_activity 433 ms and member_workspace 130 ms. On a
-- local copy shaped like the hosted church, 75 members opening Home at the same moment waited about
-- 4.5 seconds each (scripts/home-crowd-check.mjs).
--
-- The cause is the same in each: a permission check that costs about a millisecond was run for every space
-- or every member before anything else was known. Two changes, neither of which changes who may see what:
--
-- 1. Talk. The unread count and the activity list are built only from live messages, so they now start from
--    the spaces that hold at least one live message and check permission for those alone. The rule for
--    "my spaces" moves, word for word, into talk_my_space so the list and the counts cannot disagree.
-- 2. Member list. manages_member can only be true for pastoral staff, a member administrator, a group
--    leader or a unit leader. For everyone else the member by member check is skipped and the lists are
--    empty, as they already were.
begin;

create function app_private.talk_my_space(p_member uuid,s app_private.talk_spaces) returns boolean
language sql stable set search_path='' as $$
 select app_private.talk_reads_space(p_member,s)
  and (s.kind='group' and (s.group_id=(app_private.gg_placement(p_member)).group_id or app_private.gg_group_leader(p_member,s.group_id))
   or s.kind='unit' and exists(select 1 from public.church_units u where u.id=s.unit_id
    and (u.id=(app_private.gg_placement(p_member)).unit_id or app_private.gg_unit_leader(p_member,u.id) or app_private.gg_group_leader(p_member,u.group_id)))
   or s.kind in ('department','group_leaders'))
$$;

create or replace function app_private.talk_my_spaces(p_member uuid) returns setof app_private.talk_spaces
language sql stable set search_path='' as $$
 select s.* from app_private.talk_spaces s where app_private.talk_my_space(p_member,s)
$$;

-- The member's spaces that hold at least one live message. offset 0 keeps that step first, so only spaces
-- with something in them reach the permission checks.
create function app_private.talk_my_active_spaces(p_member uuid) returns setof app_private.talk_spaces
language sql stable set search_path='' as $$
 select (q.s).* from (select s from app_private.talk_spaces s
  where exists(select 1 from app_private.talk_messages m where m.space_id=s.id and m.deleted_at is null)
  offset 0) q
 where app_private.talk_my_space(p_member,q.s)
$$;
revoke all on function app_private.talk_my_space(uuid,app_private.talk_spaces),app_private.talk_my_active_spaces(uuid)
 from public,anon,authenticated,service_role;

-- Each change below edits the function as it stands and stops the migration if the expected text is not
-- there exactly as many times as expected, so a function that has moved on is never overwritten.
do $patch$
declare
 leads constant text:='(select app_private.org_authority(a) or app_private.actor_has(a,''group_leader'') or app_private.actor_has(a,''unit_leader''))';
 edit record;definition text;updated text;found integer;
begin
 for edit in select * from (values
  ('app_private.talk_unread()'::regprocedure,
   'from app_private.talk_my_spaces(a) s',
   'from app_private.talk_my_active_spaces(a) s',1),
  ('app_private.talk_activity()'::regprocedure,
   'from app_private.talk_my_spaces(actor) s',
   'from app_private.talk_my_active_spaces(actor) s',1),
  ('app_private.member_workspace()'::regprocedure,
   'where app_private.manages_member(a,mm.id)',
   'where any_manager and app_private.manages_member(a,mm.id)',1),
  ('app_private.member_workspace()'::regprocedure,
   '(app_private.manages_member(a,t.member_id) or app_private.actor_has(a,''group_leader'',t.destination_group_id))',
   '(any_manager and (app_private.manages_member(a,t.member_id) or app_private.actor_has(a,''group_leader'',t.destination_group_id)))',1),
  ('app_private.member_workspace()'::regprocedure,
   '(department_id is null and app_private.manages_member(a,target_member_id))',
   '(department_id is null and any_manager and app_private.manages_member(a,target_member_id))',1),
  ('app_private.onboarding_workspace()'::regprocedure,
   'where app_private.manages_member(a,member_id)',
   'where '||leads||' and app_private.manages_member(a,member_id)',2)
 ) as e(fn,old,new,times) loop
  definition:=pg_get_functiondef(edit.fn);
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>edit.times then raise exception 'home_reads_fast: % has % of the expected text, not %',edit.fn,found,edit.times;end if;
  updated:=replace(definition,edit.old,edit.new);
  execute updated;
 end loop;
end $patch$;

commit;
