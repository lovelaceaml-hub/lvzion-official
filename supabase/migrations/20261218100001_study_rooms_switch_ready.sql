-- Study Rooms: ready for the switch day (Anthony's plan choices of 2026-12-17, plan page tab Study Rooms).
-- Additive. Needs 20261217010000_study_rooms_first_day.
-- 1. Booking here stays shut until both switch guards are set: the first day here, and the old booking page's
--    last day (before that first day). Cancel, End early, release and notes keep working.
-- 2. A manager can release another member's booking with a reason. The member gets a notice.
-- 3. Managers keep a private note on a booking.
-- 4. Notices tell a member when a manager or a priority booking released, moved, shortened or replaced
--    their booking, with "Reserve another time" on the screen.
-- 5. Priority takeover (Contact over New Member over Other), off until the owner turns it on, after the notices.
-- 6. Placed members see a short name and the purpose on other people's bookings. The TV and the feed never do.
-- 7. A rooms feed of room and time only, for the iPhone widget, and room names for the lobby rooms screen.
-- 8. Booking details older than 56 days are cleared once a day by the first booking change of the day.
-- Rollback: pause booking (owner settings), then redeploy the earlier app build. Nothing here deletes a booking.
begin;

alter table app_private.study_booking_activation
 add column old_last_day date,
 add column takeover_on boolean not null default false,
 add column details_cleared_on date;

create table app_private.study_notices(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id) on delete restrict,
 booking_id uuid not null references app_private.study_bookings(id) on delete restrict,
 kind text not null check(kind in ('released','changed','moved','shortened','replaced')),
 reason text check(reason is null or length(reason) between 1 and 240),
 detail jsonb not null default '{}'::jsonb,
 ref text not null unique,
 created_at timestamptz not null default clock_timestamp(),
 seen_at timestamptz);
create index study_notices_member_recent on app_private.study_notices(member_id,created_at desc);
alter table app_private.study_notices enable row level security;
revoke all on table app_private.study_notices from public,anon,authenticated,service_role;

create table app_private.study_booking_notes(
 booking_id uuid primary key references app_private.study_bookings(id) on delete restrict,
 note text not null check(length(btrim(note)) between 1 and 1000),
 updated_by uuid not null references public.members(id) on delete restrict,
 updated_at timestamptz not null default clock_timestamp());
alter table app_private.study_booking_notes enable row level security;
revoke all on table app_private.study_booking_notes from public,anon,authenticated,service_role;

-- Both guards: a first day here, and the old page's last day set to a day before it.
create function app_private.study_switch_ready() returns boolean
 language sql stable set search_path='' as $$
 select coalesce((select g.first_book_day is not null and g.old_last_day is not null and g.old_last_day<g.first_book_day
  from app_private.study_booking_activation g where g.id),false)
$$;
revoke all on function app_private.study_switch_ready() from public,anon,authenticated,service_role;

create function app_private.study_placed(p_member uuid) returns boolean
 language sql stable set search_path='' as $$
 select (app_private.gg_placement(p_member)).member_id is not null
$$;
revoke all on function app_private.study_placed(uuid) from public,anon,authenticated,service_role;

-- "John", or "John S" when another booker that day shares the first name with a different last name.
create function app_private.study_short_name(p_member uuid,p_day date) returns text
 language sql stable set search_path='' as $$
 with names as (
  select m.id,regexp_split_to_array(btrim(regexp_replace(btrim(m.display_name),
   '^(brother|bro|sister|sis|elder|missionary|deacon|deaconess|pastor)\.?\s+','','i')),'\s+') w
  from public.members m
  where m.id=p_member or m.id in (select b.member_id from app_private.study_bookings b
   where b.book_day=p_day and b.state in ('confirmed','ended') and b.purpose<>'hold')),
 me as (select w from names where id=p_member)
 select case when coalesce((select w[1] from me),'')='' then 'Reserved'
  else left((select w[1] from me),40)||case when (select cardinality(w) from me)>1 and exists(
   select 1 from names n,me where n.id<>p_member and lower(n.w[1])=lower(me.w[1])
    and lower(n.w[cardinality(n.w)])<>lower(me.w[cardinality(me.w)]))
   then ' '||upper(left((select w[cardinality(w)] from me),1)) else '' end end
$$;
revoke all on function app_private.study_short_name(uuid,date) from public,anon,authenticated,service_role;

create function app_private.study_rank(p_purpose text) returns integer
 language sql immutable set search_path='' as $$
 select case p_purpose when 'contact' then 3 when 'new-member' then 2 when 'other' then 1 else 99 end
$$;
revoke all on function app_private.study_rank(text) from public,anon,authenticated,service_role;

create function app_private.study_names(p_booking uuid) returns text
 language sql stable set search_path='' as $$
 select string_agg(r.name,' + ' order by r.sort_order,r.id) from app_private.study_booking_resources br
 join app_private.study_resources r on r.id=br.resource_id where br.booking_id=p_booking
$$;
revoke all on function app_private.study_names(uuid) from public,anon,authenticated,service_role;

