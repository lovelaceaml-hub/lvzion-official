-- Study Rooms switch ready (20261218120000): both guards, release, notes, notices, priority takeover, short names,
-- the rooms feed and the 56-day clean-up. Fictional people only; every write rolls back.
-- 101 is a named manager, 102 and 107 are placed members, 110 has an account but no placement, 104 is the owner.
begin;
insert into public.members(id,display_name,status) values('44444444-4444-4444-8444-000000000110','Jo Example','active');
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'switch-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[101,102,104,107,110])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,102,104,107,110])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'switch_'||n from unnest(array[101,102,104,107,110])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'SWITCH PASS: %',label;end $$;
create function pg_temp.refused(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then actual:=sqlstate||' '||sqlerrm;end;
 if actual is null or actual not like expected||'%' then raise exception 'FAIL: % expected % got %',label,expected,actual;end if;raise notice 'SWITCH PASS: %',label;end $$;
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

-- 1. Booking stays shut until both guards are set.
select pg_temp.pass((select old_last_day is null and not takeover_on from app_private.study_booking_activation where id),'the migration sets no old last day and leaves priority booking off');
select pg_temp.login(107);set local role authenticated;
select pg_temp.pass(public.study_room_schedule(pg_temp.day())->>'ready'='false','the schedule says booking here is not ready');
select pg_temp.refused($q$select pg_temp.book(1,0,900,960)$q$,'22023 Booking here has not opened yet','a member cannot book before both guards are set');
select pg_temp.refused($q$select pg_temp.settings('{"action":"oldLastDay.set","day":"2030-01-01"}')$q$,'42501','a member cannot set the old last day');
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(1),'day',pg_temp.day(0)::text,'start',900,'end',960,'reason','Fictional hold'))$q$,'22023 Booking here has not opened yet','nor can a manager hold');
select pg_temp.refused($q$select pg_temp.settings('{"action":"takeover.set","on":true}')$q$,'42501','a manager cannot turn on priority booking');
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.settings(format('{"action":"firstDay.set","day":"%s"}',pg_temp.day(1)));
select pg_temp.pass(pg_temp.settings(null)->>'ready'='false','a first day alone is not enough');
select pg_temp.settings(format('{"action":"oldLastDay.set","day":"%s"}',pg_temp.day(1)));
select pg_temp.pass(pg_temp.settings(null)->>'ready'='false','an old last day on the first day is not enough');
select pg_temp.refused($q$select pg_temp.settings('{"action":"oldLastDay.set","day":"2020-01-01"}')$q$,'22023','a long-past old last day is refused');
select pg_temp.pass(pg_temp.settings(format('{"action":"oldLastDay.set","day":"%s"}',pg_temp.day(0))) @> jsonb_build_object('ready',true,'oldLastDay',pg_temp.day(0),'firstDay',pg_temp.day(1)),'the old last day before the first day opens booking here');
reset role;
select pg_temp.pass((select count(*)=2 from app_private.audit_events where operation='study_rooms.old_last_day.set'),'each old last day change is audited');
-- Move both guards into the past for the rest of the test, so every day can be booked.
update app_private.study_booking_activation set first_book_day=pg_temp.day(-1),old_last_day=pg_temp.day(-2) where id;

