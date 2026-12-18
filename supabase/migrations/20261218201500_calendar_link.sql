-- Personal calendar link (one app plan ss-f11, ss-p09, hm-p07; build thread A3, 2026-12-18).
-- Privacy rules: docs/notifications/PRIVACY.md section 3. One private link per member, made of a long random code
-- (two random UUIDs, 244 random bits) with no name in it. The member creates, resets or removes it. The feed shows
-- only the member's own items, and stops when their sign-in stops. The address is served by
-- app/api/calendar/[token] only while LVZ_CALENDAR_LINK_ENABLED is true.
begin;

create table app_private.member_calendar_links (
 member_id uuid primary key references public.members on delete restrict,
 token text not null unique check(token ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 last_read_at timestamptz
);
comment on table app_private.member_calendar_links is 'merge: stays. The calendar link of one member; the feed needs a working account.';
alter table app_private.member_calendar_links enable row level security;
revoke all on app_private.member_calendar_links from public,anon,authenticated,service_role;

create function app_private.calendar_link() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=app_private.current_member_id(); l app_private.member_calendar_links;
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 select * into l from app_private.member_calendar_links where member_id=actor;
 return jsonb_build_object('token',l.token,'createdAt',l.created_at,'lastReadAt',l.last_read_at);
end $$;

create function app_private.calendar_link_command(p_command jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=app_private.current_member_id(); op text:=p_command->>'op';
 fresh text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
begin
 if actor is null then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_command)<>'object' or exists(select 1 from jsonb_object_keys(p_command) k where k<>'op') then raise exception 'Invalid command' using errcode='22023';end if;
 if op='create' then
  -- Retry safe: a second tap keeps the link the first tap made.
  insert into app_private.member_calendar_links(member_id,token) values(actor,fresh) on conflict(member_id) do nothing;
 elsif op='reset' then
  insert into app_private.member_calendar_links(member_id,token) values(actor,fresh)
   on conflict(member_id) do update set token=excluded.token,created_at=clock_timestamp(),last_read_at=null;
 elsif op='remove' then
  delete from app_private.member_calendar_links where member_id=actor;
 else raise exception 'Invalid command' using errcode='22023';
 end if;
 insert into app_private.notification_audit(member_id,operation) values(actor,'settings');
 return app_private.calendar_link();
end $$;

-- Server only. Unknown, reset or stopped links answer null (the page says "not found").
create function app_private.calendar_feed(p_token text) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid; items jsonb:='[]'::jsonb; prayer jsonb:='[]'::jsonb;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null;end if;
 select member_id into who from app_private.member_calendar_links where token=p_token;
 if who is null or not app_private.has_member_account(who) then return null;end if;
 update app_private.member_calendar_links set last_read_at=now() where member_id=who and (last_read_at is null or last_read_at<now()-interval '1 hour');
 select coalesce(jsonb_agg(jsonb_build_object('uid','a-'||a.id,'title',a.title,'location',a.location_label,'app',m.display_name,
   'route',m.route_path,'startsAt',a.begins_at,'endsAt',a.ends_at) order by a.begins_at,a.id),'[]'::jsonb)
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

create function public.calendar_link() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.calendar_link()$$;
create function public.calendar_link_command(p_command jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.calendar_link_command(p_command)$$;
create function public.calendar_feed(p_token text) returns jsonb language sql volatile security invoker set search_path='' as $$select app_private.calendar_feed(p_token)$$;

do $$
declare f text;
begin
 foreach f in array array['app_private.calendar_link()','app_private.calendar_link_command(jsonb)','app_private.calendar_feed(text)',
  'public.calendar_link()','public.calendar_link_command(jsonb)','public.calendar_feed(text)'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
grant execute on function app_private.calendar_link(),app_private.calendar_link_command(jsonb) to authenticated;
grant execute on function public.calendar_link(),public.calendar_link_command(jsonb) to authenticated;
grant execute on function app_private.calendar_feed(text) to service_role;
grant execute on function public.calendar_feed(text) to service_role;
commit;