-- One notice for the member whose booking changed. The ref makes a replayed request write nothing twice.
create function app_private.study_notify(p_booking uuid,p_kind text,p_reason text,p_ref text,p_detail jsonb default '{}'::jsonb)
 returns void language sql volatile set search_path='' as $$
 insert into app_private.study_notices(member_id,booking_id,kind,reason,detail,ref)
 select b.member_id,b.id,p_kind,left(nullif(btrim(p_reason),''),240),
  jsonb_build_object('day',b.book_day,'start',b.start_min,'end',b.end_min,'resources',app_private.study_names(b.id))||coalesce(p_detail,'{}'::jsonb),p_ref
 from app_private.study_bookings b where b.id=p_booking and b.purpose<>'hold'
 on conflict (ref) do nothing
$$;
revoke all on function app_private.study_notify(uuid,text,text,text,jsonb) from public,anon,authenticated,service_role;

-- Clears what was typed on finished and cancelled bookings older than 56 days (Anthony, 2026-12-17: 56 days).
-- The booking row, its times and the audit trail stay; the detail, cancel reason, notes, notices and request
-- receipts go. Runs at most once per Las Vegas day, under the shared lock.
create function app_private.study_clear_old_details() returns void
 language plpgsql volatile set search_path='' as $$
declare today date:=(app_private.study_clock() at time zone 'America/Los_Angeles')::date;cutoff date:=today-56;
begin
 if coalesce((select details_cleared_on from app_private.study_booking_activation where id),'-infinity'::date)>=today then return;end if;
 update app_private.study_booking_activation set details_cleared_on=today where id;
 delete from app_private.study_booking_notes n using app_private.study_bookings b where b.id=n.booking_id and b.book_day<cutoff;
 delete from app_private.study_notices n using app_private.study_bookings b where b.id=n.booking_id and b.book_day<cutoff;
 update app_private.study_bookings set private_detail='Removed after 56 days',cancel_reason=null
  where book_day<cutoff and (private_detail<>'Removed after 56 days' or cancel_reason is not null);
 -- Receipts only guard against a repeated tap; after 56 days they hold nothing anyone needs.
 delete from app_private.study_request_receipts where created_at<(today-56)::timestamp at time zone 'America/Los_Angeles';
end $$;
revoke all on function app_private.study_clear_old_details() from public,anon,authenticated,service_role;

