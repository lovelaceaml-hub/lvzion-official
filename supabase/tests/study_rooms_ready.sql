-- Study Rooms ready for members: grace, privacy, lobby TV and owner settings. Fictional people; all writes roll back.
-- 109 is named manager, 102 and 107 are members (107 and 109 share a group), 104 is the fictional owner.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ready-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[109,102,104,107])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[109,102,104,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ready_'||n from unnest(array[109,102,104,107])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'READY PASS: %',label;end $$;
create function pg_temp.denied(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then get stacked diagnostics actual=returned_sqlstate;end;if actual is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,actual;end if;raise notice 'READY PASS: %',label;end $$;
-- Every rule reads app_private.study_clock(). The test clock is a chosen time tomorrow.
create function pg_temp.day() returns date language sql stable as $$select (now() at time zone 'America/Los_Angeles')::date+1$$;
create function app_private.test_set_clock(t time) returns void language plpgsql as $$begin
 execute format('create or replace function app_private.study_clock() returns timestamptz language sql volatile set search_path='''' as $f$select %L::timestamptz$f$',(((now() at time zone 'America/Los_Angeles')::date+1)+t) at time zone 'America/Los_Angeles');
end $$;
create function pg_temp.book(resource integer,s integer,e integer,extra jsonb default '{}') returns jsonb language sql volatile as $$
 select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid(),'action','reserve','resourceId','92000000-0000-4000-8000-'||lpad(resource::text,12,'0'),'day',pg_temp.day()::text,'start',s,'end',e,'purpose','contact','detail','Private Example Contact')||extra)$$;
create function pg_temp.hold(resource integer,s integer,e integer) returns jsonb language sql volatile as $$
 select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid(),'action','hold','resourceId','92000000-0000-4000-8000-'||lpad(resource::text,12,'0'),'day',pg_temp.day()::text,'start',s,'end',e,'reason','Private hold reason'))$$;
create function pg_temp.tv() returns jsonb language sql volatile as $$select public.study_rooms_tv_today()$$;

-- This fixture exercises an open service day, independent of the host weekday.
delete from app_private.study_service_blocks;

-- 1. Grace.
select app_private.test_set_clock('10:19:59');
select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'startGrace'='20','schedule tells the page about the 20-minute grace');
select set_config('ready.first',pg_temp.book(1,600,660)->>'bookingId',true);
select pg_temp.pass(true,'10:00 can still be reserved at 10:19:59');
select pg_temp.denied($q$select pg_temp.book(1,600,630)$q$,'23505','the grace never lets a second member take the same room');
select pg_temp.denied($q$select pg_temp.book(1,630,690)$q$,'23505','nor a time that overlaps it');
reset role;select app_private.test_set_clock('10:20:01');
select pg_temp.login(102);set local role authenticated;
select pg_temp.denied($q$select pg_temp.book(2,600,660)$q$,'22023','10:00 closes after 10:20');
select pg_temp.book(2,630,660);
reset role;update app_private.study_booking_activation set start_grace_minutes=0;
select app_private.test_set_clock('10:40');
set local role authenticated;
select pg_temp.denied($q$select pg_temp.book(3,630,690)$q$,'22023','with the grace off a time that began is closed');
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'startGrace'='0','page learns the grace is off');
reset role;update app_private.study_booking_activation set start_grace_minutes=20;
select pg_temp.denied('update app_private.study_booking_activation set start_grace_minutes=30','23514','a grace of a whole slot is refused');
set local role authenticated;
select pg_temp.denied('select app_private.study_start_grace()','42501','the setting helper is private');
select pg_temp.denied($q$select pg_temp.book(3,630,690,jsonb_build_object('day',(pg_temp.day()+4)::text))$q$,'22023','the booking window still ends after four days');
select pg_temp.denied($q$select pg_temp.book(3,630,690,jsonb_build_object('day',(pg_temp.day()-1)::text))$q$,'22023','yesterday stays closed');

-- 2. Privacy: 109 shares a group with 107, and is an ordinary member at this point.
reset role;select pg_temp.login(109);set local role authenticated;
select pg_temp.pass((select bool_and(b->>'label' not in ('Reserved','') and b->>'shared'='true' and b?'purpose' and (b->>'purpose'='other' or not b?'detail')) and count(*)=2 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b),'placed members see a short name and the purpose, never a contact''s name (Anthony, 2026-12-17)');
select pg_temp.denied($q$select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid(),'action','cancel','expectedVersion',1,'bookingId',current_setting('ready.first'),'reason','Not my booking'))$q$,'42501','a member cannot cancel another member''s booking');
select pg_temp.denied('select public.study_room_settings(null)','42501','an ordinary member cannot read owner settings');

-- 4. Owner settings.
reset role;
-- The contact link wraps the booking command: it takes the same lock first, then calls the part that reads the pause.
select pg_temp.pass((select strpos(d,'pg_advisory_xact_lock(741085)') between 1 and strpos(d,'study_room_command_base(cmd)') and strpos(d,'bookings_open')=0 from (select pg_get_functiondef('app_private.study_room_command(jsonb)'::regprocedure) d) x),'a booking takes the shared lock before anything else');
select pg_temp.pass((select strpos(d,'pg_advisory_xact_lock(741085)') between 1 and strpos(d,'g.bookings_open') from (select pg_get_functiondef('app_private.study_room_command_base(jsonb)'::regprocedure) d) x),'a booking waits for the shared lock before it reads the pause');
select pg_temp.login(104);set local role authenticated;
select pg_temp.pass(public.study_room_settings(null)->>'bookingsOpen'='true' and public.study_room_settings(null)->'managers'='[]'::jsonb,'owner reads the settings; no named manager grants yet');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(public.study_room_settings(null)->'candidates') c where c->>'id' in ('44444444-4444-4444-8444-000000000104','44444444-4444-4444-8444-000000000105')),'the owner and members without an account are not offered');
select pg_temp.pass(public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000109"}')->'managers'->0->>'id'='44444444-4444-4444-8444-000000000109','owner names a manager');
select public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000109"}');
select pg_temp.denied($q$select public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000106"}')$q$,'22023','an inactive member cannot manage');
select pg_temp.denied($q$select public.study_room_settings('{"action":"manager.remove","memberId":"44444444-4444-4444-8444-000000000104"}')$q$,'22023','the owner cannot be removed');
select pg_temp.denied($q$select public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000102","on":true}')$q$,'22023','extra fields are refused');
select pg_temp.denied($q$select public.study_room_settings('{"action":"booking.set","on":"no"}')$q$,'22023','a switch takes only on or off');
reset role;
select pg_temp.pass((select count(*)=1 from app_private.audit_events where operation='study_rooms.manager.add' and actor_member_id='44444444-4444-4444-8444-000000000104'),'naming a manager twice writes one audit event');
select pg_temp.login(109);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canManage'='true','the named manager manages at once');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b where b->>'detail'='Private Example Contact' and b->>'label'<>'Reserved'),'a manager sees who booked and why');
select pg_temp.denied($q$select public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000102"}')$q$,'42501','a manager cannot name managers');
select pg_temp.hold(4,660,720);
select pg_temp.hold(11,660,720);

-- 3. Lobby TV.
select pg_temp.denied('select public.study_rooms_tv_today()','42501','members cannot call the TV read, managers included');
reset role;set local role anon;
select pg_temp.denied('select public.study_rooms_tv_today()','42501','visitors cannot call the TV read');
select pg_temp.denied('select public.study_room_settings(null)','42501','visitors cannot call owner settings');
reset role;
select pg_temp.login(102);set local role authenticated;
select pg_temp.book(3,720,1380);
select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid(),'action','cancel','expectedVersion',1,'bookingId',pg_temp.book(1,780,840)->>'bookingId','reason','Fictional change of plans'));
reset role;select pg_temp.login(107);select app_private.test_set_clock('10:25');set local role authenticated;
select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid(),'action','end_early','expectedVersion',1,'bookingId',current_setting('ready.first'),'reason','Finished early today'));
reset role;set local role service_role;
select pg_temp.pass(pg_temp.tv()->'rooms'='["Room 1","Room 2","Room 3","Room 4"]'::jsonb,'the TV gets the room names for the lobby cards');
select pg_temp.pass(pg_temp.tv()->'closed'='[]'::jsonb,'no closed times today');
select pg_temp.pass(pg_temp.tv()-'rooms'-'closed'=jsonb_build_object('date',pg_temp.day()::text,'bookings',jsonb_build_array(
 jsonb_build_object('room','Room 1','start','10:00','end','10:30'),jsonb_build_object('room','Room 2','start','10:30','end','11:00'),
 jsonb_build_object('room','Room 4','start','11:00','end','12:00'),jsonb_build_object('room','Room 3','start','12:00','end','23:00'))),
 'the TV gets today''s rooms in order: room and time only, early end applied, cancelled and whiteboard bookings left out');
reset role;
-- The exact JSON the TV route will parse (tests/study-rooms-ready-database.test.ts).
do $$begin raise notice 'READY TV: %',public.study_rooms_tv_today();end $$;

-- Keep a snapshot of both holds and all their occupied slots during the pause.
create function pg_temp.hold_snapshot() returns jsonb language sql stable as $$
 select jsonb_agg(jsonb_build_object(
  'booking', to_jsonb(b),
  'slots', (select jsonb_agg(to_jsonb(s) order by s.resource_id, s.minute)
            from app_private.study_slots s where s.booking_id=b.id)
 ) order by b.id)
 from app_private.study_bookings b where b.purpose='hold'
$$;
select set_config('ready.holds',pg_temp.hold_snapshot()::text,true);
select pg_temp.pass(jsonb_array_length(current_setting('ready.holds')::jsonb)=2,'both fixture holds exist before pausing');

-- Pause and reopen; then remove the manager.
select pg_temp.login(104);set local role authenticated;
select public.study_room_settings('{"action":"booking.set","on":false}');
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.denied($q$select pg_temp.book(1,900,930)$q$,'42501','a pause stops new bookings');
reset role;select pg_temp.login(109);set local role authenticated;
select pg_temp.denied($q$select pg_temp.hold(4,900,930)$q$,'42501','a pause stops new manager holds');
reset role;
select pg_temp.pass(pg_temp.hold_snapshot()=current_setting('ready.holds')::jsonb,'both holds and their occupied slots survive the pause unchanged');
select pg_temp.login(104);set local role authenticated;
select public.study_room_settings('{"action":"booking.set","on":true}');
select pg_temp.pass(public.study_room_settings('{"action":"grace.set","on":false}')->>'startGrace'='0','owner turns the grace off');
select pg_temp.pass(public.study_room_settings('{"action":"grace.set","on":true}')->>'startGrace'='20','and on again');
select pg_temp.pass(public.study_room_settings('{"action":"manager.remove","memberId":"44444444-4444-4444-8444-000000000109"}')->'managers'='[]'::jsonb,'owner removes a manager');
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.book(1,900,930);
select pg_temp.pass(true,'reopening lets members book again');
reset role;select pg_temp.login(109);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canManage'='false','a removed manager books as an ordinary member');
reset role;
select pg_temp.pass((select count(*)=6 from app_private.audit_events where operation like 'study_rooms.%' and actor_member_id='44444444-4444-4444-8444-000000000104'),'every owner change is audited');
-- The table itself refuses a second booking in a slot, even without the booking function.
select pg_temp.denied($q$insert into app_private.study_slots(resource_id,book_day,minute,booking_id) select resource_id,book_day,minute,booking_id from app_private.study_slots limit 1$q$,'23505','one room, one day, one half-hour, one booking: enforced by the table');
rollback;
