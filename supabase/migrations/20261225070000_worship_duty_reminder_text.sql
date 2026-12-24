-- The evening-before phone reminder can name the role, the service and the place of a member's own duty.
--
-- The reminder itself is not new: push_queue_reminders has queued one per item at 6 PM Las Vegas the evening before
-- since 20261218200500, for members with a registered phone and Reminders on. Until now a duty said only its label,
-- "Tomorrow 9:00 AM: Usher #1", and a Guidance Teacher place said "Small Sanctuary #1" without the role.
--
-- With the switch on: "Tomorrow 9:00 AM: Usher #1, Sabbath Day Morning, Main Sanctuary" and
-- "Tomorrow 9:00 AM: Guidance Teacher, Small Sanctuary #1, Sabbath Day Morning".
--
-- * Same sender, schedule, recipients, settings and reference, so nobody gets a second reminder, including when the
--   switch changes during an evening. Only the wording depends on the switch.
-- * The switch starts off. On:  update app_private.worship_settings set duty_reminder_place=true;
--   Off: the same with false. Turning it on for members needs Anthony's yes.
-- * Show details off still gives the generic line. No other member, note or reason is read.
-- Undo: switch off (the text is then exactly as before). No stored data changes.
begin;

alter table app_private.worship_settings add column duty_reminder_place boolean not null default false;

-- Null when the switch is off, or when the item is not this member's current duty: the caller then uses the title.
create function app_private.worship_reminder_line(p_member uuid,p_reference text) returns text
language sql stable security definer set search_path='' as $$
 select case when d.kind='teacher' then 'Guidance Teacher, '||d.label||', '||s.worship_type||' '||s.period
  else d.label||', '||s.worship_type||' '||s.period||coalesce(', '||c.place,'') end
 from app_private.worship_settings w
 join app_private.worship_services s on s.id=case when p_reference ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:' then split_part(p_reference,':',1)::uuid end
 join app_private.worship_assignments a on a.service_id=s.id and a.duty_id=split_part(p_reference,':',2) and a.member_id=p_member
 join app_private.worship_duties d on d.id=a.duty_id
 left join app_private.church_services c on c.id=s.church_service_id
 where w.duty_reminder_place
$$;
revoke all on function app_private.worship_reminder_line(uuid,text) from public,anon,authenticated,service_role;

-- As in 20261224060000_work_mission_team_links, except that a duty may use the line above instead of its title.
create or replace function app_private.push_queue_reminders(p_now timestamptz default now()) returns integer language plpgsql volatile security definer set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'America/Los_Angeles'; tomorrow date; added integer:=0; c integer;
begin
 if local_now::time<time '18:00' then return 0;end if;
 tomorrow:=local_now::date+1;
 insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
  select a.recipient_member_id,'reminders',left(m.display_name,80),
   left(app_private.push_text('reminders',m.display_name,null,false),180),
   app_private.push_detail('reminders',case when a.all_day then 'Tomorrow: '||a.title else 'Tomorrow '||trim(to_char(a.begins_at at time zone 'America/Los_Angeles','FMHH12:MI AM'))||': '
    ||coalesce(case when m.module_key='worship-duty' then app_private.worship_reminder_line(a.recipient_member_id,a.external_reference) end,a.title) end),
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

commit;