-- A manager frees another member's booking: cancelled if it has not started, otherwise ended from the next half-hour.
create function app_private.study_room_release(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();req uuid;b app_private.study_bookings%rowtype;old app_private.study_request_receipts%rowtype;
 local_now timestamp;inner_cmd jsonb;result_data jsonb;
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') or not app_private.study_is_manager(a)
 then raise exception 'Reservation manager required' using errcode='42501';end if;
 if exists(select 1 from jsonb_each(p_command) x where x.key not in ('requestId','action','bookingId','reason','expectedVersion')
  or (x.key='expectedVersion' and (jsonb_typeof(x.value)<>'number' or (x.value#>>'{}')!~'^[0-9]+$'))
  or (x.key<>'expectedVersion' and jsonb_typeof(x.value)<>'string'))
  or coalesce(p_command->>'requestId','')!~*'^[0-9a-f-]{36}$' or coalesce(p_command->>'bookingId','')!~*'^[0-9a-f-]{36}$'
 then raise exception 'Invalid command fields' using errcode='22023';end if;
 req:=(p_command->>'requestId')::uuid;
 select * into old from app_private.study_request_receipts where member_id=a and request_id=req;
 if found then if old.command<>p_command then raise exception 'Request ID reused' using errcode='22023';end if;return old.result;end if;
 select * into b from app_private.study_bookings where id=(p_command->>'bookingId')::uuid for update;
 if b.id is null or b.purpose='hold' or b.member_id=a then raise exception 'Only another member''s booking can be released' using errcode='22023';end if;
 local_now:=app_private.study_clock() at time zone 'America/Los_Angeles';
 inner_cmd:=p_command||jsonb_build_object('action',case when b.book_day+make_interval(mins=>b.start_min)<local_now then 'end_early' else 'cancel' end);
 result_data:=app_private.study_room_command_open_impl(inner_cmd)||jsonb_build_object('action','release');
 update app_private.study_request_receipts set command=p_command,result=result_data where member_id=a and request_id=req;
 perform app_private.study_notify(b.id,'released',p_command->>'reason','release:'||a||':'||req,
  jsonb_build_object('releasedFrom',(select released_from from app_private.study_bookings where id=b.id)));
 return result_data;
end $$;
revoke all on function app_private.study_room_release(jsonb) from public,anon,authenticated,service_role;

-- A manager-only note. An empty note removes it. Only "note changed" is recorded, never the text.
create function app_private.study_room_note(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();b uuid;note text;
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') or not app_private.study_is_manager(a)
 then raise exception 'Reservation manager required' using errcode='42501';end if;
 if exists(select 1 from jsonb_each(p_command) x where x.key not in ('requestId','action','bookingId','note') or jsonb_typeof(x.value)<>'string')
  or coalesce(p_command->>'bookingId','')!~*'^[0-9a-f-]{36}$' or length(coalesce(p_command->>'note',''))>1000 or not p_command ? 'note'
 then raise exception 'Invalid note' using errcode='22023';end if;
 select id into b from app_private.study_bookings where id=(p_command->>'bookingId')::uuid for update;
 if b is null then raise exception 'Invalid note' using errcode='22023';end if;
 note:=btrim(p_command->>'note');
 if note='' then delete from app_private.study_booking_notes where booking_id=b;
 else
  insert into app_private.study_booking_notes(booking_id,note,updated_by) values(b,note,a)
  on conflict (booking_id) do update set note=excluded.note,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 end if;
 insert into app_private.study_change_history(actor_id,target_id,action,reason) values(a,b,'note',case when note='' then 'Manager note removed' else 'Manager note changed' end);
 return jsonb_build_object('ok',true,'bookingId',b,'action','note');
end $$;
revoke all on function app_private.study_room_note(jsonb) from public,anon,authenticated,service_role;

create function app_private.study_notice_seen(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') then raise exception 'Not authorized' using errcode='42501';end if;
 if exists(select 1 from jsonb_each(p_command) x where x.key not in ('requestId','action','noticeId') or jsonb_typeof(x.value)<>'string')
  or coalesce(p_command->>'noticeId','')!~*'^[0-9a-f-]{36}$' then raise exception 'Invalid notice' using errcode='22023';end if;
 update app_private.study_notices set seen_at=clock_timestamp() where id=(p_command->>'noticeId')::uuid and member_id=a and seen_at is null;
 return jsonb_build_object('ok',true,'action','notice_seen');
end $$;
revoke all on function app_private.study_notice_seen(jsonb) from public,anon,authenticated,service_role;

-- What a priority booking would do. Read only; the same plan is computed again, under the lock, to save it.
-- For each kind asked for, a free unit is used if there is one. Otherwise the unit whose bookings rank lowest
-- (fewest, then list order). Each of those bookings must rank below the new one, be a member booking (never a
-- hold) and not be the asker's own. A booking under way is shortened to end when the new one starts. A booking
-- not yet started moves to another free unit of the same kind if one is free for its whole time; otherwise it
-- is replaced.
create function app_private.study_takeover_plan(p_actor uuid,p_ids uuid[],p_day date,p_start integer,p_end integer,p_purpose text)
 returns jsonb language plpgsql stable set search_path='' as $$
declare local_now timestamp:=app_private.study_clock() at time zone 'America/Los_Angeles';
 wanted integer:=app_private.study_rank(p_purpose);rid uuid;k text;u record;best uuid;best_score bigint;score bigint;
 conflicts uuid[];chosen uuid[]:='{}';affected jsonb:='[]'::jsonb;used jsonb:='[]'::jsonb;c app_private.study_bookings%rowtype;
 held uuid[];moves jsonb;alt uuid;x uuid;bad boolean;
begin
 if wanted not in (2,3) then raise exception 'Only Contact and New Member bookings can take a time' using errcode='22023';end if;
 if p_ids is null or cardinality(p_ids) not between 1 and 3 or cardinality(p_ids)<>(select count(distinct kind) from app_private.study_resources where id=any(p_ids) and active)
 then raise exception 'Select at most one active resource of each kind' using errcode='22023';end if;
 if p_day is null or p_day<local_now::date or p_day>=local_now::date+4 or p_start is null or p_end is null or p_start<600 or p_end>1380
  or p_start>=p_end or p_start%30<>0 or p_end%30<>0 or p_day+make_interval(mins=>p_start)<local_now
 then raise exception 'Invalid interval' using errcode='22023';end if;
 if p_day<app_private.study_first_day() then raise exception 'Booking here starts later' using errcode='22023';end if;
 if exists(select 1 from app_private.study_effective_service_blocks(p_day) where true and start_min<p_end and p_start<end_min)
 then raise exception 'Service time unavailable' using errcode='22023';end if;
 foreach rid in array p_ids loop
  select kind into k from app_private.study_resources where id=rid;
  best:=null;best_score:=null;
  for u in select r.id,r.sort_order from app_private.study_resources r where r.kind=k and r.active
   and not exists(select 1 from app_private.study_closures cl where cl.active and cl.book_day=p_day and (cl.resource_id is null or cl.resource_id=r.id) and cl.start_min<p_end and p_start<cl.end_min)
   order by (r.id=rid) desc,r.sort_order,r.id loop
   select coalesce(array_agg(distinct s.booking_id),'{}') into conflicts from app_private.study_slots s
    where s.resource_id=u.id and s.book_day=p_day and s.minute>=p_start and s.minute<p_end;
   if cardinality(conflicts)=0 then score:=0;
   elsif exists(select 1 from app_private.study_bookings b where b.id=any(conflicts) and (b.state<>'confirmed' or b.purpose='hold'
     or b.member_id=p_actor or app_private.study_rank(b.purpose)>=wanted)) then score:=null;
   else score:=(select max(app_private.study_rank(b.purpose)) from app_private.study_bookings b where b.id=any(conflicts))*1000000
     +cardinality(conflicts)*10000+u.sort_order;
   end if;
   if score is not null and (best_score is null or score<best_score) then best:=u.id;best_score:=score;end if;
   exit when score=0;
  end loop;
  if best is null then raise exception 'That time is taken by bookings that cannot give way' using errcode='23505';end if;
  chosen:=chosen||best;
 end loop;
 for c in select b.* from app_private.study_bookings b where b.id in (select s.booking_id from app_private.study_slots s
   where s.resource_id=any(chosen) and s.book_day=p_day and s.minute>=p_start and s.minute<p_end) order by b.start_min,b.id loop
  select array_agg(s.resource_id order by s.resource_id) into held from (select distinct resource_id from app_private.study_slots
   where booking_id=c.id and resource_id=any(chosen) and book_day=p_day and minute>=p_start and minute<p_end) s;
  if c.book_day+make_interval(mins=>c.start_min)<local_now then
   affected:=affected||jsonb_build_object('bookingId',c.id,'version',c.version,'outcome','shortened','newEnd',p_start);
  else
   moves:='[]'::jsonb;bad:=false;
   foreach x in array held loop
    select r.id into alt from app_private.study_resources r join app_private.study_resources f on f.id=x and f.kind=r.kind
     where r.active and not r.id=any(chosen) and not r.id=any(app_private.study_resource_ids(c.id))
      and not exists(select 1 from app_private.study_closures cl where cl.active and cl.book_day=c.book_day and (cl.resource_id is null or cl.resource_id=r.id) and cl.start_min<c.end_min and c.start_min<cl.end_min)
      and not exists(select 1 from app_private.study_slots s where s.resource_id=r.id and s.book_day=c.book_day and s.minute>=c.start_min and s.minute<c.end_min and s.booking_id<>c.id)
      and not exists(select 1 from jsonb_array_elements(used) e where (e->>'to')::uuid=r.id and (e->>'start')::integer<c.end_min and c.start_min<(e->>'end')::integer)
     order by r.sort_order,r.id limit 1;
    if alt is null then bad:=true;exit;end if;
    moves:=moves||jsonb_build_object('from',x,'to',alt);
    used:=used||jsonb_build_object('to',alt,'start',c.start_min,'end',c.end_min);
   end loop;
   if bad then
    -- Give back the units this booking would have used.
    used:=coalesce((select jsonb_agg(e) from jsonb_array_elements(used) e where not exists(select 1 from jsonb_array_elements(moves) m where m->'to'=e->'to'
     and (e->>'start')::integer=c.start_min and (e->>'end')::integer=c.end_min)),'[]'::jsonb);
    affected:=affected||jsonb_build_object('bookingId',c.id,'version',c.version,'outcome','replaced');
   else
    affected:=affected||jsonb_build_object('bookingId',c.id,'version',c.version,'outcome','moved','moves',moves);
   end if;
  end if;
 end loop;
 return jsonb_build_object('resourceIds',to_jsonb(chosen),'affected',affected);
end $$;
revoke all on function app_private.study_takeover_plan(uuid,uuid[],date,integer,integer,text) from public,anon,authenticated,service_role;

-- The member-facing preview: what will happen, in words the screen can show. Never another member's detail.
create function app_private.study_takeover_preview(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();plan jsonb;ids uuid[];
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') then raise exception 'Not authorized' using errcode='42501';end if;
 if not coalesce((select takeover_on from app_private.study_booking_activation where id),false) then raise exception 'Priority booking is not turned on' using errcode='42501';end if;
 if exists(select 1 from jsonb_each(p_command) x where x.key not in ('requestId','action','resourceIds','day','start','end','purpose'))
  or jsonb_typeof(p_command->'resourceIds')<>'array' or jsonb_typeof(p_command->'start')<>'number' or jsonb_typeof(p_command->'end')<>'number'
  or coalesce(p_command->>'day','')!~'^\d{4}-\d{2}-\d{2}$'
  or exists(select 1 from jsonb_array_elements(p_command->'resourceIds') v where jsonb_typeof(v)<>'string' or (v#>>'{}')!~*'^[0-9a-f-]{36}$')
 then raise exception 'Invalid command fields' using errcode='22023';end if;
 select array_agg(v::uuid order by o) into ids from jsonb_array_elements_text(p_command->'resourceIds') with ordinality t(v,o);
 plan:=app_private.study_takeover_plan(a,ids,(p_command->>'day')::date,(p_command->>'start')::integer,(p_command->>'end')::integer,p_command->>'purpose');
 return jsonb_build_object('resourceIds',plan->'resourceIds','planToken',md5(plan::text),'affected',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
  'outcome',x->>'outcome','resources',app_private.study_names((x->>'bookingId')::uuid),'start',b.start_min,'end',b.end_min,'newEnd',(x->>'newEnd')::integer,
  'movesTo',(select string_agg(r.name,' + ' order by r.sort_order) from jsonb_array_elements(x->'moves') m join app_private.study_resources r on r.id=(m->>'to')::uuid)))
  order by o) from jsonb_array_elements(plan->'affected') with ordinality t(x,o) join app_private.study_bookings b on b.id=(x->>'bookingId')::uuid),'[]'::jsonb));
end $$;
revoke all on function app_private.study_takeover_preview(jsonb) from public,anon,authenticated,service_role;

-- Saves a priority booking: the plan is computed again under the lock and must match the one the member saw.
create function app_private.study_room_takeover(p_command jsonb) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare a uuid:=app_private.current_member_id();req uuid;old app_private.study_request_receipts%rowtype;plan jsonb;ids uuid[];
 x jsonb;m jsonb;c app_private.study_bookings%rowtype;at_time timestamptz:=app_private.study_clock();d date;s integer;e integer;
 result_data jsonb;previous jsonb;label text;
begin
 if a is null or not app_private.module_allowed(a,'91000000-0000-4000-8000-000000000001') then raise exception 'Not authorized' using errcode='42501';end if;
 if exists(select 1 from jsonb_each(p_command) f where f.key not in ('requestId','action','resourceIds','day','start','end','purpose','detail','planToken'))
  or jsonb_typeof(p_command->'resourceIds')<>'array' or jsonb_typeof(p_command->'start')<>'number' or jsonb_typeof(p_command->'end')<>'number'
  or coalesce(p_command->>'day','')!~'^\d{4}-\d{2}-\d{2}$' or coalesce(p_command->>'requestId','')!~*'^[0-9a-f-]{36}$'
  or jsonb_typeof(p_command->'planToken')<>'string' or jsonb_typeof(p_command->'detail')<>'string'
  or exists(select 1 from jsonb_array_elements(p_command->'resourceIds') v where jsonb_typeof(v)<>'string' or (v#>>'{}')!~*'^[0-9a-f-]{36}$')
 then raise exception 'Invalid command fields' using errcode='22023';end if;
 req:=(p_command->>'requestId')::uuid;
 select * into old from app_private.study_request_receipts where member_id=a and request_id=req;
 if found then if old.command<>p_command then raise exception 'Request ID reused' using errcode='22023';end if;return old.result;end if;
 if not coalesce((select takeover_on from app_private.study_booking_activation where id),false) then raise exception 'Priority booking is not turned on' using errcode='42501';end if;
 select array_agg(v::uuid order by o) into ids from jsonb_array_elements_text(p_command->'resourceIds') with ordinality t(v,o);
 d:=(p_command->>'day')::date;s:=(p_command->>'start')::integer;e:=(p_command->>'end')::integer;
 perform 1 from app_private.study_resources where kind in (select kind from app_private.study_resources where id=any(ids)) order by id for update;
 plan:=app_private.study_takeover_plan(a,ids,d,s,e,p_command->>'purpose');
 if md5(plan::text)<>p_command->>'planToken' then raise exception 'The schedule changed; review again' using errcode='40001';end if;
 for x in select * from jsonb_array_elements(plan->'affected') loop
  select * into c from app_private.study_bookings where id=(x->>'bookingId')::uuid for update;
  if c.version<>(x->>'version')::integer or c.state<>'confirmed' then raise exception 'The schedule changed; review again' using errcode='40001';end if;
  previous:=jsonb_build_object('resourceIds',app_private.study_resource_ids(c.id),'day',c.book_day,'start',c.start_min,'end',c.end_min,'state',c.state,'version',c.version);
  if x->>'outcome'='shortened' then
   update app_private.study_bookings set state='ended',released_at=at_time,released_from=s,version=version+1 where id=c.id;
   delete from app_private.study_slots where booking_id=c.id and minute>=s;
   update app_private.module_activities set ends_at=(c.book_day+make_interval(mins=>s)) at time zone 'America/Los_Angeles'
    where module_id='91000000-0000-4000-8000-000000000001' and external_reference='study:'||c.id;
   perform app_private.study_notify(c.id,'shortened','A Contact or New Member booking needed this time.','takeover:'||a||':'||req||':'||c.id,jsonb_build_object('newEnd',s));
  elsif x->>'outcome'='moved' then
   label:=app_private.study_names(c.id);
   for m in select * from jsonb_array_elements(x->'moves') loop
    update app_private.study_booking_resources set resource_id=(m->>'to')::uuid where booking_id=c.id and resource_id=(m->>'from')::uuid;
    update app_private.study_slots set resource_id=(m->>'to')::uuid where booking_id=c.id and resource_id=(m->>'from')::uuid;
    update app_private.study_bookings set resource_id=(m->>'to')::uuid where id=c.id and resource_id=(m->>'from')::uuid;
   end loop;
   update app_private.study_bookings set version=version+1 where id=c.id;
   update app_private.module_activities set title=left('Study Room Reservation · '||app_private.study_names(c.id),150),location_label=left(app_private.study_names(c.id),140)
    where module_id='91000000-0000-4000-8000-000000000001' and external_reference='study:'||c.id;
   perform app_private.study_notify(c.id,'moved','A Contact or New Member booking needed this time.','takeover:'||a||':'||req||':'||c.id,jsonb_build_object('from',label));
  else
   update app_private.study_bookings set state='cancelled',cancelled_at=at_time,cancelled_by=a,cancel_reason='Replaced by a priority booking',version=version+1 where id=c.id;
   delete from app_private.study_slots where booking_id=c.id;
   update app_private.module_activities set status='cancelled' where module_id='91000000-0000-4000-8000-000000000001' and external_reference='study:'||c.id;
   perform app_private.study_notify(c.id,'replaced','A Contact or New Member booking needed this time.','takeover:'||a||':'||req||':'||c.id);
  end if;
  insert into app_private.study_audit(actor_id,booking_id,action,reason) values(a,c.id,'takeover.'||(x->>'outcome'),'Priority booking');
  insert into app_private.study_change_history(actor_id,target_id,action,reason,previous,next)
   select a,b.id,'takeover.'||(x->>'outcome'),'Priority booking',previous,jsonb_build_object('resourceIds',app_private.study_resource_ids(b.id),'day',b.book_day,
    'start',b.start_min,'end',b.end_min,'state',b.state,'version',b.version,'releasedFrom',b.released_from) from app_private.study_bookings b where b.id=c.id;
 end loop;
 result_data:=app_private.study_room_command_open_impl(jsonb_build_object('requestId',req,'action','reserve','resourceIds',plan->'resourceIds',
  'day',p_command->>'day','start',s,'end',e,'purpose',p_command->>'purpose','detail',p_command->>'detail'));
 result_data:=result_data||jsonb_build_object('action','takeover','affected',jsonb_array_length(plan->'affected'));
 update app_private.study_request_receipts set command=p_command,result=result_data where member_id=a and request_id=req;
 return result_data;
end $$;
revoke all on function app_private.study_room_takeover(jsonb) from public,anon,authenticated,service_role;

-- Every booking change goes through here. Shut until both guards are set; paused by the owner's switch.
create or replace function app_private.study_room_command(p_command jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare act text:=coalesce(p_command->>'action','');a uuid;before app_private.study_bookings%rowtype;result_data jsonb;
begin
 perform pg_advisory_xact_lock(741085);
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>8192 then raise exception 'Invalid command' using errcode='22023';end if;
 perform app_private.study_clear_old_details();
 if act='notice_seen' then return app_private.study_notice_seen(p_command);end if;
 if act='note' then return app_private.study_room_note(p_command);end if;
 if not coalesce((select g.bookings_open from app_private.study_booking_activation g where g.id=true),false)
    and act not in ('cancel','end_early','release') then
  raise exception 'Reservations are paused' using errcode='42501';
 end if;
 if act not in ('cancel','end_early','release') and not app_private.study_switch_ready() then
  raise exception 'Booking here has not opened yet' using errcode='22023';
 end if;
 if act='release' then return app_private.study_room_release(p_command);end if;
 if act='takeover_preview' then return app_private.study_takeover_preview(p_command);end if;
 if act='takeover' then return app_private.study_room_takeover(p_command);end if;
 if act in ('cancel','end_early','reschedule') and coalesce(p_command->>'bookingId','')~*'^[0-9a-f-]{36}$' then
  select * into before from app_private.study_bookings where id=(p_command->>'bookingId')::uuid;
 end if;
 result_data:=app_private.study_room_command_open_impl(p_command);
 a:=app_private.current_member_id();
 -- A manager's change to someone else's booking always reaches that member.
 if before.id is not null and before.member_id<>a and before.purpose<>'hold' then
  perform app_private.study_notify(before.id,case when act='reschedule' then 'changed' else 'released' end,p_command->>'reason',
   'change:'||a||':'||(p_command->>'requestId'));
 end if;
 return result_data;
end $$;

-- The schedule, plus: short names and purposes for placed members, manager notes, the asker's notices,
-- whether booking here is ready and whether priority booking is on.
create or replace function app_private.study_room_schedule(p_day date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare result_data jsonb;a uuid:=app_private.current_member_id();mgr boolean;placed boolean;g app_private.study_booking_activation%rowtype;
begin
 result_data:=app_private.study_room_schedule_open_impl(p_day);
 mgr:=app_private.study_is_manager(a);placed:=app_private.study_placed(a);
 select * into g from app_private.study_booking_activation where id;
 result_data:=jsonb_set(result_data,'{bookings}',coalesce((select jsonb_agg(case
   when mgr then x||jsonb_strip_nulls(jsonb_build_object('note',(select n.note from app_private.study_booking_notes n where n.booking_id=b.id)))
   when (x->>'mine')::boolean or (x->>'hold')::boolean or not placed then x
   else x||jsonb_strip_nulls(jsonb_build_object('label',app_private.study_short_name(b.member_id,b.book_day),'purpose',b.purpose,
    'detail',case when b.purpose='other' then b.private_detail end,'shared',true)) end order by o)
  from jsonb_array_elements(result_data->'bookings') with ordinality t(x,o) join app_private.study_bookings b on b.id=(x->>'id')::uuid),'[]'::jsonb));
 return result_data||jsonb_build_object('startGrace',app_private.study_start_grace(),'firstDay',app_private.study_first_day(),
  'bookingsOpen',coalesce(g.bookings_open,false),'ready',app_private.study_switch_ready(),
  'takeover',coalesce(g.takeover_on,false) and app_private.study_switch_ready(),'placed',placed,
  'notices',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'reason',n.reason,'createdAt',n.created_at)||n.detail order by n.created_at desc)
   from (select * from app_private.study_notices where member_id=a and seen_at is null and created_at>clock_timestamp()-interval '30 days'
    order by created_at desc limit 20) n),'[]'::jsonb));
end $$;

-- The owner's settings, as in 20261217010000_study_rooms_first_day plus oldLastDay.set and takeover.set.
create or replace function app_private.study_room_settings(p_command jsonb default null) returns jsonb
 language plpgsql volatile security definer set search_path='' as $$
declare
 study constant uuid:='91000000-0000-4000-8000-000000000001';
 actor uuid;act text;field text;target uuid;flag boolean;gate app_private.study_booking_activation%rowtype;
 held app_private.module_access_grants%rowtype;at_time timestamptz;today date;first_day date;
begin
 perform pg_advisory_xact_lock(741085);
 actor:=app_private.current_member_id();
 if actor is null or not app_private.module_allowed(actor,study) or not app_private.is_owner(actor)
 then raise exception 'Owner required' using errcode='42501';end if;
 if p_command is not null then
  if jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>1024 then raise exception 'Invalid settings' using errcode='22023';end if;
  act:=p_command->>'action';
  field:=case act when 'booking.set' then 'on' when 'grace.set' then 'on' when 'takeover.set' then 'on' when 'manager.add' then 'memberId'
   when 'manager.remove' then 'memberId' when 'firstDay.set' then 'day' when 'oldLastDay.set' then 'day' end;
  if field is null or not p_command ? field or exists(select 1 from jsonb_object_keys(p_command) k where k not in ('action',field))
   or (jsonb_typeof(p_command->field)<>(case field when 'on' then 'boolean' else 'string' end)
    and not (field='day' and jsonb_typeof(p_command->field)='null'))
  then raise exception 'Invalid settings' using errcode='22023';end if;
  at_time:=clock_timestamp();
  if field='on' then
   flag:=(p_command->>'on')::boolean;
   select * into gate from app_private.study_booking_activation where id for update;
   if act='booking.set' and gate.bookings_open<>flag then
    update app_private.study_booking_activation set bookings_open=flag,updated_at=at_time,
     opened_at=case when flag then at_time else opened_at end,opened_by=case when flag then actor else opened_by end where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.booking.set',case when flag then 'Study Rooms booking opened by the owner' else 'Study Rooms booking paused by the owner' end,
      jsonb_build_object('bookingsOpen',gate.bookings_open),jsonb_build_object('bookingsOpen',flag));
   elsif act='grace.set' and (gate.start_grace_minutes>0)<>flag then
    update app_private.study_booking_activation set start_grace_minutes=case when flag then 20 else 0 end,updated_at=at_time where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.grace.set','Study Rooms start grace changed by the owner',
      jsonb_build_object('startGrace',gate.start_grace_minutes),jsonb_build_object('startGrace',case when flag then 20 else 0 end));
   elsif act='takeover.set' and gate.takeover_on<>flag then
    update app_private.study_booking_activation set takeover_on=flag,updated_at=at_time where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.takeover.set',case when flag then 'Study Rooms priority booking turned on by the owner' else 'Study Rooms priority booking turned off by the owner' end,
      jsonb_build_object('takeover',gate.takeover_on),jsonb_build_object('takeover',flag));
   end if;
  elsif field='day' then
   today:=(app_private.study_clock() at time zone 'America/Los_Angeles')::date;
   if p_command->>'day' is not null then
    if p_command->>'day'!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid day' using errcode='22023';end if;
    begin first_day:=(p_command->>'day')::date;exception when others then raise exception 'Invalid day' using errcode='22023';end;
    if act='firstDay.set' and (first_day<=today or first_day>today+365) then raise exception 'Invalid first day' using errcode='22023';end if;
    if act='oldLastDay.set' and (first_day<today-1 or first_day>today+365) then raise exception 'Invalid last day' using errcode='22023';end if;
   end if;
   select * into gate from app_private.study_booking_activation where id for update;
   if act='firstDay.set' then
    -- Compare with the limit in force, so clearing a day that has already arrived writes nothing.
    if app_private.study_first_day() is distinct from first_day then
     update app_private.study_booking_activation set first_book_day=first_day,updated_at=at_time where id;
     insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
      values(actor,'study_rooms.first_day.set',case when first_day is null then 'Study Rooms first bookable day cleared by the owner' else 'Study Rooms first bookable day set by the owner' end,
       jsonb_build_object('firstDay',gate.first_book_day),jsonb_build_object('firstDay',first_day));
    end if;
   elsif gate.old_last_day is distinct from first_day then
    update app_private.study_booking_activation set old_last_day=first_day,updated_at=at_time where id;
    insert into app_private.audit_events(actor_member_id,operation,reason,before_state,after_state)
     values(actor,'study_rooms.old_last_day.set',case when first_day is null then 'Old booking page last day cleared by the owner' else 'Old booking page last day confirmed by the owner' end,
      jsonb_build_object('oldLastDay',gate.old_last_day),jsonb_build_object('oldLastDay',first_day));
   end if;
  else
   begin target:=(p_command->>'memberId')::uuid;exception when others then raise exception 'Invalid member' using errcode='22023';end;
   if app_private.is_owner(target) then raise exception 'The owner always manages' using errcode='22023';end if;
   select * into held from app_private.module_access_grants where member_id=target and module_id=study and ended_at is null for update;
   if act='manager.add' and held.permission is distinct from 'manager' then
    if not app_private.has_member_account(target) or not exists(select 1 from public.members m where m.id=target and m.status='active')
    then raise exception 'Invalid member' using errcode='22023';end if;
    if held.id is not null then update app_private.module_access_grants set ended_at=at_time,ended_by=actor where id=held.id;end if;
    insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at)
     values(target,study,'manager','Study Rooms manager named by the owner',actor,now());
    insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,before_state,after_state)
     values(actor,'study_rooms.manager.add',target,'Study Rooms manager named by the owner',
      jsonb_build_object('permission',held.permission),jsonb_build_object('permission','manager'));
   elsif act='manager.remove' and held.permission='manager' then
    update app_private.module_access_grants set ended_at=at_time,ended_by=actor where id=held.id;
    insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason,before_state,after_state)
     values(actor,'study_rooms.manager.remove',target,'Study Rooms manager removed by the owner',
      jsonb_build_object('permission','manager'),jsonb_build_object('permission',null));
   end if;
  end if;
 end if;
 select * into gate from app_private.study_booking_activation where id;
 return jsonb_build_object(
  'bookingsOpen',coalesce(gate.bookings_open,false),
  'startGrace',app_private.study_start_grace(),
  'firstDay',app_private.study_first_day(),
  'firstDaySet',gate.first_book_day,
  'oldLastDay',gate.old_last_day,
  'ready',app_private.study_switch_ready(),
  'takeover',coalesce(gate.takeover_on,false),
  'earlyBookings',(select count(*) from app_private.study_bookings b where b.state='confirmed' and b.book_day<app_private.study_first_day()
   and b.book_day+make_interval(mins=>b.end_min)>app_private.study_clock() at time zone 'America/Los_Angeles'),
  'managers',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from app_private.module_access_grants g join public.members m on m.id=g.member_id
   where g.module_id=study and g.permission='manager' and g.ended_at is null and not app_private.is_owner(m.id)),'[]'::jsonb),
  'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.display_name) order by m.display_name,m.id)
   from public.members m where m.status='active' and app_private.has_member_account(m.id) and not app_private.is_owner(m.id)
    and not exists(select 1 from app_private.module_access_grants g where g.member_id=m.id and g.module_id=study and g.permission='manager' and g.ended_at is null)),'[]'::jsonb));
