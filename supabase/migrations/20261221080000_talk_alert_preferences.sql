-- Member-owned Talk alert preferences. Quiet hours use Las Vegas wall-clock times.
begin;

create table app_private.talk_alert_preferences(
 member_id uuid primary key references public.members on delete cascade,
 enabled boolean not null default false,
 ordinary_text boolean not null default false,
 start_time text,
 end_time text,
 constraint talk_quiet_hours_window check(
  (not enabled and start_time is null and end_time is null) or
  (start_time is not null and end_time is not null and start_time<>end_time and
   start_time~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and end_time~'^([01][0-9]|2[0-3]):[0-5][0-9]$')
 )
);
alter table app_private.talk_alert_preferences enable row level security;
revoke all on app_private.talk_alert_preferences from public,anon,authenticated,service_role;

-- Talk previews require a stored shared opt-in.
create function app_private.talk_shared_show_details(p_member uuid) returns boolean
language sql stable set search_path='' as $$
 select coalesce((select show_details from app_private.member_notification_settings where member_id=p_member),false)
$$;
revoke all on function app_private.talk_shared_show_details(uuid) from public,anon,authenticated,service_role;

create function app_private.talk_alert_preferences() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid := app_private.talk_actor();
 setting app_private.talk_alert_preferences;
begin
 select * into setting from app_private.talk_alert_preferences where member_id=actor;
 return jsonb_build_object('quietHours',jsonb_build_object('enabled',coalesce(setting.enabled,false),
  'start',setting.start_time,'end',setting.end_time),'ordinaryText',coalesce(setting.ordinary_text,false),
  'showDetails',app_private.talk_shared_show_details(actor));
end $$;

create function app_private.talk_set_quiet_hours(p_enabled boolean,p_start text,p_end text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid := app_private.talk_actor();
begin
 if p_enabled is null then raise exception 'TALK_INVALID' using errcode='22023';end if;

 insert into app_private.talk_alert_preferences(member_id,enabled,start_time,end_time)
 values(actor,p_enabled,p_start,p_end)
 on conflict(member_id) do update set enabled=excluded.enabled,start_time=excluded.start_time,end_time=excluded.end_time;

 return jsonb_build_object('enabled',p_enabled,'start',p_start,'end',p_end);
exception when check_violation then
 raise exception 'TALK_INVALID' using errcode='22023';
end $$;

create function app_private.talk_set_ordinary_text(p_opt_in boolean) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid := app_private.talk_actor();
begin
 if p_opt_in is null then raise exception 'TALK_INVALID' using errcode='22023';end if;
 if p_opt_in and not app_private.talk_shared_show_details(actor) then
  raise exception 'TALK_SHOW_DETAILS_REQUIRED' using errcode='23514';
 end if;

 insert into app_private.talk_alert_preferences(member_id,ordinary_text) values(actor,p_opt_in)
 on conflict(member_id) do update set ordinary_text=excluded.ordinary_text;

 return jsonb_build_object('ordinaryText',p_opt_in);
end $$;

create function app_private.talk_enable_shared_details() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare
 actor uuid := app_private.talk_actor();
 shared jsonb;
begin
 if not app_private.talk_shared_show_details(actor) then
  shared := app_private.notification_settings()->'settings';
  perform app_private.notification_command((shared-'version') || jsonb_build_object(
   'op','save','expectedVersion',shared->'version','showDetails',true));
 end if;
 return jsonb_build_object('showDetails',true);
end $$;

create function public.talk_enable_shared_details() returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.talk_enable_shared_details()
$$;

create function public.talk_set_ordinary_text(p_opt_in boolean) returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.talk_set_ordinary_text(p_opt_in)
$$;

create function public.talk_alert_preferences() returns jsonb
language sql stable security invoker set search_path='' as $$
 select app_private.talk_alert_preferences()
$$;

create function public.talk_set_quiet_hours(p_enabled boolean,p_start text,p_end text) returns jsonb
language sql volatile security invoker set search_path='' as $$
 select app_private.talk_set_quiet_hours(p_enabled,p_start,p_end)
$$;

revoke all on function app_private.talk_alert_preferences(),app_private.talk_set_quiet_hours(boolean,text,text),
 app_private.talk_set_ordinary_text(boolean),public.talk_set_ordinary_text(boolean),
 app_private.talk_enable_shared_details(),public.talk_enable_shared_details(),
 public.talk_alert_preferences(),public.talk_set_quiet_hours(boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function app_private.talk_alert_preferences(),app_private.talk_set_quiet_hours(boolean,text,text),
 app_private.talk_set_ordinary_text(boolean),public.talk_set_ordinary_text(boolean),
 app_private.talk_enable_shared_details(),public.talk_enable_shared_details(),
 public.talk_alert_preferences(),public.talk_set_quiet_hours(boolean,text,text) to authenticated;

commit;
