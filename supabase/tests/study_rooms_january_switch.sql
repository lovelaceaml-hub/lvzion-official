-- The January 1, 2027 switch on its real dates: December 28 decision, December 29 opening, midnight on January 1.
-- Fictional people only; every write rolls back. 101 is a group leader, 104 the owner, 107 a member.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'january-'||n||'@example.invalid','2026-12-01T00:00:00Z' from unnest(array[101,104,107])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,104,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'january_'||n from unnest(array[101,104,107])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'JANUARY PASS: %',label;end $$;
create function pg_temp.refused(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then actual:=sqlstate||' '||sqlerrm;end;
 if actual is null or actual not like expected||'%' then raise exception 'FAIL: % expected % got %',label,expected,actual;end if;raise notice 'JANUARY PASS: %',label;end $$;
create function app_private.test_clock(t timestamp) returns void language plpgsql as $$begin
 execute format('create or replace function app_private.study_clock() returns timestamptz language sql volatile set search_path='''' as $f$select %L::timestamptz$f$',t at time zone 'America/Los_Angeles');
end $$;
create function pg_temp.room(n integer) returns text language sql immutable as $$select '92000000-0000-4000-8000-'||lpad(n::text,12,'0')$$;
create function pg_temp.send(body jsonb) returns jsonb language sql volatile as $$select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid())||body)$$;
create function pg_temp.book(r integer,d text,s integer,e integer) returns text language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','reserve','resourceId',pg_temp.room(r),'day',d,'start',s,'end',e,'purpose','other','detail','Fictional study'))->>'bookingId'$$;
create function pg_temp.hold(r integer,d text) returns jsonb language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(r),'day',d,'start',900,'end',960,'reason','Fictional hold'))$$;
create function pg_temp.settings(body text) returns jsonb language sql volatile as $$select public.study_room_settings(body::jsonb)$$;
delete from app_private.study_service_blocks;
insert into app_private.study_service_blocks(weekday,start_min,end_min,label) values(2,1170,1230,'Service'),(6,600,660,'Service'),(6,870,930,'Service'),(6,1170,1230,'Service');
update app_private.study_booking_activation set bookings_open=true,first_book_day=null,old_last_day=null where id;
insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
 select '44444444-4444-4444-8444-000000000101','group_leader',m.group_id,now()-interval '1 day'
 from (select g.id group_id from public.church_groups g join public.age_categories a on a.id=g.age_category_id and a.is_active where g.is_active order by g.id limit 1) m
 where not exists(select 1 from app_private.role_assignments r where r.member_id='44444444-4444-4444-8444-000000000101' and r.role_key='group_leader' and r.ended_at is null);

-- December 28, evening: the owner records both dates. Nothing opens early.
select app_private.test_clock('2026-12-28 20:00');
select pg_temp.login(104);set local role authenticated;
select pg_temp.settings('{"action":"firstDay.set","day":"2027-01-01"}');
select pg_temp.pass(pg_temp.settings('{"action":"oldLastDay.set","day":"2026-12-31"}') @> '{"ready":true,"firstDay":"2027-01-01","oldLastDay":"2026-12-31","earlyBookings":0}','both dates together make booking here ready');
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.book(1,'2026-12-31',900,960)$q$,'22023','on December 28 a member cannot book December 31 here');
select pg_temp.refused($q$select pg_temp.book(1,'2027-01-01',900,960)$q$,'22023','January 1 is still outside the four-day window on December 28');

-- December 29, one minute after midnight: January 1 opens here, the old calendar's days stay shut here.
reset role;select app_private.test_clock('2026-12-29 00:01');select pg_temp.login(107);set local role authenticated;
select set_config('jan.booking',pg_temp.book(1,'2027-01-01',900,960),true);
select pg_temp.pass(current_setting('jan.booking')<>'','a member books January 1 as December 29 begins');
select pg_temp.refused($q$select pg_temp.book(1,'2026-12-29',900,960)$q$,'22023','December 29 stays with the old calendar');
select pg_temp.refused($q$select pg_temp.book(1,'2026-12-31',900,960)$q$,'22023','December 31 stays with the old calendar');
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.refused($q$select pg_temp.hold(2,'2026-12-31')$q$,'22023','a group leader cannot hold December 31 here');
select pg_temp.pass(pg_temp.hold(2,'2027-01-01') is not null,'a group leader holds a room on January 1 by appointment');
select pg_temp.refused($q$select pg_temp.book(1,'2027-01-01',930,990)$q$,'23505','an overlapping January 1 booking is refused');

-- December 31: the Saturday service times of January 2 apply.
reset role;select app_private.test_clock('2026-12-31 12:00');select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.book(3,'2027-01-02',600,660)$q$,'22023','the January 2 morning service is blocked');
select pg_temp.pass(pg_temp.book(3,'2027-01-02',660,720)<>'','the time after it can be booked');
reset role;
select pg_temp.pass((public.study_rooms_tv_today()->>'date')='2026-12-31' and jsonb_array_length(public.study_rooms_tv_today()->'bookings')=0,'on December 31 the native lobby read has nothing yet');
select pg_temp.pass((select jsonb_array_length(d->'bookings')=2 from jsonb_array_elements(public.study_rooms_feed()->'days') d where d->>'date'='2027-01-01'),'the rooms feed already lists January 1');

-- January 1, midnight: the lobby reads the native bookings and the limit has ended by itself.
select app_private.test_clock('2027-01-01 00:00');
select pg_temp.pass((public.study_rooms_tv_today()->>'date')='2027-01-01' and jsonb_array_length(public.study_rooms_tv_today()->'bookings')=2,'at midnight the lobby shows the January 1 booking and hold');
select pg_temp.pass(position('Fictional' in public.study_rooms_tv_today()::text||public.study_rooms_feed()::text)=0,'neither the lobby nor the feed carries a reason or a detail');
select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(pg_temp.book(4,'2027-01-01',900,960)<>'','members keep booking after midnight');

-- Rollback rehearsal: a pause stops new bookings and leaves saved ones and cancelling alone.
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.settings('{"action":"booking.set","on":false}');
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.book(4,'2027-01-01',1020,1080)$q$,'42501 Reservations are paused','a pause stops new bookings');
reset role;
select pg_temp.pass((select state='confirmed' from app_private.study_bookings where id=current_setting('jan.booking')::uuid),'and keeps the saved January 1 booking');
rollback;
