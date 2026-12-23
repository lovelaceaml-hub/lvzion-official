-- Worship Duty: a quicker schedule read. The answer does not change.
--
-- The failure log added on 2026-12-23 showed this read hitting the database's 8 second limit. Measured on a
-- local copy shaped like the hosted schedule (55 services, 189 assignments): about 3 seconds for one member
-- alone, because "may this member manage this duty", "is this member placed" and "which group is theirs"
-- were worked out again for every assignment on every service. They depend only on the member, so they are
-- now worked out once at the start and reused. Nothing about who may see what changes.
begin;

do $patch$
declare
 fn constant regprocedure:='app_private.worship_workspace()'::regprocedure;
 edit record;definition text:=pg_get_functiondef(fn);found integer;
begin
 for edit in select * from (values
  ('declare v_actor uuid:=app_private.current_member_id();',
   'declare v_actor uuid:=app_private.current_member_id();v_manage text[];v_placed boolean;v_group uuid;v_plan boolean;v_plan_all boolean;',1),
  ('app_private.worship_can_manage(v_actor,a.duty_id)','a.duty_id=any(v_manage)',4),
  ('app_private.worship_can_manage(v_actor,d.id)','d.id=any(v_manage)',2),
  ('app_private.worship_can_manage(v_actor,duty_id)','duty_id=any(v_manage)',1),
  ('app_private.worship_placed(v_actor)','v_placed',1),
  ('p.group_id=app_private.own_group_id()','p.group_id=v_group',2),
  ('app_private.worship_can_plan(v_actor,s.id)',
   '(v_plan and (v_plan_all or exists(select 1 from app_private.worship_assignments pa where pa.service_id=s.id and pa.duty_id=''presider'' and pa.member_id=v_actor)))',2),
  -- Last, so the line it adds is not itself rewritten by the edits above.
  ('return jsonb_build_object(''memberId'',v_actor,',
   'v_manage:=array(select d.id from app_private.worship_duties d where app_private.worship_can_manage(v_actor,d.id));'
   ||'v_placed:=app_private.worship_placed(v_actor);v_group:=app_private.own_group_id();'
   ||'v_plan:=v_actor is not null and app_private.module_allowed(v_actor,app_private.worship_module_id());'
   ||'v_plan_all:=app_private.is_owner(v_actor) or exists(select 1 from app_private.worship_song_editor_grants g where g.member_id=v_actor and g.ended_at is null and g.granted_at<=now());'
   ||' return jsonb_build_object(''memberId'',v_actor,',1)
 ) as e(old,new,times) loop
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>edit.times then raise exception 'worship_workspace_fast: % of "%", not %',found,left(edit.old,40),edit.times;end if;
  definition:=replace(definition,edit.old,edit.new);
 end loop;
 execute definition;
end $patch$;

commit;
