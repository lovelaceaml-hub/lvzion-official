-- Talk: a space for each Worship Duty department, live cover cards and the weekly services post
-- (Talk plan tk-p08 with tk-f01, tk-f49, tk-f52 to tk-f56 and tk-s07; Anthony's answers of 2026-12-18 in plan-brief v7).
--
-- * Spaces: one per row of app_private.worship_departments, made here and by a trigger for new departments. Nobody
--   creates spaces (tk-d04 a). Readers: Worship Duty access plus a current membership in the department, or a leader
--   of the department (worship_can_manage on one of its duties, which includes the owner). Leaders look after it.
-- * Cards: a message of kind 'card' with no writer and no text (talk_cards). It keeps a reference to the real record,
--   never a copy, so it always shows the live state (tk-f54). The buttons run Worship Duty's own commands under the
--   member's own access (tk-f53); nothing here changes a duty.
--   - 'cover': posted when a member says "I can't make it" and opens the duty for cover. Shows the duty, the service,
--     Needs cover / Covered / Past, and "I can cover" for members who can take it (worship_can_cover). It never says
--     who asked off or why (the My Week rule).
--   - 'week': each Sunday from 7 AM Las Vegas time, the department's services from that Sunday to Saturday with open
--     places and the reader's own duties. Leaders switch it off per department (department.weekly).
-- * Limits (tk-f56): at most 30 cards per space per day; one live cover card per duty (a reopened duty moves its card
--   to the bottom); one week card per space per week.
-- * The top of a department space shows its next service and its open places (tk-f49).
-- Needs the Worship Duty migrations through 20261219071000 and Talk through 20261219081000.
-- Rollback: drop the triggers talk_cover_opened, talk_card_clear, talk_department_signal_*, talk_department_space;
-- cron.unschedule('lvz-talk-weekly'); restore talk_command_more and talk_message_json from 20261219081000 and
-- 20261219080000, and talk_space_open, talk_reads_space, talk_moderates, talk_group_of, talk_space_name, talk_my_spaces
-- and talk_space from 20261218150000/20261218200100; delete the card and department rows; restore the two checks.
begin;

-- ---- Spaces ----
alter table app_private.talk_spaces drop constraint talk_spaces_check,drop constraint talk_spaces_kind_check;
alter table app_private.talk_spaces add column department_key text references app_private.worship_departments on delete restrict;
alter table app_private.talk_spaces
 add constraint talk_spaces_kind_check check(kind in ('group','unit','department')),
 add constraint talk_spaces_check check(
  (kind='group' and group_id is not null and unit_id is null and department_key is null)
  or (kind='unit' and unit_id is not null and group_id is null and department_key is null)
  or (kind='department' and department_key is not null and group_id is null and unit_id is null));
create unique index talk_spaces_department_idx on app_private.talk_spaces(department_key) where kind='department';
insert into app_private.talk_spaces(kind,department_key) select 'department',w.department_key from app_private.worship_departments w
 where not exists(select 1 from app_private.talk_spaces s where s.kind='department' and s.department_key=w.department_key);
create function app_private.talk_department_space() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.talk_spaces(kind,department_key) values('department',new.department_key) on conflict do nothing;
 return null;
end $$;
create trigger talk_department_space after insert on app_private.worship_departments for each row execute function app_private.talk_department_space();

create table app_private.talk_department_settings(
 department_key text primary key references app_private.worship_departments on delete cascade,
 weekly boolean not null default true,
 updated_by uuid references public.members on delete set null,
 updated_at timestamptz not null default clock_timestamp()
);
alter table app_private.talk_department_settings enable row level security;
revoke all on app_private.talk_department_settings from public,anon,authenticated,service_role;

-- In the department: a current membership in the department behind it.
create function app_private.talk_department_member(p_member uuid,p_key text) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from app_private.worship_departments w
  join public.departments d on d.id=w.department_id and d.is_active
  join public.department_memberships dm on dm.department_id=d.id and dm.member_id=p_member and dm.ended_at is null and dm.started_at<=now()
  where w.department_key=p_key) $$;
-- Leads the department: may schedule one of its duties (department manager with the Worship Duty grant, or the owner).
create function app_private.talk_department_leader(p_member uuid,p_key text) returns boolean language sql stable set search_path='' as $$
 select p_member is not null and exists(select 1 from app_private.worship_duties d where d.department_key=p_key and app_private.worship_can_manage(p_member,d.id)) $$;

