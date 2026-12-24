-- Undo of supabase/migrations/20261227020000_worship_board_duty_once.sql.
-- Puts the helper call back in the board read and its cover list. The answer is the same either way; only the speed changes.
-- Afterwards, mark the migration as reverted in the ledger.
begin;
set local lock_timeout='5s';
do $undo$
declare
 rule constant text:='case d.applies when ''thanks'' then app_private.worship_has_thanks(s.worship_type,s.period) when ''choir'' then app_private.worship_has_choir(s.worship_type) else true end)';
 edit record;definition text;
begin
 for edit in select * from (values
  ('app_private.worship_board(date,date)'::regprocedure,'(d.active and w.active and '||rule),
  ('app_private.worship_cover_cells(timestamptz,timestamptz)'::regprocedure,
   '(d.active and exists(select 1 from app_private.worship_departments w where w.department_key=d.department_key and w.active) and '||rule)
 ) as e(fn,inlined) loop
  definition:=pg_get_functiondef(edit.fn);
  if (length(definition)-length(replace(definition,edit.inlined,'')))/length(edit.inlined)<>1 then
   raise exception 'worship-board-duty-once undo: the rule is not in % exactly once',edit.fn;
  end if;
  execute replace(definition,edit.inlined,'app_private.worship_has_duty(s.worship_type,s.period,d.id)');
 end loop;
end $undo$;
commit;
