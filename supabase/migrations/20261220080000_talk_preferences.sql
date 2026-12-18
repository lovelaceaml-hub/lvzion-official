-- Member-owned per-space notification levels (tk-d09, part of tk-p06).
begin;

create table app_private.talk_space_preferences(
 member_id uuid not null references public.members on delete cascade,
 space_id uuid not null references app_private.talk_spaces on delete cascade,
 level text not null check(level in ('everything','for_me','muted')),
 primary key(member_id,space_id)
);
alter table app_private.talk_space_preferences enable row level security;
revoke all on app_private.talk_space_preferences from public,anon,authenticated,service_role;

create function app_private.talk_preferences() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid := app_private.talk_actor();
begin
 return jsonb_build_object('spaces',coalesce((
  select jsonb_agg(jsonb_build_object('spaceId',s.id,'level',coalesce(p.level,'for_me')) order by s.id)
  from app_private.talk_my_spaces(actor) s
  left join app_private.talk_space_preferences p on p.space_id=s.id and p.member_id=actor
 ),'[]'::jsonb));
end $$;

create function public.talk_preferences() returns jsonb
language sql stable security invoker set search_path='' as $$
 select app_private.talk_preferences()
$$;

create function app_private.talk_cmd_space_level(p_actor uuid,p jsonb) returns jsonb
language plpgsql volatile set search_path='' as $$
declare
 space_id_to_set uuid;
 new_level text := p->>'level';
begin
 perform app_private.gg_keys(p,array['op','requestId','spaceId','level']);
 if new_level is null or new_level not in ('everything','for_me','muted') then
  raise exception 'TALK_INVALID' using errcode='22023';
 end if;

 space_id_to_set := app_private.gg_uuid(p->'spaceId');
 if not exists(select 1 from app_private.talk_my_spaces(p_actor) s where s.id=space_id_to_set) then
  raise exception 'TALK_DENIED' using errcode='42501';
 end if;

 insert into app_private.talk_space_preferences(member_id,space_id,level)
 values(p_actor,space_id_to_set,new_level)
 on conflict(member_id,space_id) do update set level=excluded.level;

 return jsonb_build_object('ok',true,'id',space_id_to_set);
end $$;

create or replace function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb
language plpgsql volatile set search_path='' as $$
begin
 case p->>'op'
  when 'message.forward' then return app_private.talk_cmd_forward(p_actor,p);
  when 'message.save' then return app_private.talk_cmd_save(p_actor,p);
  when 'poll.create','poll.vote','poll.close' then return app_private.talk_cmd_poll(p_actor,p);
  when 'schedule.create','schedule.cancel' then return app_private.talk_cmd_schedule(p_actor,p);
  when 'department.weekly' then return app_private.talk_cmd_department(p_actor,p);
  when 'space.level' then return app_private.talk_cmd_space_level(p_actor,p);
  else return null;
 end case;
end $$;

revoke all on function app_private.talk_cmd_space_level(uuid,jsonb),
 app_private.talk_preferences(),public.talk_preferences() from public,anon,authenticated,service_role;
grant execute on function app_private.talk_preferences(),public.talk_preferences() to authenticated;

commit;