create or replace function app_private.talk_group_of(s app_private.talk_spaces) returns uuid language sql stable set search_path='' as $$
 select case s.kind when 'group' then s.group_id when 'unit' then (select u.group_id from public.church_units u where u.id=s.unit_id) end $$;
create or replace function app_private.talk_space_open(s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select case s.kind when 'group' then exists(select 1 from public.church_groups g where g.id=s.group_id and g.is_active)
  when 'unit' then exists(select 1 from public.church_units u join public.church_groups g on g.id=u.group_id where u.id=s.unit_id and u.is_active and g.is_active)
  else exists(select 1 from app_private.worship_departments w where w.department_key=s.department_key and w.active) end $$;
create or replace function app_private.talk_reads_space(p_member uuid,s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select coalesce(p_member is not null and app_private.talk_space_open(s) and case s.kind
  when 'group' then app_private.gg_sees_group(p_member,s.group_id)
  when 'unit' then app_private.gg_sees_unit(p_member,app_private.talk_group_of(s),s.unit_id)
  else app_private.module_allowed(p_member,app_private.worship_module_id())
   and (app_private.talk_department_member(p_member,s.department_key) or app_private.talk_department_leader(p_member,s.department_key)) end,false) $$;
create or replace function app_private.talk_moderates(p_member uuid,s app_private.talk_spaces) returns boolean language sql stable set search_path='' as $$
 select coalesce(case s.kind when 'department' then app_private.talk_department_leader(p_member,s.department_key)
  else app_private.gg_group_leader(p_member,app_private.talk_group_of(s))
   or (s.kind='unit' and app_private.gg_unit_leader(p_member,s.unit_id)) end,false) $$;
create or replace function app_private.talk_space_name(s app_private.talk_spaces) returns text language sql stable set search_path='' as $$
 select case s.kind when 'group' then (select name from public.church_groups where id=s.group_id)
  when 'unit' then (select name from public.church_units where id=s.unit_id)
  else (select label from app_private.worship_departments where department_key=s.department_key) end $$;
create or replace function app_private.talk_my_spaces(p_member uuid) returns setof app_private.talk_spaces language sql stable set search_path='' as $$
 select s.* from app_private.talk_spaces s
 where app_private.talk_reads_space(p_member,s)
  and (s.kind='group' and (s.group_id=(app_private.gg_placement(p_member)).group_id or app_private.gg_group_leader(p_member,s.group_id))
   or s.kind='unit' and exists(select 1 from public.church_units u where u.id=s.unit_id
    and (u.id=(app_private.gg_placement(p_member)).unit_id or app_private.gg_unit_leader(p_member,u.id) or app_private.gg_group_leader(p_member,u.group_id)))
   or s.kind='department') $$;

-- The top of a department space: its next service with open places, and the weekly post switch.
create function app_private.talk_department_json(s app_private.talk_spaces) returns jsonb language sql stable set search_path='' as $$
 select case when s.kind='department' then jsonb_build_object('key',s.department_key,
  'weekly',coalesce((select t.weekly from app_private.talk_department_settings t where t.department_key=s.department_key),true),
  'next',(select jsonb_build_object('serviceId',v.id,'worship',v.worship_type,'period',v.period,'startsAt',v.begins_at,
    'open',(select count(*)::int from app_private.worship_cover_cells(v.begins_at,v.begins_at+interval '1 second') c
     join app_private.worship_duties d on d.id=c.duty_id where c.service_id=v.id and d.department_key=s.department_key))
   from app_private.worship_services v where v.status='published' and v.begins_at>now()
    and exists(select 1 from app_private.worship_duties d where d.department_key=s.department_key and app_private.worship_has_duty(v.worship_type,v.period,d.id))
   order by v.begins_at,v.id limit 1)) end $$;

do $$ declare d text;n text;begin
 d:=pg_get_functiondef('app_private.talk_space(uuid,timestamptz)'::regprocedure);
 n:=replace(d,$a$'who',case s.kind when 'group' then$a$,
  $b$'department',app_private.talk_department_json(s),'who',case s.kind when 'department' then 'Members of this department and its leaders can read this.' when 'group' then$b$);
 if n=d then raise exception 'talk_space anchor not found';end if;
 execute n;
end $$;

-- ---- Cards ----
alter table app_private.talk_messages drop constraint talk_messages_kind_check,drop constraint talk_messages_check;
alter table app_private.talk_messages
 add constraint talk_messages_kind_check check(kind in ('message','milestone','card')),
 add constraint talk_messages_check check(
  (kind='message' and author_id is not null and goal_id is null)
  or (kind='milestone' and goal_id is not null and period_start is not null and not pinned)
  or (kind='card' and author_id is null and goal_id is null and body is null and not pinned));

create table app_private.talk_cards(
 message_id uuid primary key references app_private.talk_messages on delete cascade,
 space_id uuid not null references app_private.talk_spaces on delete cascade,
 card text not null check(card in ('cover','week')),
 service_id uuid references app_private.worship_services on delete cascade,
 duty_id text references app_private.worship_duties on delete cascade,
 week_start date,
 check((card='cover' and service_id is not null and duty_id is not null and week_start is null)
  or (card='week' and week_start is not null and service_id is null and duty_id is null))
);
create unique index talk_cards_cover_idx on app_private.talk_cards(service_id,duty_id) where card='cover';
create unique index talk_cards_week_idx on app_private.talk_cards(space_id,week_start) where card='week';
alter table app_private.talk_cards enable row level security;
revoke all on app_private.talk_cards from public,anon,authenticated,service_role;
create function app_private.talk_card_clear() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from app_private.talk_cards where message_id=new.id;return null;end $$;
create trigger talk_card_clear after update of deleted_at on app_private.talk_messages for each row
 when (new.deleted_at is not null and old.deleted_at is null) execute function app_private.talk_card_clear();

-- The one way a module posts into a space (tk-f52). Returns the new message, or null when a limit says no.
create function app_private.talk_post_card(p_space uuid,p_card text,p_service uuid,p_duty text,p_week date) returns uuid language plpgsql volatile security definer set search_path='' as $$
declare v_old uuid;v_id uuid;begin
 if (select count(*) from app_private.talk_cards k join app_private.talk_messages m on m.id=k.message_id
  where k.space_id=p_space and m.created_at>clock_timestamp()-interval '1 day')>=30 then return null;end if;
 if p_card='week' and exists(select 1 from app_private.talk_cards where space_id=p_space and card='week' and week_start=p_week) then return null;end if;
 if p_card='cover' then
  -- A duty opened again moves its card to the bottom instead of adding a second one.
  select message_id into v_old from app_private.talk_cards where card='cover' and service_id=p_service and duty_id=p_duty;
  if v_old is not null then perform app_private.talk_clear_message(v_old,null);end if;
 end if;
 insert into app_private.talk_messages(space_id,author_id,kind,body) values(p_space,null,'card',null) returning id into v_id;
 insert into app_private.talk_cards(message_id,space_id,card,service_id,duty_id,week_start) values(v_id,p_space,p_card,p_service,p_duty,p_week);
 return v_id;
end $$;

-- "I can't make it" with cover open (My Week) puts a cover card in the duty's department space.
create function app_private.talk_cover_opened() returns trigger language plpgsql security definer set search_path='' as $$
declare v_service uuid;v_duty text;v_space uuid;begin
 if not new.cover_open or (tg_op='UPDATE' and old.cover_open) then return null;end if;
 select r.service_id,r.duty_id into v_service,v_duty from app_private.worship_requests r where r.id=new.request_id;
 select s.id into v_space from app_private.talk_spaces s join app_private.worship_duties d on d.department_key=s.department_key
  where d.id=v_duty and s.kind='department';
 if v_space is null then return null;end if;
 -- Talk never stands in the way of the duty change itself.
 begin perform app_private.talk_post_card(v_space,'cover',v_service,v_duty,null);
 exception when others then raise notice 'Talk cover card not posted: %',sqlerrm;end;
 return null;
end $$;
create trigger talk_cover_opened after insert or update of cover_open on app_private.worship_cover_requests
 for each row execute function app_private.talk_cover_opened();

-- A duty, an offer or a request changing makes open department pages refresh their cards (text free, like messages).
create function app_private.talk_department_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare v_space uuid;v_duty text;begin
 v_duty:=to_jsonb(new)->>'duty_id';
 select s.id into v_space from app_private.talk_spaces s join app_private.worship_duties d on d.department_key=s.department_key where d.id=v_duty and s.kind='department';
 if v_space is not null then perform app_private.talk_signal(v_space);end if;
 return null;
end $$;
create trigger talk_department_signal_assignments after insert or update on app_private.worship_assignments for each row execute function app_private.talk_department_signal();
create trigger talk_department_signal_offers after insert or update on app_private.worship_cover_offers for each row execute function app_private.talk_department_signal();
create trigger talk_department_signal_requests after insert or update on app_private.worship_requests for each row execute function app_private.talk_department_signal();

-- What a card shows right now, for this reader.
create function app_private.talk_card_json(m app_private.talk_messages,p_actor uuid) returns jsonb language sql stable set search_path='' as $$
 select case when m.kind<>'card' or m.deleted_at is not null or k.message_id is null then null
  when k.card='cover' then (select jsonb_build_object('card','cover','serviceId',v.id,'dutyId',d.id,'duty',d.label,'department',w.label,
    'worship',v.worship_type,'period',v.period,'startsAt',v.begins_at,
    'state',case when v.status<>'published' then 'gone' when v.begins_at<=now() then 'past' when c.service_id is not null then 'open' else 'filled' end,
    'offered',c.service_id is not null and exists(select 1 from app_private.worship_cover_offers o where o.service_id=c.service_id and o.duty_id=c.duty_id
     and o.member_id=p_actor and o.withdrawn_at is null and o.assignment_version=c.assignment_version and o.request_id is not distinct from c.request_id),
    'canOffer',c.service_id is not null and c.holder_id is distinct from p_actor and app_private.worship_can_cover(p_actor,v.id,d.id))
   from app_private.worship_services v join app_private.worship_duties d on d.id=k.duty_id
    join app_private.worship_departments w on w.department_key=d.department_key
    left join lateral (select x.* from app_private.worship_cover_cells(v.begins_at,v.begins_at+interval '1 second') x
     where x.service_id=v.id and x.duty_id=d.id) c on true
   where v.id=k.service_id)
  else (select jsonb_build_object('card','week','weekStart',k.week_start,'department',(select label from app_private.worship_departments where department_key=sp.department_key),
    'services',coalesce(jsonb_agg(jsonb_build_object('serviceId',v.id,'worship',v.worship_type,'period',v.period,'startsAt',v.begins_at,
     'places',(select count(*)::int from app_private.worship_duties d where d.department_key=sp.department_key and app_private.worship_has_duty(v.worship_type,v.period,d.id)),
     'open',(select count(*)::int from app_private.worship_cover_cells(v.begins_at,v.begins_at+interval '1 second') c
      join app_private.worship_duties d on d.id=c.duty_id where c.service_id=v.id and d.department_key=sp.department_key),
     'mine',coalesce((select jsonb_agg(d.label order by d.sort_order) from app_private.worship_assignments a join app_private.worship_duties d on d.id=a.duty_id
      where a.service_id=v.id and a.member_id=p_actor and d.department_key=sp.department_key),'[]'::jsonb))
     order by v.begins_at,v.id) filter (where v.id is not null),'[]'::jsonb))
   from app_private.talk_spaces sp left join app_private.worship_services v on v.status='published'
    and v.begins_at>=k.week_start::timestamp at time zone 'America/Los_Angeles'
    and v.begins_at<(k.week_start+7)::timestamp at time zone 'America/Los_Angeles'
    and exists(select 1 from app_private.worship_duties d where d.department_key=sp.department_key and app_private.worship_has_duty(v.worship_type,v.period,d.id))
   where sp.id=k.space_id group by sp.department_key)
  end
 from (select 1) one left join app_private.talk_cards k on k.message_id=m.id $$;

create or replace function app_private.talk_message_json(m app_private.talk_messages,s app_private.talk_spaces,p_actor uuid,p_moderates boolean) returns jsonb language sql stable set search_path='' as $$
 select b||jsonb_build_object('forward',fw)
  -- A card with no note has nothing of its own to edit.
  ||case when fw is not null and m.body is null then jsonb_build_object('canEdit',false) else '{}'::jsonb end
  -- Only the writer learns how many have seen their message.
  ||case when m.author_id=p_actor and m.kind='message' and m.deleted_at is null
   then jsonb_build_object('seenBy',(select count(*)::int from app_private.talk_seen_ids(m,s))) else '{}'::jsonb end
  -- Saved and its reminder are the reader's own.
  ||jsonb_build_object('saved',sv.message_id is not null,'remindAt',sv.remind_at)
  -- A poll: choices with counts and the reader's own choice.
  ||jsonb_build_object('poll',app_private.talk_poll_json(m,p_actor,p_moderates))
  -- A module's card: the live state of the record it points at.
  ||jsonb_build_object('card',app_private.talk_card_json(m,p_actor))
 from (select app_private.talk_message_json_base(m,s,p_actor,p_moderates) b,app_private.talk_forward_json(m,p_actor) fw) x
  left join app_private.talk_saved sv on sv.member_id=p_actor and sv.message_id=m.id $$;

-- ---- The weekly services post (tk-s07) ----
-- Sundays from 7 AM Las Vegas time: one card per department space with services that week, unless its leaders
-- switched it off. Safe to run any time; p_now is for checks.
create function app_private.talk_post_weeks(p_now timestamptz default null) returns integer language plpgsql volatile security definer set search_path='' as $$
declare v_local timestamp:=coalesce(p_now,clock_timestamp()) at time zone 'America/Los_Angeles';v_week date;s app_private.talk_spaces;n integer:=0;begin
 if extract(dow from v_local)<>0 or extract(hour from v_local)<7 then return 0;end if;
 v_week:=v_local::date;
 for s in select * from app_private.talk_spaces where kind='department' order by department_key loop
  continue when not app_private.talk_space_open(s)
   or not coalesce((select t.weekly from app_private.talk_department_settings t where t.department_key=s.department_key),true)
   or exists(select 1 from app_private.talk_cards where space_id=s.id and card='week' and week_start=v_week)
   or not exists(select 1 from app_private.worship_services v where v.status='published'
    and v.begins_at>=v_week::timestamp at time zone 'America/Los_Angeles' and v.begins_at<(v_week+7)::timestamp at time zone 'America/Los_Angeles'
    and exists(select 1 from app_private.worship_duties d where d.department_key=s.department_key and app_private.worship_has_duty(v.worship_type,v.period,d.id)));
  if app_private.talk_post_card(s.id,'week',null,null,v_week) is not null then n:=n+1;end if;
 end loop;
 return n;
end $$;

-- department.weekly {spaceId, on}: the department's leaders switch the Sunday post.
create function app_private.talk_cmd_department(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
declare s app_private.talk_spaces;begin
 perform app_private.gg_keys(p,array['op','requestId','spaceId','on'],array[]::text[]);
 if jsonb_typeof(p->'on') is distinct from 'boolean' then raise exception 'TALK_INVALID' using errcode='22023';end if;
 select * into s from app_private.talk_spaces where id=app_private.gg_uuid(p->'spaceId');
 if not found or s.kind<>'department' or not app_private.talk_reads_space(p_actor,s) or not app_private.talk_moderates(p_actor,s) then
  raise exception 'TALK_DENIED' using errcode='42501';end if;
 insert into app_private.talk_department_settings(department_key,weekly,updated_by,updated_at) values(s.department_key,(p->>'on')::boolean,p_actor,clock_timestamp())
  on conflict(department_key) do update set weekly=excluded.weekly,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 insert into app_private.talk_audit(actor_id,operation,target_id) values(p_actor,'department.weekly',s.id);
 perform app_private.talk_signal(s.id);
 return jsonb_build_object('ok',true,'id',s.id);
end $$;

create or replace function app_private.talk_command_more(p_actor uuid,p jsonb) returns jsonb language plpgsql volatile set search_path='' as $$
begin
 case p->>'op'
  when 'message.forward' then return app_private.talk_cmd_forward(p_actor,p);
  when 'message.save' then return app_private.talk_cmd_save(p_actor,p);
  when 'poll.create','poll.vote','poll.close' then return app_private.talk_cmd_poll(p_actor,p);
  when 'schedule.create','schedule.cancel' then return app_private.talk_cmd_schedule(p_actor,p);
  when 'department.weekly' then return app_private.talk_cmd_department(p_actor,p);
  else return null;
 end case;
end $$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='app_private' and p.proname in ('talk_department_space','talk_department_member','talk_department_leader',
   'talk_department_json','talk_card_clear','talk_post_card','talk_cover_opened','talk_department_signal','talk_card_json','talk_post_weeks',
   'talk_cmd_department') loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
-- Functions replaced above keep the grants they had.

-- Hourly on the database's own scheduler, where it exists; the function itself waits for Sunday 7 AM.
do $outer$
begin
 if not exists(select 1 from pg_available_extensions where name='pg_cron') then
  raise notice 'pg_cron is not available; the weekly Talk post runs only when talk_post_weeks() is called';
  return;
 end if;
 create extension if not exists pg_cron;
 perform cron.schedule('lvz-talk-weekly','5 * * * *','select app_private.talk_post_weeks()');
end $outer$;
commit;
