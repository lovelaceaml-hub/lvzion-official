begin;

-- A leaders-only assignment records responsibility. Access follows the current appointment.
create or replace function app_private.gg_reads_care(p_actor uuid,c app_private.gg_care)
 returns boolean language sql stable set search_path='' as $$
 select coalesce(c.removed_at is null and (
  (app_private.gg_sees_group(p_actor,c.group_id)
   and (c.visibility='group' or c.created_by=p_actor or app_private.gg_leads(p_actor,c.group_id,c.unit_id)))
  or (c.unit_id is not null and app_private.gg_unit_leader(p_actor,c.unit_id))
 ),false)
$$;

commit;
