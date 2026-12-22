-- Team-aware Morning Prayer links and hosting reminders. Requires work_mission_teams.
begin;

-- The app route and scheduling fields follow the source series, not the request's selected team.
create view mpg_private.host_delivery_dates with (security_invoker=true) as
 select o.id,o.series_id,o.host_id,o.local_date,o.starts_at,o.ends_at,s.team_key,
  m.display_name as app_name,
  'Host morning prayer'||t.suffix as host_title,t.suffix as team_suffix,
  m.route_path||case when s.team_key is not null then '?team='||s.team_key else '' end as route_path
 from mpg_private.occurrences o
 join mpg_private.series s on s.id=o.series_id
 join app_private.app_modules m on m.id=s.module_id
 cross join lateral (select case s.team_key when 'brothers' then ' · Brothers' when 'sisters' then ' · Sisters' else '' end as suffix) t
 where m.module_key='work-mission-prayer' and s.enabled and o.kind='gathering' and o.host_id is not null
  and (s.team_key is not null or not exists (
   select 1 from mpg_private.series team where team.module_id=s.module_id and team.enabled and team.team_key is not null
  ));
revoke all on mpg_private.host_delivery_dates from public,anon,authenticated,service_role;

create or replace function app_private.calendar_feed(p_token text) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid; items jsonb:='[]'::jsonb; prayer jsonb:='[]'::jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null;end if;
 select member_id into who from app_private.member_calendar_links where token=p_token;
 if who is null or not app_private.has_member_account(who) then return null;end if;
 update app_private.member_calendar_links set last_read_at=now() where member_id=who and (last_read_at is null or last_read_at<now()-interval '1 hour');
 select coalesce(jsonb_agg(jsonb_build_object('uid','a-'||a.id,'title',a.title,'location',a.location_label,'app',m.display_name,
   'route',m.route_path,'startsAt',a.begins_at,'endsAt',a.ends_at,'allDay',a.all_day) order by a.begins_at,a.id),'[]'::jsonb)
  into items
  from (select * from app_private.module_activities x where x.recipient_member_id=who and x.status='scheduled'
         and x.begins_at>=now()-interval '30 days' and x.begins_at<now()+interval '180 days' order by x.begins_at,x.id limit 500) a
  join app_private.app_modules m on m.id=a.module_id
  where app_private.module_allowed(who,a.module_id);
 select coalesce(jsonb_agg(jsonb_build_object('uid','p-'||o.id,'title',o.host_title,'location',null,'app',o.app_name,
  'route',o.route_path,'startsAt',o.starts_at,'endsAt',o.ends_at) order by o.starts_at,o.id),'[]'::jsonb)
 into prayer
 from mpg_private.host_delivery_dates o
 where o.host_id=who and o.starts_at>=now()-interval '30 days' and o.starts_at<now()+interval '180 days'
  and mpg_private.allowed(o.series_id,'view_schedule',who);
 return items||prayer;
end $$;

create or replace function app_private.push_queue_reminders(p_now timestamptz default now()) returns integer language plpgsql volatile security definer set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'America/Los_Angeles'; tomorrow date; added integer:=0; c integer;
begin
 if local_now::time<time '18:00' then return 0;end if;
 tomorrow:=local_now::date+1;
 insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
  select a.recipient_member_id,'reminders',left(m.display_name,80),
   left(app_private.push_text('reminders',m.display_name,null,false),180),
   app_private.push_detail('reminders',case when a.all_day then 'Tomorrow: '||a.title else 'Tomorrow '||trim(to_char(a.begins_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': '||a.title end),
   m.route_path,'reminder:'||a.id||':'||extract(epoch from a.begins_at)::bigint||':'||left(md5(a.title),8)
  from app_private.module_activities a
  join app_private.app_modules m on m.id=a.module_id
  left join app_private.member_notification_settings s on s.member_id=a.recipient_member_id
  where a.status='scheduled' and (a.begins_at at time zone 'America/Los_Angeles')::date=tomorrow
   and coalesce(s.reminders,true)
   and exists(select 1 from app_private.push_subscriptions p where p.member_id=a.recipient_member_id)
   and app_private.module_allowed(a.recipient_member_id,a.module_id)
  on conflict(member_id,reference) do nothing;
 get diagnostics added=row_count;
 insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
  select o.host_id,'reminders',left(o.app_name,80),
   left(app_private.push_text('reminders',o.app_name,null,false),180),
   app_private.push_detail('reminders','Tomorrow '||trim(to_char(o.starts_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': you host morning prayer'||o.team_suffix),
   o.route_path,'reminder:prayer:'||o.id||':'||extract(epoch from o.starts_at)::bigint||coalesce(':'||o.team_key,'')
  from mpg_private.host_delivery_dates o
  left join app_private.member_notification_settings s on s.member_id=o.host_id
  where o.local_date=tomorrow and coalesce(s.reminders,true)
   and exists(select 1 from app_private.push_subscriptions p where p.member_id=o.host_id)
   and mpg_private.allowed(o.series_id,'view_schedule',o.host_id)
  on conflict(member_id,reference) do nothing;
 get diagnostics c=row_count;
 return added+c;
end $$;

create or replace function app_private.push_reminder_current(p_member uuid,p_reference text,p_now timestamptz default now()) returns boolean language plpgsql stable security definer set search_path='' as $$
declare parts text[]:=string_to_array(p_reference,':');
 uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
 if parts[1] is distinct from 'reminder' then return false;end if;
 if parts[2]='prayer' then
  if not coalesce(parts[3] ~ uuid_pattern and parts[4] ~ '^[0-9]{1,12}$',false) then return false;end if;
  if not app_private.push_reminder_on_time(parts[4]::bigint,p_now) then return false;end if;
  return exists(select 1 from mpg_private.host_delivery_dates o
   where o.id=parts[3]::uuid and o.host_id=p_member and extract(epoch from o.starts_at)::bigint=parts[4]::bigint
    and parts[5] is not distinct from o.team_key and mpg_private.allowed(o.series_id,'view_schedule',p_member));
 end if;
 if not coalesce(parts[2] ~ uuid_pattern and parts[3] ~ '^[0-9]{1,12}$',false) then return false;end if;
 if not app_private.push_reminder_on_time(parts[3]::bigint,p_now) then return false;end if;
 return exists(select 1 from app_private.module_activities a where a.id=parts[2]::uuid and a.recipient_member_id=p_member
  and app_private.module_allowed(p_member,a.module_id) and a.status='scheduled' and extract(epoch from a.begins_at)::bigint=parts[3]::bigint and left(md5(a.title),8)=parts[4]);
end $$;

commit;
