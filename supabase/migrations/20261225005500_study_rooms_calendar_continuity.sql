-- Keep the used portion of a released Study Rooms reservation in the private calendar.
begin;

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
  from (
   select x.* from (
    select scheduled.* from app_private.module_activities scheduled
    where scheduled.recipient_member_id=who and scheduled.status='scheduled'
    union all
    -- Early release keeps the occupied portion under the same UID. Its activity
    -- stays cancelled for reminders. A full cancellation leaves no event.
    select released.* from app_private.study_bookings b
    join app_private.module_activities released
     on released.module_id='91000000-0000-4000-8000-000000000001'
     and released.external_reference='study:'||b.id
     and released.recipient_member_id=b.member_id and released.status='cancelled'
    where b.member_id=who and b.purpose<>'hold' and b.state='ended'
   ) x
   where x.begins_at>=now()-interval '30 days' and x.begins_at<now()+interval '180 days'
   order by x.begins_at,x.id limit 500
  ) a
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

commit;