end $$;

-- Closed room times for a day: weekly or special-date service restrictions (room null means every room)
-- and closures of one room or of everything. The lobby screen and the rooms feed never call a closed room free.
create function app_private.study_rooms_closed(p_day date) returns table(room text,start_min integer,end_min integer)
 language sql stable set search_path='' as $$
 select null::text,x.start_min,x.end_min from app_private.study_effective_service_blocks(p_day) x
 union all
 select case when c.resource_id is null then null else left(btrim(r.name),40) end,c.start_min,c.end_min
 from app_private.study_closures c left join app_private.study_resources r on r.id=c.resource_id
 where c.active and c.book_day=p_day and (c.resource_id is null or (r.kind='room' and r.active))
$$;
revoke all on function app_private.study_rooms_closed(date) from public,anon,authenticated;

-- The lobby screen reads room names and closed times too, so free rooms show as cards. Room and time only, never who booked.
create or replace function public.study_rooms_tv_today() returns jsonb
 language sql stable security definer set search_path='' as $$
 with today as (select (app_private.study_clock() at time zone 'America/Los_Angeles')::date d),
 booked as (
  select left(btrim(r.name),40) room,r.sort_order,b.start_min,coalesce(b.released_from,b.end_min) end_min
  from today join app_private.study_bookings b on b.book_day=today.d and b.state in ('confirmed','ended')
  join app_private.study_booking_resources br on br.booking_id=b.id
  join app_private.study_resources r on r.id=br.resource_id and r.kind='room'
  order by b.start_min,r.sort_order,r.id limit 60
 )
 select jsonb_build_object('date',(select d::text from today),'bookings',coalesce((select jsonb_agg(jsonb_build_object(
  'room',room,
  'start',to_char(make_interval(mins=>start_min),'HH24:MI'),
  'end',to_char(make_interval(mins=>end_min),'HH24:MI')
 ) order by start_min,sort_order,room) from booked),'[]'::jsonb),
 'closed',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('room',c.room,
   'start',to_char(make_interval(mins=>c.start_min),'HH24:MI'),'end',to_char(make_interval(mins=>c.end_min),'HH24:MI'))) order by c.start_min,c.room)
  from app_private.study_rooms_closed((select d from today)) c),'[]'::jsonb),
 'rooms',coalesce((select jsonb_agg(left(btrim(r.name),40) order by r.sort_order,r.id) from (select * from app_private.study_resources
  where kind='room' and active order by sort_order,id limit 12) r),'[]'::jsonb))
