-- Read current sign-in eligibility and project roles through the existing availability gate.
begin;

create or replace function app_private.media_team_view(p_event uuid default null) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare
 actor_id uuid := app_private.current_member_id();
 result jsonb;
 roster jsonb;
 project_people jsonb;
begin
 if not app_private.module_allowed(actor_id,(
  select id from app_private.app_modules where module_key='media-team'
 )) then raise exception 'Media Team is unavailable.' using errcode='42501'; end if;

 result := app_private.media_team_view_open(p_event);
 if result->>'role' <> 'manager' then return result; end if;

 -- Keep existing roster grants visible to the owner even when sign-in is disabled.
 select coalesce(jsonb_agg(entry || jsonb_build_object(
  'can_sign_in', app_private.has_member_account((entry->>'id')::uuid)
 ) order by position), '[]'::jsonb)
 into roster
 from jsonb_array_elements(result->'roster') with ordinality as roster_entries(entry, position);

 if p_event is not null then
  select coalesce(jsonb_agg(entry || jsonb_build_object(
   'access_role', app_private.media_team_role((entry->>'id')::uuid)
  ) order by position), '[]'::jsonb)
  into project_people
  from jsonb_array_elements(result->'people') with ordinality as project_entries(entry, position);
  result := jsonb_set(result, '{people}', project_people);
 end if;

 return jsonb_set(result, '{roster}', roster);
end $$;

commit;
