-- Fictional accounts and appointments in a disposable database.
begin;

create function pg_temp.member(n integer) returns uuid language sql immutable as $$
 select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.auth_id(n integer) returns uuid language sql immutable as $$
 select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.session_id(n integer) returns uuid language sql immutable as $$
 select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub',pg_temp.auth_id(n)::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',pg_temp.session_id(n))::text,true);
end$$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin
 if v is distinct from true then raise exception 'FAIL: %',label;end if;
 raise notice 'ROOM ROLE PASS: %',label;
end$$;
create function pg_temp.denied(stmt text,label text) returns void language plpgsql as $$begin
 begin execute stmt;exception when insufficient_privilege then
  raise notice 'ROOM ROLE PASS: %',label;return;
 end;
 raise exception 'FAIL: %',label;
end$$;
create function pg_temp.can_manage_home(route text) returns boolean language sql as $$
 select (m->>'canManage')::boolean from jsonb_array_elements(public.member_module_home()->'modules') m
 where m->>'route'=route
$$;
create function pg_temp.today() returns date language sql stable as $$
 select (now() at time zone 'America/Los_Angeles')::date
$$;

insert into public.members(id,display_name,status)
select pg_temp.member(n),'Fictional Room Member '||n,case when n=210 then 'inactive' else 'active' end
from generate_series(201,213) n;
insert into auth.users(id,email,email_confirmed_at)
select pg_temp.auth_id(n),'room-role-'||n||'@example.invalid',case when n<>213 then now()-interval '1 day' end
from generate_series(201,213) n where n<>212;
insert into auth.sessions(id,user_id,created_at)
select pg_temp.session_id(n),pg_temp.auth_id(n),now()-interval '1 hour' from generate_series(201,213) n where n<>212;
insert into app_private.account_links(member_id,auth_user_id,username,enabled)
select pg_temp.member(n),pg_temp.auth_id(n),'room_role_'||n,n<>211 from generate_series(201,213) n where n<>212;

-- 201 group, 202 unit and 203 pastoral are current, with no placement requirement.
-- 204 is ordinary, 205 has a separate manager grant, and 206 is the bootstrap owner.
insert into app_private.role_assignments(member_id,role_key,group_id,unit_id,appointed_at,ended_at) values
 (pg_temp.member(201),'group_leader','22222222-2222-4222-8222-000000000001',null,now()-interval '1 day',null),
 (pg_temp.member(202),'unit_leader',null,'33333333-3333-4333-8333-000000000003',now()-interval '1 day',null),
 (pg_temp.member(203),'pastoral_staff',null,null,now()-interval '1 day',null),
 (pg_temp.member(206),'technical_admin',null,null,now()-interval '1 day',null),
 (pg_temp.member(207),'technical_admin',null,null,now()-interval '1 day',null),
 (pg_temp.member(208),'pastoral_staff',null,null,now()+interval '1 day',null),
 (pg_temp.member(209),'pastoral_staff',null,null,now()-interval '2 days',now()-interval '1 day'),
 (pg_temp.member(210),'pastoral_staff',null,null,now()-interval '1 day',null),
 (pg_temp.member(211),'pastoral_staff',null,null,now()-interval '1 day',null),
 (pg_temp.member(212),'pastoral_staff',null,null,now()-interval '1 day',null),
 (pg_temp.member(213),'pastoral_staff',null,null,now()-interval '1 day',null);
insert into app_private.bootstrap_receipts(auth_user_id) values(pg_temp.auth_id(206));
update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
select pg_temp.member(205),id,'manager','Fictional explicit manager',now()-interval '1 day'
from app_private.app_modules where module_key='study-rooms';

select pg_temp.pass(app_private.study_is_manager(pg_temp.member(201)),'current group leader');
select pg_temp.pass(app_private.study_is_manager(pg_temp.member(202)),'current unit leader');
select pg_temp.pass(app_private.study_is_manager(pg_temp.member(203)),'current pastoral staff');
select pg_temp.pass(app_private.study_is_manager(pg_temp.member(205)),'explicit manager retained');
select pg_temp.pass(app_private.study_is_manager(pg_temp.member(206)),'owner retained');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(204)),'ordinary member cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(207)),'technical role alone cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(208)),'future appointment cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(209)),'ended appointment cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(210)),'inactive member cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(211)),'disabled account cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(212)),'unlinked account cannot manage');
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(213)),'unconfirmed account cannot manage');
select pg_temp.pass(not exists(select 1 from app_private.module_access_grants where member_id in
 (pg_temp.member(201),pg_temp.member(202),pg_temp.member(203))),'appointment does not mint grants');
select pg_temp.pass(not exists(select 1 from app_private.app_modules where app_private.module_manager(pg_temp.member(201),id)),'generic module authority unchanged');

