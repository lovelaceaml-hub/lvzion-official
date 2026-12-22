-- All-day activities (asked by the Group build thread, 2026-12-18). An app may schedule an item for whole days
-- (an Our Group event with no start time), one row per day. It is stored as Las Vegas midnight to Las Vegas midnight with all_day set,
-- so every reader that only knows times still sees a correct span. Home and My Week say "All day", the calendar
-- link writes it as a date (DTSTART;VALUE=DATE) instead of a UTC midnight block, and the evening reminder says
-- "Tomorrow: <title>" with no time. Data: none; existing rows stay timed.
-- Hosted: apply only when the coordinator releases it, after 20261218200500_notification_channels and
-- 20261218201500_calendar_link. Rollback: recreate the three functions from those migrations, then drop the column.

alter table app_private.module_activities add column all_day boolean not null default false;
-- One whole Las Vegas day: midnight to the next midnight. A thing that lasts several days is one row per day, so
-- every screen (Home, My Week, the downloads) shows it on each of its days.
alter table app_private.module_activities add constraint module_activities_all_day_whole check(not all_day or (
 (begins_at at time zone 'America/Los_Angeles')::time=time '00:00' and (ends_at at time zone 'America/Los_Angeles')::time=time '00:00'
 and (ends_at at time zone 'America/Los_Angeles')::date-(begins_at at time zone 'America/Los_Angeles')::date=1));

create or replace function app_private.member_module_home()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=app_private.current_member_id();
 result_data jsonb;
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 select jsonb_build_object(
 'modules',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',m.id,'name',m.display_name,'shortName',m.short_name,'description',m.description,
   'accent',m.accent,'route',m.route_path,'status','approved','canManage',app_private.module_manager(actor,m.id)
  ) order by m.display_name,m.id)
  from app_private.app_modules m
  where m.status='approved' and m.approved_at is not null and app_private.module_allowed(actor,m.id)
 ),'[]'::jsonb),
 'activities',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',a.id,'moduleId',a.module_id,'title',a.title,
   'date',to_char(a.begins_at at time zone 'America/Los_Angeles','YYYY-MM-DD'),
   'startTime',to_char(a.begins_at at time zone 'America/Los_Angeles','HH24:MI'),
   'endTime',to_char(a.ends_at at time zone 'America/Los_Angeles','HH24:MI'),
   'context',a.context,'location',a.location_label,'source','approved-module','allDay',a.all_day
  ) order by a.begins_at,a.id)
  from (
    select * from app_private.module_activities a
    where a.recipient_member_id=actor and a.status='scheduled'
      and a.begins_at>=now()-interval '7 days'
      and a.begins_at<now()+interval '90 days'
      and app_private.module_allowed(actor,a.module_id)
    order by a.begins_at,a.id limit 80
  ) a
 ),'[]'::jsonb),
 'notifications',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',n.id,'moduleId',n.module_id,'title','Update available in '||m.display_name,
   'description',coalesce(case when coalesce(n.kind,case when n.requires_action then 'asks' else 'changes' end) in ('changes','announcements') then n.summary end,
                      case when n.requires_action then 'An action is available in your authorized application.'
                      else 'A new update is available in your authorized application.' end),
   'createdAt',n.created_at,'readAt',n.read_at,'requiresAction',n.requires_action,
   'route',m.route_path
  ) order by n.created_at desc,n.id)
  from (
    select * from app_private.module_notices n
    where n.recipient_member_id=actor and n.created_at>=now()-interval '30 days'
      and app_private.module_allowed(actor,n.module_id)
    order by n.created_at desc,n.id limit 40
  ) n join app_private.app_modules m on m.id=n.module_id
 ),'[]'::jsonb),
 'favorites',coalesce((
  select jsonb_agg(f.module_id order by f.sort_order)
  from app_private.member_module_favorites p,
       unnest(p.module_ids) with ordinality as f(module_id,sort_order)
  where p.member_id=actor and app_private.module_allowed(actor,f.module_id)
 ),'[]'::jsonb),
 'favoriteVersion',coalesce((select version from app_private.member_module_favorites where member_id=actor),0)
 ) into result_data;
 return result_data;
end $$;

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
 if to_regclass('mpg_private.occurrences') is not null then
  select coalesce(jsonb_agg(jsonb_build_object('uid','p-'||o.id,'title','Host morning prayer','location',null,'app',m.display_name,
    'route',m.route_path,'startsAt',o.starts_at,'endsAt',o.ends_at) order by o.starts_at,o.id),'[]'::jsonb)
   into prayer
   from mpg_private.occurrences o
   join mpg_private.series r on r.id=o.series_id and r.enabled
   join app_private.app_modules m on m.id=r.module_id
   where o.host_id=who and o.kind='gathering' and o.starts_at>=now()-interval '30 days' and o.starts_at<now()+interval '180 days'
    and app_private.module_allowed(who,r.module_id);
 end if;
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
 if to_regclass('mpg_private.occurrences') is not null then
  insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
   select o.host_id,'reminders',left(m.display_name,80),
    left(app_private.push_text('reminders',m.display_name,null,false),180),
    app_private.push_detail('reminders','Tomorrow '||trim(to_char(o.starts_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': you host morning prayer'),
    m.route_path,'reminder:prayer:'||o.id||':'||extract(epoch from o.starts_at)::bigint
   from mpg_private.occurrences o
   join mpg_private.series r on r.id=o.series_id and r.enabled
   join app_private.app_modules m on m.id=r.module_id
   left join app_private.member_notification_settings s on s.member_id=o.host_id
   where o.kind='gathering' and o.host_id is not null and o.local_date=tomorrow and coalesce(s.reminders,true)
    and exists(select 1 from app_private.push_subscriptions p where p.member_id=o.host_id)
    and app_private.module_allowed(o.host_id,r.module_id)
   on conflict(member_id,reference) do nothing;
  get diagnostics c=row_count;added:=added+c;
 end if;
 return added;
end $$;