-- 2. Short names and purposes reach placed members only.
select pg_temp.login(102);set local role authenticated;
select set_config('sw.contact',pg_temp.book(1,0,900,960),true);
select set_config('sw.other',pg_temp.book(2,0,900,960,'other','Fictional reading group'),true);
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.pass((select bool_and(b->>'label'='Ben' and b->>'shared'='true') from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b),'a placed member sees the short name');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b where b->>'purpose'='other' and b->>'detail'='Fictional reading group'),'and the purpose an Other booking gives');
select pg_temp.pass(position('Private Example Contact' in public.study_room_schedule(pg_temp.day())::text)=0,'but never a contact''s name');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b where b ? 'note'),'and never a manager note');
reset role;select pg_temp.login(110);set local role authenticated;
select pg_temp.pass((select bool_and(b->>'label'='Reserved' and not b ?| array['purpose','detail','shared']) from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b),'a member with no placement sees only Reserved');
reset role;
insert into app_private.study_bookings(resource_id,member_id,book_day,start_min,end_min,purpose,private_detail) values(pg_temp.room(3)::uuid,'44444444-4444-4444-8444-000000000105',pg_temp.day(5),600,630,'other','Fictional');
select pg_temp.pass(app_private.study_short_name('44444444-4444-4444-8444-000000000102',pg_temp.day())='Ben','one Ben that day keeps the first name alone');
update public.members set display_name='Ben Sample' where id='44444444-4444-4444-8444-000000000105';
update app_private.study_bookings set book_day=pg_temp.day() where member_id='44444444-4444-4444-8444-000000000105';
select pg_temp.pass(app_private.study_short_name('44444444-4444-4444-8444-000000000102',pg_temp.day())='Ben E','two Bens that day get a last initial');
delete from app_private.study_bookings where member_id='44444444-4444-4444-8444-000000000105';

-- 3. Manager notes.
select pg_temp.login(101);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','note','bookingId',current_setting('sw.contact'),'note','Fictional note for managers'));
select pg_temp.pass(exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'bookings') b where b->>'note'='Fictional note for managers'),'a manager sees the note');
reset role;select pg_temp.login(102);set local role authenticated;
select pg_temp.pass(position('Fictional note' in public.study_room_schedule(pg_temp.day())::text)=0,'the booker never sees it');
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','note','bookingId',current_setting('sw.contact'),'note','x'))$q$,'42501','a member cannot write a note');
reset role;
select pg_temp.pass((select count(*)=1 from app_private.study_change_history where action='note' and position('Fictional' in coalesce(previous::text,'')||coalesce(next::text,'')||reason)=0),'the history records that a note changed, never its text');
select pg_temp.login(101);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','note','bookingId',current_setting('sw.contact'),'note','  '));
reset role;
select pg_temp.pass(not exists(select 1 from app_private.study_booking_notes),'an empty note removes it');

-- 4. Release and notices.
select pg_temp.login(102);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','release','bookingId',current_setting('sw.other'),'expectedVersion',1,'reason','Fictional release'))$q$,'42501','a member cannot release');
reset role;select pg_temp.login(101);set local role authenticated;
select set_config('sw.release',jsonb_build_object('requestId',gen_random_uuid(),'action','release','bookingId',current_setting('sw.other'),'expectedVersion',1,'reason','Nobody came for an hour')::text,true);
select pg_temp.pass(public.study_room_command(current_setting('sw.release')::jsonb)->>'action'='release','a manager releases a booking that has not started');
select pg_temp.pass(public.study_room_command(current_setting('sw.release')::jsonb)->>'action'='release','repeating the same release returns the same answer');
reset role;
select pg_temp.pass(pg_temp.state(current_setting('sw.other'))='cancelled' and pg_temp.notices(102)=1,'it is cancelled and the member gets one notice');
select pg_temp.login(101);set local role authenticated;
select set_config('sw.mine',pg_temp.book(4,0,900,960),true);
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','release','bookingId',current_setting('sw.mine'),'expectedVersion',1,'reason','Fictional release'))$q$,'22023','a manager cannot release their own booking');
select pg_temp.send(jsonb_build_object('action','cancel','bookingId',current_setting('sw.mine'),'expectedVersion',1,'reason','Fictional change'));
-- A booking under way ends from the next half-hour.
reset role;select pg_temp.login(102);set local role authenticated;
select set_config('sw.running',pg_temp.book(3,0,630,780,'other','Fictional study'),true);
reset role;select app_private.test_set_clock(0,'11:10');select pg_temp.login(101);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','release','bookingId',current_setting('sw.running'),'expectedVersion',1,'reason','Room left empty'));
reset role;
select pg_temp.pass((select state='ended' and released_from=690 from app_private.study_bookings where id=current_setting('sw.running')::uuid),'a released booking under way ends at the next half-hour');
select pg_temp.login(101);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','cancel','bookingId',current_setting('sw.contact'),'expectedVersion',1,'reason','Room closing for cleaning'));
reset role;select pg_temp.login(102);set local role authenticated;
select pg_temp.pass(jsonb_array_length(public.study_room_schedule(pg_temp.day())->'notices')=3,'a manager''s cancel reaches the member too: three notices');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.day())->'notices') n where n->>'kind'='released' and n->>'reason'='Nobody came for an hour' and n->>'resources'='Room 2'),'a notice says which room and why');
select pg_temp.send(jsonb_build_object('action','notice_seen','noticeId',(public.study_room_schedule(pg_temp.day())->'notices'->0->>'id')));
select pg_temp.pass(jsonb_array_length(public.study_room_schedule(pg_temp.day())->'notices')=2,'a seen notice leaves the list');
reset role;select set_config('sw.notice',(select id::text from app_private.study_notices where seen_at is null limit 1),true);
select pg_temp.login(107);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','notice_seen','noticeId',current_setting('sw.notice')));
reset role;
select pg_temp.pass((select count(*)=2 from app_private.study_notices where seen_at is null),'nobody can mark another member''s notice');