insert into app_private.study_bookings(id,resource_id,member_id,book_day,start_min,end_min,purpose,private_detail)
values('94000000-0000-4000-8000-000000000201','92000000-0000-4000-8000-000000000001',pg_temp.member(205),pg_temp.today(),600,660,'contact','Fictional private contact');
insert into app_private.study_booking_notes(booking_id,note,updated_by)
values('94000000-0000-4000-8000-000000000201','Fictional staff note',pg_temp.member(205));

select pg_temp.login(201);set local role authenticated;
select pg_temp.pass(pg_temp.can_manage_home('/modules/study-rooms'),'Home and Manage discover the new authority');
select pg_temp.pass(not pg_temp.can_manage_home('/modules/announcements'),'Home grants no neighboring authority');
select pg_temp.pass(public.study_room_schedule(pg_temp.today())->>'canManage'='true','the booking view sees the same manager');
select pg_temp.pass(position('Fictional staff note' in public.study_room_schedule(pg_temp.today())::text)>0,'manager can read a Rooms note');
select pg_temp.pass(public.study_room_operations() is not null,'manager can read Rooms operations');
select pg_temp.denied($q$select public.study_room_settings()$q$,'appointment cannot read owner settings');
select pg_temp.denied($q$select public.study_room_settings('{"action":"manager.add","memberId":"44444444-4444-4444-8444-000000000204"}'::jsonb)$q$,'appointment cannot change owner grants');
select pg_temp.denied($q$select * from app_private.study_bookings$q$,'manager still cannot read the private table');
select pg_temp.denied($q$select app_private.study_is_manager(pg_temp.member(201))$q$,'browser role cannot execute the internal helper');
reset role;

select pg_temp.login(204);set local role authenticated;
select pg_temp.pass(not pg_temp.can_manage_home('/modules/study-rooms'),'ordinary member only sees the reader entry');
select pg_temp.pass(public.study_room_schedule(pg_temp.today())->>'canManage'='false','ordinary booking view remains unprivileged');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(public.study_room_schedule(pg_temp.today())->'bookings') b
 where b->>'label'='Reserved' and not (b ?| array['purpose','detail','note'])),'ordinary member sees no private booking fields');
select pg_temp.denied($q$select public.study_room_operations()$q$,'ordinary member cannot open management');
reset role;

select pg_temp.login(206);set local role authenticated;
select pg_temp.pass(public.study_room_settings() ? 'bookingsOpen','owner settings remain available to owner');
reset role;

update public.church_units set is_active=false where id='33333333-3333-4333-8333-000000000003';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(202)),'inactive unit removes authority');
update public.church_units set is_active=true where id='33333333-3333-4333-8333-000000000003';
update public.church_groups set is_active=false where id='22222222-2222-4222-8222-000000000002';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(202)),'inactive parent group removes unit authority');
update public.church_groups set is_active=false where id='22222222-2222-4222-8222-000000000001';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(201)),'inactive group removes group authority');
update public.church_groups set is_active=true where id in ('22222222-2222-4222-8222-000000000001','22222222-2222-4222-8222-000000000002');
update public.age_categories set is_active=false where id='11111111-1111-4111-8111-000000000001';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(201)) and not app_private.study_is_manager(pg_temp.member(202))
 and app_private.study_is_manager(pg_temp.member(203)),'inactive age category removes scoped leadership but not pastoral authority');
update public.age_categories set is_active=true where id='11111111-1111-4111-8111-000000000001';
update app_private.role_assignments set ended_at=now() where member_id=pg_temp.member(201) and role_key='group_leader';
select pg_temp.login(201);set local role authenticated;
select pg_temp.pass(not pg_temp.can_manage_home('/modules/study-rooms'),'an ended appointment disappears from Home without signing out');
select pg_temp.denied($q$select public.study_room_operations()$q$,'existing session loses management immediately');
reset role;

update app_private.app_modules set status='paused' where module_key='study-rooms';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(203)) and not app_private.study_is_manager(pg_temp.member(205))
 and not app_private.study_is_manager(pg_temp.member(206)),'paused module stops role, grant and owner authority');
select pg_temp.login(203);set local role authenticated;
select pg_temp.pass(pg_temp.can_manage_home('/modules/study-rooms') is null,'paused module disappears from Home');
select pg_temp.denied($q$select public.study_room_operations()$q$,'paused module denies management reads');
reset role;
update app_private.app_modules set status='retired' where module_key='study-rooms';
select pg_temp.pass(not app_private.study_is_manager(pg_temp.member(203)) and not app_private.study_is_manager(pg_temp.member(206)),'retired module denies role and owner authority');

rollback;
