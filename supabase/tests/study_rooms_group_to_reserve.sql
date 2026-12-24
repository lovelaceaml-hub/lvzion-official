-- Study Rooms: a new time needs a group (20261226020000). Fictional people only; every write rolls back.
-- 102 is placed, 104 is the owner. With no group: 110 is a new sign-up, 111 leads a group, 112 is a named room manager, 113 is active.
begin;
insert into public.members(id,display_name,status) values('44444444-4444-4444-8444-000000000110','Jo Example','intake'),
 ('44444444-4444-4444-8444-000000000111','Lee Example','active'),('44444444-4444-4444-8444-000000000112','Sam Example','active'),('44444444-4444-4444-8444-000000000113','Kit Example','active');
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'group-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[101,102,104,107,110,111,112,113])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,102,104,107,110,111,112,113])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'group_'||n from unnest(array[101,102,104,107,110,111,112,113])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'GROUP PASS: %',label;end $$;
create function pg_temp.refused(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then actual:=sqlstate||' '||sqlerrm;end;
 if actual is null or actual not like expected||'%' then raise exception 'FAIL: % expected % got %',label,expected,actual;end if;raise notice 'GROUP PASS: %',label;end $$;
create function pg_temp.day(n integer default 0) returns date language sql stable as $$select (now() at time zone 'America/Los_Angeles')::date+1+n$$;
create function app_private.test_set_clock(n integer,t time) returns void language plpgsql as $$begin
 execute format('create or replace function app_private.study_clock() returns timestamptz language sql volatile set search_path='''' as $f$select %L::timestamptz$f$',(((now() at time zone 'America/Los_Angeles')::date+1+n)+t) at time zone 'America/Los_Angeles');
end $$;
create function pg_temp.room(n integer) returns text language sql immutable as $$select '92000000-0000-4000-8000-'||lpad(n::text,12,'0')$$;
create function pg_temp.send(body jsonb) returns jsonb language sql volatile as $$select public.study_room_command(jsonb_build_object('requestId',gen_random_uuid())||body)$$;
create function pg_temp.book(r integer,n integer,s integer,e integer,p text default 'contact',d text default 'Private Example Contact') returns text language sql volatile as $$
 select pg_temp.send(jsonb_build_object('action','reserve','resourceId',pg_temp.room(r),'day',pg_temp.day(n)::text,'start',s,'end',e,'purpose',p,'detail',d))->>'bookingId'$$;
create function pg_temp.settings(body text) returns jsonb language sql volatile as $$select public.study_room_settings(body::jsonb)$$;
create function pg_temp.notices(n integer) returns bigint language sql stable as $$
 select count(*) from app_private.study_notices where member_id=('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.state(p_id text) returns text language sql stable as $$select state from app_private.study_bookings where id=p_id::uuid$$;
delete from app_private.study_service_blocks;
update app_private.study_booking_activation set bookings_open=true,first_book_day=null,old_last_day=null where id;
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at) values('44444444-4444-4444-8444-000000000101','91000000-0000-4000-8000-000000000001','manager','Fictional manager','44444444-4444-4444-8444-000000000104',now());
select app_private.test_set_clock(0,'10:40');
-- 1. Everyone who may reserve today still may.
update app_private.study_booking_activation set first_book_day=pg_temp.day(-1),old_last_day=pg_temp.day(-2),takeover_on=true where id;
insert into app_private.role_assignments(member_id,role_key,group_id,appointed_by,appointed_at)
 select '44444444-4444-4444-8444-000000000111','group_leader',g.id,'44444444-4444-4444-8444-000000000104',now()-interval '1 day' from public.church_groups g where g.is_active order by g.id limit 1;
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at)
 values('44444444-4444-4444-8444-000000000112','91000000-0000-4000-8000-000000000001','manager','Fictional manager','44444444-4444-4444-8444-000000000104',now()-interval '1 day');
select pg_temp.pass(app_private.study_placed('44444444-4444-4444-8444-000000000102') and not exists(select 1 from unnest(array[110,111,112,113]) n where app_private.study_placed(('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid)),'102 has a group; 110 to 113 have none');
select pg_temp.login(102);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canReserve'='true' and pg_temp.book(1,0,900,960) is not null,'a placed member reserves');
reset role;select pg_temp.login(111);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canReserve'='true' and pg_temp.book(1,0,960,1020) is not null,'a leader with no group of their own reserves');
reset role;select pg_temp.login(112);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canReserve'='true' and pg_temp.book(1,0,1020,1080) is not null,'a room manager with no group reserves');
select pg_temp.pass(pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(2),'day',pg_temp.day(0)::text,'start',900,'end',960,'reason','Fictional hold')) is not null,'and places a hold');
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'canReserve'='true' and pg_temp.book(1,0,1080,1140) is not null,'the owner reserves');
reset role;

-- 2. A new sign-up sees the free times and nothing more.
select pg_temp.login(110);set local role authenticated;
select pg_temp.pass((select s->>'canReserve'='false' and jsonb_array_length(s->'resources')>0 and jsonb_array_length(s->'bookings')>0 from public.study_room_schedule(pg_temp.day()) s),'a new sign-up sees the rooms and which times are taken');
select pg_temp.refused($q$select pg_temp.book(3,0,900,960)$q$,'42501 A group is needed to reserve','and is refused a reservation');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(3),'day',pg_temp.day(0)::text,'start',900,'end',960,'reason','Fictional hold'))$q$,'42501','or a hold');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(0)::text,'start',900,'end',960,'purpose','contact'))$q$,'42501 A group is needed to reserve','or a look at priority booking');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(0)::text,'start',900,'end',960,'purpose','contact','detail','Fictional','planToken','x'))$q$,'42501 A group is needed to reserve','or a priority booking');
reset role;select pg_temp.login(113);set local role authenticated;
select pg_temp.refused($q$select pg_temp.book(3,0,900,960)$q$,'42501 A group is needed to reserve','an active member with no group and no role is refused too');
reset role;
select pg_temp.pass(not exists(select 1 from app_private.study_bookings where member_id in ('44444444-4444-4444-8444-000000000110','44444444-4444-4444-8444-000000000113')),'nothing was saved for either');

-- 3. A member who had a group and then lost it keeps what they booked.
insert into public.member_placements(member_id,group_id,started_at)
 select '44444444-4444-4444-8444-000000000113',g.id,now()-interval '1 day' from public.church_groups g where g.is_active order by g.id limit 1;
select set_config('gr.kept',jsonb_build_object('requestId',gen_random_uuid(),'action','reserve','resourceId',pg_temp.room(3),'day',pg_temp.day(0)::text,'start',900,'end',960,'purpose','contact','detail','Fictional contact')::text,true);
select pg_temp.login(113);set local role authenticated;
select set_config('gr.id',public.study_room_command(current_setting('gr.kept')::jsonb)->>'bookingId',true);
select set_config('gr.two',pg_temp.book(3,0,1020,1080),true);
reset role;
update public.member_placements set ended_at=now(),started_at=now()-interval '2 days' where member_id='44444444-4444-4444-8444-000000000113';
select pg_temp.pass(not app_private.study_can_reserve('44444444-4444-4444-8444-000000000113'),'the placement has ended');
select pg_temp.login(113);set local role authenticated;
select pg_temp.pass((select count(*)=2 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b where (b->>'mine')::boolean and b->>'state'='confirmed'),'both bookings stay');
select pg_temp.pass(public.study_room_command(current_setting('gr.kept')::jsonb)->>'bookingId'=current_setting('gr.id'),'repeating an accepted request returns its answer');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('requestId',current_setting('gr.kept')::jsonb->>'requestId','action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(0)::text,'start',900,'end',960,'purpose','contact'))$q$,'42501 A group is needed to reserve','an old request ID does not open a look at priority booking');
select pg_temp.refused($q$select pg_temp.book(3,0,1140,1200)$q$,'42501 A group is needed to reserve','a new one is refused');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','reschedule','bookingId',current_setting('gr.id'),'expectedVersion',1,'resourceId',pg_temp.room(3),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','contact','detail','Fictional','reason','Fictional move'))$q$,'42501 A group is needed to reserve','so is moving one to another time');
select pg_temp.pass(pg_temp.send(jsonb_build_object('action','cancel','bookingId',current_setting('gr.two'),'expectedVersion',1,'reason','Fictional cancel')) is not null,'cancelling works');
reset role;select app_private.test_set_clock(0,'15:10');select pg_temp.login(113);set local role authenticated;
select pg_temp.pass(pg_temp.send(jsonb_build_object('action','end_early','bookingId',current_setting('gr.id'),'expectedVersion',1,'reason','Fictional finish')) is not null,'so does ending one early');
reset role;

-- 4. The helper is not callable from outside.
select pg_temp.pass(not has_function_privilege('authenticated','app_private.study_can_reserve(uuid)','execute') and not has_function_privilege('anon','app_private.study_can_reserve(uuid)','execute'),'members cannot call the check directly');
rollback;
