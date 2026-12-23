-- Preaching: a quicker week read. The answer does not change.
--
-- This read runs on every member page, because the sheep button shows Preaching reminders. The database's own
-- statistics on 2026-12-23 showed it averaging 0.56 seconds over 338 calls, up to 2.4 seconds. Most of that was
-- "does this member lead that member", asked for every member record on every call, even for members who lead
-- nobody. Now the members someone could lead are picked first with a plain lookup (those placed in a group or
-- unit the member holds a leader appointment for) and the unchanged rule app_private.preach_leads_member is
-- asked only for those. The first step only ever leaves out members the rule would refuse.
begin;

do $patch$
declare
 fn constant regprocedure:='app_private.preach_workspace_core(date)'::regprocedure;
 old constant text:='from public.members m where app_private.preach_leads_member(a,m.id);';
 new constant text:='from public.members m where m.id in (
   select lp.member_id from public.member_placements lp join app_private.role_assignments r on r.member_id=a and r.ended_at is null
    and ((r.role_key=''group_leader'' and coalesce(r.unit_id,r.group_id,r.department_id)=lp.group_id)
      or (r.role_key=''unit_leader'' and coalesce(r.unit_id,r.group_id,r.department_id)=lp.unit_id))
   where lp.ended_at is null) and app_private.preach_leads_member(a,m.id);';
 definition text:=pg_get_functiondef(fn);
begin
 if (length(definition)-length(replace(definition,old,'')))/length(old)<>1 then raise exception 'preaching_led_fast: the current function is not the one this change was written for';end if;
 execute replace(definition,old,new);
end $patch$;

commit;
