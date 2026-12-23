-- Worship Duty: work out "which duties may this member manage" only for members who can manage anything.
--
-- The schedule read, the board and the leader's cover list each began by asking app_private.worship_can_manage
-- once per duty (31 duties), about 0.1 second on a local copy and several times that on the hosted database,
-- for every member on every read. That rule refuses every duty unless the member is the owner or holds a manager
-- grant for Worship Duty, so those two facts are checked first and the list is only worked out when one holds.
-- The leader's cover list also asked the rule again per note and per offer; it now uses the list.
-- The answer does not change.
begin;

do $patch$
declare
 guarded constant text:='if app_private.is_owner(v_actor) or exists(select 1 from app_private.module_access_grants g where g.member_id=v_actor and g.module_id=app_private.worship_module_id() and g.permission=''manager'' and g.ended_at is null and g.granted_at<=now()) then
  v_manage:=array(select w.id from app_private.worship_duties w where app_private.worship_can_manage(v_actor,w.id));
 else v_manage:=''{}'';end if;';
 old constant text:='v_manage:=array(select d.id from app_private.worship_duties d where app_private.worship_can_manage(v_actor,d.id));';
 fn regprocedure;edit record;definition text;found integer;
begin
 foreach fn in array array['app_private.worship_workspace()'::regprocedure,'app_private.worship_board(date,date)'::regprocedure] loop
  definition:=pg_get_functiondef(fn);
  if (length(definition)-length(replace(definition,old,'')))/length(old)<>1 then raise exception 'worship_manage_once: % is not the function this change was written for',fn;end if;
  execute replace(definition,old,guarded);
 end loop;
 definition:=pg_get_functiondef('app_private.worship_cover_leader()'::regprocedure);
 for edit in select * from (values
  ('declare v_actor uuid:=app_private.current_member_id();','declare v_actor uuid:=app_private.current_member_id();v_manage text[];',1),
  ('app_private.worship_can_manage(v_actor,r.duty_id)','r.duty_id=any(v_manage)',1),
  ('app_private.worship_can_manage(v_actor,o.duty_id)','o.duty_id=any(v_manage)',1),
  -- Last on purpose: this adds a call that the edits above would otherwise rewrite.
  (' return jsonb_build_object(',' '||guarded||'
 return jsonb_build_object(',1)
 ) as e(old,new,times) loop
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>edit.times then raise exception 'worship_manage_once: % of "%", not %',found,left(edit.old,50),edit.times;end if;
  definition:=replace(definition,edit.old,edit.new);
 end loop;
 execute definition;
end $patch$;

commit;