-- 5. Priority takeover: off until the owner turns it on.
select app_private.test_set_clock(0,'10:40');
select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','contact'))$q$,'42501','priority booking is off by default');
reset role;select pg_temp.login(104);set local role authenticated;
select pg_temp.settings('{"action":"takeover.set","on":true}');
-- Tomorrow 3 to 4 PM: Room 1 Other, Room 2 New Member, Room 3 Contact, Room 4 a hold.
reset role;select pg_temp.login(102);set local role authenticated;
select set_config('sw.r1',pg_temp.book(1,1,900,960,'other','Fictional study'),true);
select set_config('sw.r2',pg_temp.book(2,1,900,960,'new-member','Fictional member'),true);
select set_config('sw.r3',pg_temp.book(3,1,900,960),true);
reset role;select pg_temp.login(101);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','hold','resourceId',pg_temp.room(4),'day',pg_temp.day(1)::text,'start',900,'end',960,'reason','Fictional hold'));
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','other'))$q$,'22023 Only Contact and New Member','an Other booking takes nothing');
select set_config('sw.preview',pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(3)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','new-member'))::text,true);
select pg_temp.pass(current_setting('sw.preview')::jsonb->'resourceIds'=jsonb_build_array(pg_temp.room(1)) and current_setting('sw.preview')::jsonb->'affected'->0->>'outcome'='replaced','a New Member asking for Room 3 is given the lowest booking: Room 1, replaced');
select pg_temp.pass(position('Fictional' in current_setting('sw.preview'))=0 and position('Ben' in current_setting('sw.preview'))=0,'the preview names no one and no purpose detail');
select set_config('sw.take',jsonb_build_object('requestId',gen_random_uuid(),'action','takeover','resourceIds',current_setting('sw.preview')::jsonb->'resourceIds','day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','new-member','detail','Fictional new member','planToken',current_setting('sw.preview')::jsonb->>'planToken')::text,true);
select pg_temp.pass(public.study_room_command(current_setting('sw.take')::jsonb)->>'action'='takeover','the member confirms what they saw');
select pg_temp.pass(public.study_room_command(current_setting('sw.take')::jsonb)->>'action'='takeover','repeating the confirm returns the same answer');
reset role;
select pg_temp.pass(pg_temp.state(current_setting('sw.r1'))='cancelled' and (select count(*)=1 from app_private.study_notices where booking_id=current_setting('sw.r1')::uuid and kind='replaced'),'the Other booking is replaced and its member told once');
select pg_temp.pass((select count(*)=2 from app_private.study_slots where resource_id=pg_temp.room(1)::uuid and book_day=pg_temp.day(1) and booking_id in (select id from app_private.study_bookings where member_id='44444444-4444-4444-8444-000000000107')),'Room 1 is now the New Member booking');
select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(2)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','new-member'))$q$,'23505','equal priority, a Contact booking and a hold never give way');
-- A plan that changed before the confirm is refused.
reset role;select pg_temp.login(107);set local role authenticated;
select set_config('sw.preview2',pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(2)),'day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','contact'))::text,true);
reset role;select pg_temp.login(102);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','reschedule','bookingId',current_setting('sw.r2'),'expectedVersion',1,'resourceId',pg_temp.room(2),'day',pg_temp.day(1)::text,'start',900,'end',990,'purpose','new-member','detail','Fictional member','reason','Need a little longer'));
reset role;select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover','resourceIds',current_setting('sw.preview2')::jsonb->'resourceIds','day',pg_temp.day(1)::text,'start',900,'end',960,'purpose','contact','detail','Fictional contact','planToken',current_setting('sw.preview2')::jsonb->>'planToken'))$q$,'40001','a changed schedule asks the member to review again');
-- Moved and replaced: tomorrow 5 to 7 PM every room is busy. Room 1 holds two Other bookings: 5 to 6 can move
-- to Room 2 (free until 6), 6 to 7 has nowhere to go.
reset role;select pg_temp.login(102);set local role authenticated;
select set_config('sw.m1',pg_temp.book(1,1,1020,1080,'other','Fictional study'),true);
select set_config('sw.m2',pg_temp.book(1,1,1080,1140,'other','Fictional study'),true);
select pg_temp.book(2,1,1080,1140);
select pg_temp.book(3,1,1020,1140);
select pg_temp.book(4,1,1020,1140);
reset role;
select pg_temp.login(102);set local role authenticated;
select set_config('sw.calendar',public.calendar_link_command('{"op":"create"}')->>'token',true);
select public.notification_command(jsonb_build_object('op','subscribe','endpoint','https://fcm.googleapis.com/fcm/send/fictional',
 'p256dh','B'||repeat('a',86),'auth',repeat('c',22),'label','Fictional phone'));
