-- Worship Duty board: stop asking "does this service have this duty" through a helper for every cell.
--
-- The board asked app_private.worship_has_duty once for every service and duty it shows, and its cover list
-- (app_private.worship_cover_cells) asked it again for every coming service and duty: 2,542 helper calls for a
-- month on a copy the size of the live church, out of about 3,650 for the whole read, for every member. The
-- helper looks up the duty and its department again each time, although both reads already hold the duty row.
-- The same rule is now written in place, word for word: the duty and its department are active, and a thanks or
-- choir duty only shows where the service has one. The answer does not change. The cover list is also used by
-- the schedule read and the cover asks, which get the same saving.
-- Undo: scripts/rollback/worship-board-duty-once.sql.
begin;
set local lock_timeout='5s';

do $patch$
declare
 rule constant text:='case d.applies when ''thanks'' then app_private.worship_has_thanks(s.worship_type,s.period) when ''choir'' then app_private.worship_has_choir(s.worship_type) else true end)';
 edit record;definition text;
 helper text:=regexp_replace(pg_get_functiondef('app_private.worship_has_duty(text,text,text)'::regprocedure),'\s+','','g');
begin
 -- The rule copied below is only right while the helper still says exactly this.
 if position('selectexists(select1fromapp_private.worship_dutiesdjoinapp_private.worship_departmentswonw.department_key=d.department_keywhered.id=p_dutyandd.activeandw.activeandcased.applieswhen''thanks''thenapp_private.worship_has_thanks(p_worship,p_period)when''choir''thenapp_private.worship_has_choir(p_worship)elsetrueend)' in helper)=0 then
  raise exception 'worship_board_duty_once: worship_has_duty has changed, so its rule may not be copied';
 end if;
 for edit in select * from (values
  -- The board already joins the duty's department as w.
  ('app_private.worship_board(date,date)'::regprocedure,'(d.active and w.active and '||rule),
  -- The cover list holds the duty only, so it looks the department up without a helper.
  ('app_private.worship_cover_cells(timestamptz,timestamptz)'::regprocedure,
   '(d.active and exists(select 1 from app_private.worship_departments w where w.department_key=d.department_key and w.active) and '||rule)
 ) as e(fn,new) loop
  definition:=pg_get_functiondef(edit.fn);
  if (length(definition)-length(replace(definition,'app_private.worship_has_duty(s.worship_type,s.period,d.id)','')))/length('app_private.worship_has_duty(s.worship_type,s.period,d.id)')<>1 then
   raise exception 'worship_board_duty_once: % is not the function this change was written for',edit.fn;
  end if;
  execute replace(definition,'app_private.worship_has_duty(s.worship_type,s.period,d.id)',edit.new);
 end loop;
end $patch$;

commit;
