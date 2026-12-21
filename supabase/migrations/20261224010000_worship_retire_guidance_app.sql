-- Guidance Teacher is already a regular Worship Duty in both sanctuaries.
-- Close the empty October scheduler. Preserve the registry row, grants and history.
begin;
select pg_advisory_xact_lock(742611); -- same lock as guidance_teachers_command
do $retire$
begin
 if exists(select 1 from app_private.guidance_services where status='scheduled') then
  raise exception 'Review existing Guidance services before retiring the duplicate schedule';
 end if;
 if (select count(*) from app_private.worship_duties where id in
    ('teacher_main_1','teacher_main_2','teacher_small_1','teacher_small_2'))<>4 then
  raise exception 'Worship Duty sanctuary positions missing';
 end if;
 update app_private.app_modules set status='retired',updated_at=clock_timestamp()
 where module_key='guidance-teachers' and status<>'retired';
end $retire$;
-- A stale client must never create a second schedule, even if the old registry
-- status is changed later. No Worship Duty function or permission changes.
revoke execute on function public.guidance_teachers_workspace(date),
 public.guidance_teachers_candidates(uuid,text),public.guidance_teachers_command(jsonb),
 app_private.guidance_teachers_workspace(date),app_private.guidance_teachers_candidates(uuid,text),
 app_private.guidance_teachers_command(jsonb) from authenticated;
commit;