reset role;
create function pg_temp.activity_id(p_setting text) returns uuid language sql stable as $$
 select id from app_private.module_activities where external_reference='study:'||current_setting(p_setting)
  and module_id='91000000-0000-4000-8000-000000000001'$$;
create function pg_temp.vegas(p_day integer,p_time time) returns timestamptz language sql stable as $$
 select (pg_temp.day(p_day)+p_time) at time zone 'America/Los_Angeles'$$;
select app_private.push_queue_reminders(pg_temp.vegas(0,'18:00'));
select set_config('sw.old_reminder',(select reference from app_private.push_outbox
 where split_part(reference,':',2)=pg_temp.activity_id('sw.m1')::text),true);
select pg_temp.pass(app_private.push_reminder_current('44444444-4444-4444-8444-000000000102',
 current_setting('sw.old_reminder'),pg_temp.vegas(0,'18:00')),'an upcoming reservation has an eligible reminder');
reset role;select pg_temp.login(107);set local role authenticated;
select set_config('sw.p3',pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(3)),'day',pg_temp.day(1)::text,'start',1020,'end',1140,'purpose','contact'))::text,true);
select pg_temp.pass(current_setting('sw.p3')::jsonb->'affected'->0 @> '{"outcome":"moved","movesTo":"Room 2"}' and current_setting('sw.p3')::jsonb->'affected'->1 @> '{"outcome":"replaced"}','the first booking moves to a free room; the second has nowhere to go and is replaced');
select pg_temp.send(jsonb_build_object('action','takeover','resourceIds',current_setting('sw.p3')::jsonb->'resourceIds','day',pg_temp.day(1)::text,'start',1020,'end',1140,'purpose','contact','detail','Fictional contact','planToken',current_setting('sw.p3')::jsonb->>'planToken'));
reset role;
select pg_temp.pass(pg_temp.state(current_setting('sw.m2'))='cancelled','the second is replaced');
select pg_temp.pass((select state='confirmed' and resource_id=pg_temp.room(2)::uuid and version=2 from app_private.study_bookings where id=current_setting('sw.m1')::uuid)
 and (select count(*)=2 from app_private.study_slots where booking_id=current_setting('sw.m1')::uuid and resource_id=pg_temp.room(2)::uuid),'the moved booking keeps its time in Room 2');
