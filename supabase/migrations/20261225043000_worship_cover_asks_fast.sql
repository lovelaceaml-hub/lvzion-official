-- Worship Duty: a quicker "cover asks" read. The answer does not change.
--
-- The read-cost guard (tests/platform/read-cost-database.test.ts) measured this read at about 22,000 permission
-- questions on a schedule the size of the live one: for every duty on every service in the next four weeks it
-- asked again "may this member manage this duty". The duties the member manages are now worked out once per
-- read and the list is used instead. Working that list out is itself skipped for a member who is neither the
-- owner nor holds a manager grant for Worship Duty, because app_private.worship_can_manage refuses such a
-- member for every duty.
begin;

do $patch$
declare
 fn constant regprocedure:='app_private.worship_cover_asks_read()'::regprocedure;
 edit record;definition text:=pg_get_functiondef(fn);found integer;
begin
 for edit in select * from (values
  ('declare v_actor uuid:=app_private.current_member_id();','declare v_actor uuid:=app_private.current_member_id();v_manage text[];',1),
  ('app_private.worship_can_manage(v_actor,k.duty_id)','k.duty_id=any(v_manage)',1),
  ('app_private.worship_has_duty(s.worship_type,s.period,d.id) and app_private.worship_can_manage(v_actor,d.id)','d.id=any(v_manage) and app_private.worship_has_duty(s.worship_type,s.period,d.id)',1),
  -- Last on purpose: this adds a call that the edits above would otherwise rewrite.
  (' return jsonb_build_object(''now'',clock_timestamp(),',' if app_private.is_owner(v_actor) or exists(select 1 from app_private.module_access_grants g where g.member_id=v_actor and g.module_id=app_private.worship_module_id() and g.permission=''manager'' and g.ended_at is null and g.granted_at<=now()) then
  v_manage:=array(select w.id from app_private.worship_duties w where app_private.worship_can_manage(v_actor,w.id));
 else v_manage:=''{}'';end if;
 return jsonb_build_object(''now'',clock_timestamp(),',1)
 ) as e(old,new,times) loop
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>edit.times then raise exception 'worship_cover_asks_fast: % of "%", not %',found,left(edit.old,50),edit.times;end if;
  definition:=replace(definition,edit.old,edit.new);
 end loop;
 execute definition;
end $patch$;

commit;
