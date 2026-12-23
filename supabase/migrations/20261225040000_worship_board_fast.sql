-- Worship Duty: a quicker board (the month and week view). The answer does not change.
--
-- The failure log showed this read hitting the database's 8 second limit for members. Measured on a local copy
-- shaped like the hosted schedule: 6 to 11 seconds for a member, 2 seconds for the owner. For every duty on every
-- service it asked again "may this member manage this duty", and twice "does this cell need cover", which
-- rebuilt the whole cover list each time. Those are now worked out once per read:
--   the duties the member manages, the duties the member is qualified for, the cells that need cover,
--   and whether the member may plan every service.
-- "May cover" keeps the same five conditions as app_private.worship_can_cover, written out so the two that
-- depend only on the duty or the cell are not asked again.
begin;

do $patch$
declare
 fn constant regprocedure:='app_private.worship_board(date,date)'::regprocedure;
 edit record;definition text:=pg_get_functiondef(fn);found integer;
begin
 for edit in select * from (values
  ('v_to timestamptz;v_manages text[];','v_to timestamptz;v_manages text[];v_manage text[];v_eligible text[];v_cover jsonb;v_plan_all boolean;',1),
  ('app_private.worship_can_manage(v_actor,d.id)','d.id=any(v_manage)',6),
  ('app_private.worship_can_manage(v_actor,x.duty_id)','x.duty_id=any(v_manage)',1),
  ('app_private.worship_can_manage(v_actor,x.return_duty_id)','x.return_duty_id=any(v_manage)',1),
  ('app_private.worship_can_plan(v_actor,s.id)',
   '(v_plan_all or exists(select 1 from app_private.worship_assignments pa where pa.service_id=s.id and pa.duty_id=''presider'' and pa.member_id=v_actor))',1),
  ('''needsCover'',exists(select 1 from app_private.worship_cover_cells(s.begins_at,s.begins_at+interval ''1 second'') x where x.service_id=s.id and x.duty_id=d.id),',
   '''needsCover'',v_cover ? (s.id::text||''/''||d.id),',1),
  ('and app_private.worship_can_cover(v_actor,s.id,d.id)
       and exists(select 1 from app_private.worship_cover_cells(s.begins_at,s.begins_at+interval ''1 second'') x where x.service_id=s.id and x.duty_id=d.id),',
   'and v_cover ? (s.id::text||''/''||d.id) and not coalesce(a.legacy_held,false) and d.id=any(v_eligible) and app_private.worship_available(v_actor,s.id)
       and app_private.worship_allowed_together(coalesce((select array_agg(o.duty_id) from app_private.worship_assignments o where o.service_id=s.id and o.member_id=v_actor and o.duty_id<>d.id),''{}''::text[])||array[d.id]),',1),
  (' return jsonb_build_object(
  ''now'',clock_timestamp(),',
   ' v_eligible:=array(select d.id from app_private.worship_duties d where app_private.worship_eligible(v_actor,d.id));
 v_plan_all:=app_private.is_owner(v_actor) or exists(select 1 from app_private.worship_song_editor_grants g where g.member_id=v_actor and g.ended_at is null and g.granted_at<=now());
 select coalesce(jsonb_object_agg(x.service_id::text||''/''||x.duty_id,true),''{}''::jsonb) into v_cover from app_private.worship_cover_cells(v_from,v_to) x;
 return jsonb_build_object(
  ''now'',clock_timestamp(),',1),
  -- Last, so the helper call it adds is not itself rewritten: the duties this member manages, worked out once.
  ('select coalesce(array_agg(distinct d.department_key),''{}'') into v_manages from app_private.worship_duties d where d.id=any(v_manage);',
   'v_manage:=array(select d.id from app_private.worship_duties d where app_private.worship_can_manage(v_actor,d.id));
 select coalesce(array_agg(distinct d.department_key),''{}'') into v_manages from app_private.worship_duties d where d.id=any(v_manage);',1)
 ) as e(old,new,times) loop
  found:=(length(definition)-length(replace(definition,edit.old,'')))/length(edit.old);
  if found<>edit.times then raise exception 'worship_board_fast: % of "%", not %',found,left(edit.old,50),edit.times;end if;
  definition:=replace(definition,edit.old,edit.new);
 end loop;
 execute definition;
end $patch$;

commit;