$$;

-- The public rooms feed for the iPhone widget: today and the next three days, rooms only, room and time only.
-- Called by the server with the service key; never by a browser.
create function public.study_rooms_feed() returns jsonb
 language sql stable security definer set search_path='' as $$
 with days as (select ((app_private.study_clock() at time zone 'America/Los_Angeles')::date+n) d from generate_series(0,3) n)
 select jsonb_build_object('version',1,'timeZone','America/Los_Angeles',
  'today',(select min(d)::text from days),
  'rooms',coalesce((select jsonb_agg(left(btrim(r.name),40) order by r.sort_order,r.id) from (select * from app_private.study_resources
   where kind='room' and active order by sort_order,id limit 12) r),'[]'::jsonb),
  'days',(select jsonb_agg(jsonb_build_object('date',days.d::text,
   'bookings',coalesce((select jsonb_agg(jsonb_build_object('room',left(btrim(r.name),40),
     'start',to_char(make_interval(mins=>b.start_min),'HH24:MI'),'end',to_char(make_interval(mins=>coalesce(b.released_from,b.end_min)),'HH24:MI'))
     order by b.start_min,r.sort_order,r.id)
    from app_private.study_bookings b join app_private.study_booking_resources br on br.booking_id=b.id
    join app_private.study_resources r on r.id=br.resource_id and r.kind='room'
    where b.book_day=days.d and b.state in ('confirmed','ended')),'[]'::jsonb),
   'closed',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('room',x.room,'start',to_char(make_interval(mins=>x.start_min),'HH24:MI'),'end',to_char(make_interval(mins=>x.end_min),'HH24:MI'))) order by x.start_min,x.room)
    from app_private.study_rooms_closed(days.d) x),'[]'::jsonb)) order by days.d) from days))
$$;
revoke all on function public.study_rooms_feed() from public,anon,authenticated;
grant execute on function public.study_rooms_feed() to service_role;

commit;
