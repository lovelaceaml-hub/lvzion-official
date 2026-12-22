-- Attest the Work Mission team selected and authorized by live_home.
begin;

do $migration$
declare
 definition text := pg_get_functiondef('mpg_private.live_home(date,date)'::regprocedure);
 anchor constant text := 'result:=mpg_private.workspace(sid,p_from,p_to);';
 addition constant text := $projection$
 result:=result||coalesce((
  select jsonb_build_object('team',s.team_key)
  from mpg_private.series s where s.id=sid and s.team_key is not null
 ),'{}'::jsonb);$projection$;
 updated text;
begin
 updated:=replace(definition,anchor,anchor||addition);
 if length(updated)-length(definition)<>length(addition) then
  raise exception 'Work Mission live_home projection changed';
 end if;
 execute updated;
end $migration$;

commit;
