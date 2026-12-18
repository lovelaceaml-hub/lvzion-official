-- Our Group: stop keeping members' typed text in the retry log, and purge what is there
-- (one app plan, Our Group tab, decision og-d01, recommended option: purge now and keep only a fingerprint).
-- app_private.gg_receipts kept every Our Group and group hub command in full (activity notes, board posts,
-- care titles and details, student notes) with no end date. The log only exists so a retried request returns
-- the same answer and a reused request id with different content is refused. A SHA-256 fingerprint does both,
-- the same way gp_private.receipts already works in Gospel Planning.
-- 1. Adds command_digest and fills it for every existing receipt from the stored command.
-- 2. Rewrites the two command functions to compare and store the fingerprint (reviewed pieces only).
-- 3. Drops the command column, which removes every stored copy of typed text. Results hold only ids and versions.
-- A retry sent after this runs still matches: jsonb text is canonical, so the fingerprint of the old copy equals
-- the fingerprint of the same command sent again.
-- HOSTED: this is a production data correction. Apply only with Anthony's yes for this migration, then run
-- `vacuum (full) app_private.gg_receipts;` on its own (not in a transaction) so the removed text is not left in
-- dead rows, and log the correction in docs/group-goals/README.md and the migration ledger.
-- Nothing else changes: no goal, log, post, care item, student, service, event, grant or audit row.
-- Rollback: not possible for the purged text (by design). The function change can be reverted by re-adding a
-- nullable command column and restoring the earlier function bodies from 20261202180000 and 20261202190000.
begin;

alter table app_private.gg_receipts add column command_digest text;
update app_private.gg_receipts set command_digest=encode(sha256(convert_to(command::text,'UTF8')),'hex');
alter table app_private.gg_receipts alter column command_digest set not null,
 add constraint gg_receipts_command_digest_check check(command_digest ~ '^[0-9a-f]{64}$');

do $patch$
declare
 fn regprocedure;definition text;found_count integer;
 old_check constant text:='if rc.command<>p_command then';
 new_check constant text:='if rc.command_digest<>encode(sha256(convert_to(p_command::text,''UTF8'')),''hex'') then';
 old_insert constant text:='insert into app_private.gg_receipts(actor_id,request_id,command,result) values(a,req,p_command,result);';
 new_insert constant text:='insert into app_private.gg_receipts(actor_id,request_id,command_digest,result) values(a,req,encode(sha256(convert_to(p_command::text,''UTF8'')),''hex''),result);';
begin
 foreach fn in array array['app_private.group_goals_command(jsonb)'::regprocedure,'app_private.group_hub_command(jsonb)'::regprocedure] loop
  definition:=pg_get_functiondef(fn);
  found_count:=(length(definition)-length(replace(definition,old_check,'')))/length(old_check);
  if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: %',fn;end if;
  found_count:=(length(definition)-length(replace(definition,old_insert,'')))/length(old_insert);
  if found_count<>1 then raise exception 'Our Group reviewed function changed; manual review required: %',fn;end if;
  execute replace(replace(definition,old_check,new_check),old_insert,new_insert);
 end loop;
end $patch$;

-- Removes every stored copy of typed text.
alter table app_private.gg_receipts drop column command;

commit;
