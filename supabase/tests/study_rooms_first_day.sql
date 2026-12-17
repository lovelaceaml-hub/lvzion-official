-- Study Rooms first bookable day: off by default, then refused before the day. Fictional people; all writes roll back.
-- 101 is named manager, 102 and 107 are members, 104 is the fictional owner.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'first-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[101,102,104,107])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,102,104,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'first_'||n from unnest(array[101,102,104,107])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'FIRST DAY PASS: %',label;end $$;
create function pg_temp.denied(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then get stacked diagnostics actual=returned_sqlstate;end;if actual is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,actual;end if;raise notice 'FIRST DAY PASS: %',label;end $$;
-- The first-day refusal by its own message: 22023 alone would also match an invalid time.
create function pg_temp.early(stmt text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then actual:=sqlstate||' '||sqlerrm;end;if actual is distinct from '22023 Booking here starts later' then raise exception 'FAIL: % got %',label,actual;end if;raise notice 'FIRST DAY PASS: %',label;end $$;
-- Every rule reads app_private.study_clock(). Day 0 is a fixed base day; the test clock moves over it.
create function pg_temp.day(n integer default 0) returns date language sql stable as $$select (now() at time zone 'America/Los_Angeles')::date+1+n$$;
create function app_private.test_set_clock(n integer,t time) returns void language plpgsql as $$begin
 execute format('create or replace function app_private.study_clock() returns timestamptz language sql volatile set search_path='''' as $f$select %L::timestamptz$f$',(((now() at time zone 'America/Los_Angeles')::date+1+n)+t) at time zone 'America/Los_Angeles');
end $$;
create function pg_temp.send(body jsonb) returns jsonb language sql volatile as $$select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid())||body)$$;
create function pg_temp.room(n integer) returns text language sql immutable as $$select '92000000-0000-4000-8000-'||lpad(n::text,12,'0')$$;
create function pg_temp.book(r integer,n integer,s integer,e integer) returns jsonb language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','reserve','resourceId',pg_temp.room(r),'day',pg_temp.day(n)::text,'start',s,'end',e,'purpose','contact','detail','Private Example Contact'))$$;
create function pg_temp.hold(r integer,n integer,s integer,e integer) returns jsonb language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(r),'day',pg_temp.day(n)::text,'start',s,'end',e,'reason','Private hold reason'))$$;
create function pg_temp.move(id text,v integer,r integer,n integer,s integer,e integer) returns jsonb language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','reschedule','bookingId',id,'expectedVersion',v,'resourceId',pg_temp.room(r),'day',pg_temp.day(n)::text,'start',s,'end',e,'purpose','contact','detail','Private Example Contact','reason','Fictional change of plans'))$$;
create function pg_temp.first(n integer) returns jsonb language sql volatile as $$
 select public.study_room_settings(jsonb_build_object('action','firstDay.set','day',pg_temp.day(n)::text))$$;
delete from app_private.study_service_blocks;
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at) values('44444444-4444-4444-8444-000000000101','91000000-0000-4000-8000-000000000001','manager','Fictional manager','44444444-4444-4444-8444-000000000104',now());
select app_private.test_set_clock(0,'10:40');

-- 1. Off by default.
select pg_temp.pass((select first_book_day is null from app_private.study_booking_activation where id),'no first day is set by the migration');
select pg_temp.pass((select strpos(d,'pg_advisory_xact_lock(741085)') between 1 and strpos(d,'app_private.study_first_day()') from (select pg_get_functiondef('app_private.study_room_command_open_impl(jsonb)'::regprocedure) d) x),'a booking waits for the shared lock before it reads the first day');
select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->'firstDay'='null'::jsonb,'the schedule says there is no first day');
select set_config('first.running',pg_temp.book(1,0,630,720)->>'bookingId',true);
select set_config('first.today',pg_temp.book(2,0,900,960)->>'bookingId',true);
select set_config('first.move',pg_temp.book(3,1,600,660)->>'bookingId',true);
select set_config('first.replay',jsonb_build_object('requestId',gen_random_uuid(),'action','reserve','resourceId',pg_temp.room(4),'day',pg_temp.day()::text,'start',1200,'end',1230,'purpose','contact','detail','Private Example Contact')::text,true);
select set_config('first.replayed',public.study_room_command(current_setting('first.replay')::jsonb)->>'bookingId',true);
select pg_temp.pass(true,'with no first day, today and tomorrow can be booked');
select pg_temp.denied($q$select pg_temp.first(2)$q$,'42501','a member cannot set the first day');
select pg_temp.denied('select app_private.study_first_day()','42501','the first-day helper is private');
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.denied($q$select pg_temp.first(2)$q$,'42501','a manager cannot set the first day');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set","day":null}')$q$,'42501','a manager cannot clear it');
reset role;set local role anon;
select pg_temp.denied($q$select pg_temp.first(2)$q$,'42501','a visitor cannot set the first day');
reset role;set local role service_role;
select pg_temp.denied('select app_private.study_first_day()','42501','the helper is closed to the server role too');

-- 2. The owner sets the day.
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.pass(public.study_room_settings(null)->'firstDay'='null'::jsonb and public.study_room_settings(null)->>'earlyBookings'='0','the owner sees no first day and nothing to check');
select public.study_room_settings('{"action":"firstDay.set","day":null}');
select pg_temp.denied($q$select pg_temp.first(0)$q$,'22023','today is refused as a first day');
select pg_temp.denied($q$select pg_temp.first(-1)$q$,'22023','a past day is refused');
select pg_temp.denied($q$select pg_temp.first(366)$q$,'22023','a day more than a year away is refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set","day":"2027-02-30"}')$q$,'22023','a date that does not exist is refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set","day":"tomorrow"}')$q$,'22023','words are refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set","day":5}')$q$,'22023','a number is refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set"}')$q$,'22023','a missing day is refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"firstDay.set","day":null,"on":true}')$q$,'22023','extra fields are refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"booking.set","on":null}')$q$,'22023','only the day may be empty');
select pg_temp.pass(pg_temp.first(365)->>'firstDay'=pg_temp.day(365)::text,'a day exactly a year away is accepted');
select pg_temp.pass(pg_temp.first(2) @> jsonb_build_object('firstDay',pg_temp.day(2)::text,'earlyBookings',4,'bookingsOpen',true,'startGrace',20),'the owner sets the day and sees four earlier bookings to check');
select pg_temp.first(2);
reset role;
select pg_temp.pass((select count(*)=2 from app_private.audit_events where operation='study_rooms.first_day.set' and actor_member_id='44444444-4444-4444-8444-000000000104'),'each change is audited once; a repeat and an empty clear write nothing');
select pg_temp.pass(exists(select 1 from app_private.audit_events where operation='study_rooms.first_day.set' and before_state=jsonb_build_object('firstDay',pg_temp.day(365)) and after_state=jsonb_build_object('firstDay',pg_temp.day(2))),'the audit keeps the day before and after');

-- 3. Earlier days are refused, for everyone.
select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'firstDay'=pg_temp.day(2)::text,'the schedule tells the page the first day');
select pg_temp.early($q$select pg_temp.book(4,0,900,960)$q$,'today cannot be reserved');
select pg_temp.early($q$select pg_temp.book(4,1,900,960)$q$,'nor the day before the first day');
select pg_temp.early($q$select pg_temp.send(jsonb_build_object('action','reserve','resourceIds',jsonb_build_array(pg_temp.room(4),pg_temp.room(11)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','contact','detail','Private Example Contact'))$q$,'nor a room with a whiteboard');
select pg_temp.early($q$select pg_temp.move(current_setting('first.move'),1,3,1,660,720)$q$,'an early booking cannot move to another early time');
select pg_temp.pass(public.study_room_command(current_setting('first.replay')::jsonb)->>'bookingId'=current_setting('first.replayed'),'repeating a save made before the limit returns the same booking');
select set_config('first.allowed',pg_temp.book(4,2,600,660)->>'bookingId',true);
select pg_temp.pass(true,'the first day itself can be reserved');
select pg_temp.book(4,3,600,660);
select pg_temp.pass(true,'and the day after');
select pg_temp.early($q$select pg_temp.move(current_setting('first.allowed'),1,4,1,600,660)$q$,'an allowed booking cannot move to an early day');
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.early($q$select pg_temp.hold(4,1,900,960)$q$,'a manager cannot hold an early day');
select pg_temp.early($q$select pg_temp.book(4,1,900,960)$q$,'nor reserve one');
select pg_temp.early($q$select pg_temp.move(current_setting('first.move'),1,3,1,660,720)$q$,'nor move a member to one');
select pg_temp.hold(1,2,900,960);
select pg_temp.pass(true,'a manager can hold the first day');
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.early($q$select pg_temp.book(4,1,900,960)$q$,'the owner is refused too');
select pg_temp.early($q$select pg_temp.hold(4,1,900,960)$q$,'for holds as well');

-- 4. Early bookings can still be ended, cancelled and moved to an allowed day.
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(pg_temp.move(current_setting('first.move'),1,3,2,600,660)->>'version'='2','an early booking moves to the first day');
select pg_temp.pass(pg_temp.send(jsonb_build_object('action','end_early','bookingId',current_setting('first.running'),'expectedVersion',1,'reason','Finished early today'))->>'releasedFrom'='660','End early works on an early day');
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.pass(pg_temp.send(jsonb_build_object('action','cancel','bookingId',current_setting('first.today'),'expectedVersion',1,'reason','Moved to the old address'))->>'bookingId'=current_setting('first.today'),'a manager cancels an early booking');
reset role;select app_private.test_set_clock(0,'20:29');select pg_temp.login(104);set local role authenticated;
select pg_temp.pass(public.study_room_settings(null)->>'earlyBookings'='1','the owner sees one early booking left');
reset role;select app_private.test_set_clock(0,'20:30');set local role authenticated;
select pg_temp.pass(public.study_room_settings(null)->>'earlyBookings'='0','a finished booking is no longer counted');

-- 5. The limit ends by itself when the day arrives.
reset role;select app_private.test_set_clock(1,'23:59:59');select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day(1))->>'firstDay'=pg_temp.day(2)::text,'the limit holds to the last second of the day before');
reset role;select app_private.test_set_clock(2,'00:00');set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day(2))->'firstDay'='null'::jsonb,'at midnight in Las Vegas the limit is over');
select pg_temp.book(2,2,600,660);
select pg_temp.pass(true,'and the first day is booked as usual');
reset role;select pg_temp.login(104);set local role authenticated;
select public.study_room_settings('{"action":"firstDay.set","day":null}');
reset role;
select pg_temp.pass((select count(*)=2 from app_private.audit_events where operation='study_rooms.first_day.set'),'clearing a day that has arrived writes nothing');

-- 6. The owner clears it.
select app_private.test_set_clock(0,'10:40');select pg_temp.login(104);set local role authenticated;
select pg_temp.pass(public.study_room_settings('{"action":"firstDay.set","day":null}') @> '{"firstDay":null,"earlyBookings":0}','the owner clears the day');
reset role;
select pg_temp.pass((select first_book_day is null from app_private.study_booking_activation where id) and (select count(*)=3 from app_private.audit_events where operation='study_rooms.first_day.set'),'clearing is saved and audited');
select pg_temp.login(107);set local role authenticated;
select pg_temp.book(4,1,900,960);
select pg_temp.pass(true,'earlier days can be booked again');
reset role;
rollback;
