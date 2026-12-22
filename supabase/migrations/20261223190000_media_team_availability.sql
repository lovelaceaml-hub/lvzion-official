-- Apply the shared availability gate before any Media Team read or command receipt.
begin;

alter function app_private.media_team_view(uuid) rename to media_team_view_open;
alter function app_private.media_team_command(text,jsonb,uuid) rename to media_team_command_open;
revoke all on function app_private.media_team_view_open(uuid),
 app_private.media_team_command_open(text,jsonb,uuid) from public,anon,authenticated,service_role;

create function app_private.media_team_view(p_event uuid default null) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 if not app_private.module_allowed(app_private.current_member_id(),(
  select id from app_private.app_modules where module_key='media-team'
 )) then raise exception 'Media Team is unavailable.' using errcode='42501'; end if;
 return app_private.media_team_view_open(p_event);
end $$;

create function app_private.media_team_command(p_action text,p jsonb,p_request uuid) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare module_id uuid;
begin
 -- Serialize command admission with the owner's availability switch.
 select id into module_id from app_private.app_modules where module_key='media-team' for share;
 if not app_private.module_allowed(app_private.current_member_id(),module_id) then
  raise exception 'Media Team is unavailable.' using errcode='42501';
 end if;
 return app_private.media_team_command_open(p_action,p,p_request);
end $$;

revoke all on function app_private.media_team_view(uuid),
 app_private.media_team_command(text,jsonb,uuid) from public,anon,service_role;
grant execute on function app_private.media_team_view(uuid),
 app_private.media_team_command(text,jsonb,uuid) to authenticated;

-- Rebind the public invokers to the gated private functions.
create or replace function public.media_team_view(p_event uuid default null) returns jsonb
 language sql stable security invoker set search_path='' as $$
 select app_private.media_team_view(p_event)
$$;
create or replace function public.media_team_command(p_action text,p jsonb,p_request uuid) returns jsonb
 language sql volatile security invoker set search_path='' as $$
 select app_private.media_team_command(p_action,p,p_request)
$$;

commit;