-- Shortened: today, a booking under way is cut at the new start, never removed.
select pg_temp.login(102);set local role authenticated;
select set_config('sw.s1',pg_temp.book(1,0,630,780,'other','Fictional study'),true);
select pg_temp.book(2,0,720,780);select pg_temp.book(3,0,720,780);select pg_temp.book(4,0,720,780);
reset role;select app_private.test_set_clock(0,'10:50');select pg_temp.login(107);set local role authenticated;
select pg_temp.refused($q$select pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(0)::text,'start',630,'end',720,'purpose','contact'))$q$,'22023 Invalid interval','no grace period: a time that has started cannot be taken');
select set_config('sw.p4',pg_temp.send(jsonb_build_object('action','takeover_preview','resourceIds',jsonb_build_array(pg_temp.room(1)),'day',pg_temp.day(0)::text,'start',720,'end',780,'purpose','contact'))::text,true);
select pg_temp.pass(current_setting('sw.p4')::jsonb->'affected'->0 @> '{"outcome":"shortened","newEnd":720}','a booking under way would be shortened');
select pg_temp.send(jsonb_build_object('action','takeover','resourceIds',current_setting('sw.p4')::jsonb->'resourceIds','day',pg_temp.day(0)::text,'start',720,'end',780,'purpose','contact','detail','Fictional contact','planToken',current_setting('sw.p4')::jsonb->>'planToken'));
reset role;
select pg_temp.pass((select state='ended' and released_from=720 from app_private.study_bookings where id=current_setting('sw.s1')::uuid)
 and exists(select 1 from app_private.study_notices where booking_id=current_setting('sw.s1')::uuid and kind='shortened' and detail->>'newEnd'='720'),'it ends at noon and its member is told');

-- 6. The rooms feed: server only, room and time only.
set local role anon;
select pg_temp.refused('select public.study_rooms_feed()','42501','a visitor cannot call the feed function directly');
reset role;set local role authenticated;
select pg_temp.refused('select public.study_rooms_feed()','42501','nor a signed-in browser');
reset role;
insert into app_private.study_closures(resource_id,book_day,start_min,end_min,reason,created_by)
 values(pg_temp.room(4)::uuid,pg_temp.day(),600,660,'Fictional carpet cleaning','44444444-4444-4444-8444-000000000101');
set local role service_role;
select set_config('sw.feed',public.study_rooms_feed()::text,true);
reset role;
select pg_temp.pass(jsonb_array_length(current_setting('sw.feed')::jsonb->'days')=4 and current_setting('sw.feed')::jsonb->'rooms'='["Room 1","Room 2","Room 3","Room 4"]'::jsonb,'the feed has four days and the rooms');
select pg_temp.pass(position('Example' in current_setting('sw.feed'))=0 and position('Fictional' in current_setting('sw.feed'))=0 and position('Ben' in current_setting('sw.feed'))=0,'the feed never carries a name or a purpose');
select pg_temp.pass(jsonb_array_length(current_setting('sw.feed')::jsonb->'days'->1->'bookings')>=5,'tomorrow''s room bookings are in it');
select pg_temp.pass(current_setting('sw.feed')::jsonb->'days'->0->'closed' @> '[{"room":"Room 4","start":"10:00","end":"11:00"}]'::jsonb
 and position('carpet' in current_setting('sw.feed'))=0,'a room closure is in the feed as closed time, without its reason');

