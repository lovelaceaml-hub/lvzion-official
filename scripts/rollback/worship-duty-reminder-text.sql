-- Undo of supabase/migrations/20261225070000_worship_duty_reminder_text.sql.
-- First try the switch: update app_private.worship_settings set duty_reminder_place=false;
-- This script puts back the earlier reminder function exactly (20261224060000_work_mission_team_links) and removes the
-- helper and the switch. No member record is touched. Afterwards, mark the migration as reverted in the ledger.
begin;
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
drop function app_private.worship_reminder_line(uuid,text);
alter table app_private.worship_settings drop column duty_reminder_place;
commit;