-- Personal projections follow the same booking through moves and release.
set local role service_role;
select set_config('sw.personal',public.calendar_feed(current_setting('sw.calendar'))::text,true);
reset role;
create function pg_temp.calendar_item(p_setting text) returns setof jsonb language sql stable as $$
 select item from jsonb_array_elements(current_setting('sw.personal')::jsonb) item
 where item->>'uid'='a-'||pg_temp.activity_id(p_setting)$$;
select pg_temp.pass((select count(*)=1 and bool_and(item->>'location'='Room 2' and item->>'uid'='a-'||split_part(current_setting('sw.old_reminder'),':',2))
 from pg_temp.calendar_item('sw.m1') item),
 'the moved booking has one event with its original UID and current room');
select pg_temp.pass((select (item->>'endsAt')::timestamptz=pg_temp.vegas(1,'16:30') from pg_temp.calendar_item('sw.r2') item),
 'extending a booking updates its existing event');
select pg_temp.pass((select (item->>'endsAt')::timestamptz=pg_temp.vegas(0,'11:30') from pg_temp.calendar_item('sw.running') item),
 'early release keeps the occupied time under the original UID');
select pg_temp.pass((select (item->>'endsAt')::timestamptz=pg_temp.vegas(0,'12:00') from pg_temp.calendar_item('sw.s1') item),
 'priority shortening also keeps only the occupied time');
select pg_temp.pass(not exists(select 1 from pg_temp.calendar_item('sw.contact'))
 and not exists(select 1 from pg_temp.calendar_item('sw.other'))
 and not exists(select 1 from pg_temp.calendar_item('sw.m2')),'cancelled, released before start and replaced bookings disappear');
select pg_temp.pass(position('Fictional' in current_setting('sw.personal'))=0
 and not exists(select 1 from jsonb_array_elements(current_setting('sw.personal')::jsonb) item
  join app_private.module_activities a on item->>'uid'='a-'||a.id
  where a.recipient_member_id<>'44444444-4444-4444-8444-000000000102'),'the feed shows only the booker''s events and omits private details');
select pg_temp.pass(not app_private.push_reminder_current('44444444-4444-4444-8444-000000000102',
 current_setting('sw.old_reminder'),pg_temp.vegas(0,'18:15')),'the old room reminder expires on a move');
select app_private.push_queue_reminders(pg_temp.vegas(0,'18:15'));
select app_private.push_queue_reminders(pg_temp.vegas(0,'18:30'));
select pg_temp.pass((select count(*)=1 and bool_and(detail like '%Room 2') from app_private.push_outbox
 where split_part(reference,':',2)=pg_temp.activity_id('sw.m1')::text and reference<>current_setting('sw.old_reminder')),
 'the new room reminder is queued once');
select pg_temp.pass(not exists(select 1 from app_private.push_outbox
 where split_part(reference,':',2)=pg_temp.activity_id('sw.m1')::text
  and app_private.push_reminder_current(member_id,reference,pg_temp.vegas(1,'00:01'))),
 'even the updated reminder expires at Las Vegas midnight');
select pg_temp.pass(not exists(select 1 from app_private.push_outbox
 where split_part(reference,':',2)=pg_temp.activity_id('sw.s1')::text),'a same-day grace booking never queues an evening-before reminder');

-- 7. Details are cleared after 56 days by the first change of the day.
select app_private.test_set_clock(60,'09:00');select pg_temp.login(102);set local role authenticated;
select pg_temp.send(jsonb_build_object('action','notice_seen','noticeId',gen_random_uuid()::text));
reset role;
select pg_temp.pass(not exists(select 1 from app_private.study_bookings where private_detail<>'Removed after 56 days' or cancel_reason is not null),'typed details and cancel reasons are gone');
select pg_temp.pass(not exists(select 1 from app_private.study_notices) and not exists(select 1 from app_private.study_request_receipts),'old notices and repeat guards are gone');
select pg_temp.pass((select count(*)>0 from app_private.study_bookings) and (select count(*)>0 from app_private.study_audit),'the bookings and their audit stay');
rollback;
