-- Disposable Preaching module regressions. Fictional members only. All writes ROLLBACK.
-- Seed: group A units A1/A2, group B unit B1. 101 Ava unit leader A1; 102 Ben A2; 103 Cara group leader B;
-- 104 Devin technical admin (B); 105 Eira pastoral staff (A1); 106 inactive; 107 Gina A1; 108 Hugo B1; 109 Isla A2.
begin;
insert into auth.users(id,email,email_confirmed_at)
 select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
insert into auth.sessions(id,user_id,created_at)
 select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
insert into app_private.account_links(member_id,auth_user_id,username)
 select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach_'||n from generate_series(101,109)n;
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(value boolean,label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'PR PASS: %',label;end $$;
create function pg_temp.cmd(n integer,act text,payload jsonb,rid uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.preaching_command(act,payload,rid);end $$;
create function pg_temp.week() returns date language sql stable as $$
 select date_trunc('week',(now() at time zone 'America/Los_Angeles')::date+3)::date $$;
create function pg_temp.ws(n integer,week date default null) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.preaching_workspace(coalesce(week,pg_temp.week()));end $$;
create function pg_temp.fails(n integer,act text,payload jsonb,expected text,label text) returns void language plpgsql as $$
declare msg text;
begin
 begin perform pg_temp.cmd(n,act,payload);exception when others then msg:=sqlerrm;end;
 if msg is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(msg,'success');end if;
 raise notice 'PR PASS: %',label;
end $$;
create function pg_temp.day(offset_days integer) returns text language sql stable as $$
 select to_char((now() at time zone 'America/Los_Angeles')::date+offset_days,'YYYY-MM-DD') $$;
create function pg_temp.place() returns uuid language sql stable as $$ select id from app_private.preach_places where active order by label limit 1 $$;
create function pg_temp.plan(ids integer[],offset_days integer,from_time text,to_time text) returns jsonb language sql stable as $$
 select jsonb_build_object('date',pg_temp.day(offset_days),'from',from_time,'to',to_time,'placeId',pg_temp.place(),
  'participants',(select jsonb_agg(pg_temp.m(x)) from unnest(ids) x)) $$;
create function pg_temp.find(list jsonb,id text) returns jsonb language sql immutable as $$
 select e from jsonb_array_elements(coalesce(list,'[]'::jsonb)) e where e->>'id'=id $$;
create function pg_temp.notices(n integer,prefix text) returns integer language sql stable as $$
 select count(*)::integer from app_private.module_notices where module_id=app_private.preach_module_id() and recipient_member_id=pg_temp.m(n) and external_reference like prefix||'%' $$;
create function pg_temp.activity(n integer,sid text) returns text language sql volatile as $$
 select status from app_private.module_activities where module_id=app_private.preach_module_id() and external_reference='preach:'||sid||':'||pg_temp.m(n) $$;

-- 1. Registration, privacy of storage, empty start.
select pg_temp.pass((select status from app_private.app_modules where module_key='preaching')='approved'
 and (select route_path from app_private.app_modules where module_key='preaching')='/modules/preaching','module registered and open to signed-in members');
select pg_temp.pass((select count(*) from app_private.preach_places)+(select count(*) from app_private.preach_sessions)+(select count(*) from app_private.preach_availability)=0,'starts empty: no places, sessions or availability');
select pg_temp.pass(not has_function_privilege('anon','public.preaching_command(text,jsonb,uuid)','execute')
 and not has_function_privilege('anon','public.preaching_workspace(date)','execute'),'anonymous role cannot call the module');
select pg_temp.pass((select bool_and(not has_table_privilege('authenticated','app_private.'||tablename,'select') and not has_table_privilege('authenticated','app_private.'||tablename,'insert') and rowsecurity)
 from pg_tables where schemaname='app_private' and tablename like 'preach\_%'),'members cannot read or write the private tables; row security on');
select pg_temp.pass(not has_function_privilege('authenticated','app_private.preach_leads_member(uuid,uuid)','execute')
 and not has_function_privilege('authenticated','app_private.preach_act_session_create(uuid,jsonb,boolean)','execute'),'internal helpers and handlers are not callable by members');
select pg_temp.pass(not exists(select 1 from information_schema.columns where table_schema='app_private' and table_name in ('preach_audit','preach_receipts') and column_name in ('note','reason','body')),'audit and receipts keep no text');

select pg_temp.login(107);
set role authenticated;
select pg_temp.pass((public.preaching_workspace(pg_temp.week())->'me'->>'name')='Gina Example','authenticated role reads through the public wrapper');
do $$ begin perform 1 from app_private.preach_sessions;raise exception 'FAIL: private table readable';
exception when insufficient_privilege then raise notice 'PR PASS: authenticated role cannot select private tables';end $$;
reset role;

-- 2. Places: managers only.
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
 values(pg_temp.m(104),app_private.preach_module_id(),'manager','Fictional test manager',now()-interval '1 hour');
select pg_temp.fails(107,'place.add','{"label":"Fictional Park","region":"North","area":"","address":"","kind":"community","teamLimit":2}','PR_DENIED','member cannot add places');
select pg_temp.fails(101,'place.add','{"label":"Fictional Park","region":"North","area":"","address":"","kind":"community","teamLimit":2}','PR_DENIED','leader without manager grant cannot add places');
select pg_temp.pass((pg_temp.cmd(104,'place.add','{"label":"Fictional Campus Walk","region":"East","area":"Campus","address":"","kind":"campus","teamLimit":2}')->>'version')='1','manager adds a place with region, kind and team limit');
select pg_temp.cmd(104,'place.add','{"label":"Fictional Park","region":"North","area":"","address":"","kind":"community","teamLimit":null}');
select pg_temp.fails(104,'place.add','{"label":"fictional park","region":"","area":"","address":"","kind":"community","teamLimit":null}','PR_DUPLICATE','same active place name twice is refused');
select pg_temp.fails(104,'place.add','{"label":"X","region":"","area":"","address":"","kind":"casino","teamLimit":null}','PR_INVALID','unknown kind is refused');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(107)->'places')=2 and pg_temp.ws(107)->'manage'='null'::jsonb and pg_temp.ws(104)->'manage' is not null,'everyone sees places; managers get the manage list');

-- 3. Partners from any group (pr-d04 c): names only.
select pg_temp.pass(pg_temp.find(pg_temp.ws(107)->'members',pg_temp.m(108)::text) is not null
 and (select bool_and(not(e ? 'groupId') and not(e ? 'unitId')) from jsonb_array_elements(pg_temp.ws(107)->'members') e),'partner list covers every group, names only');
select pg_temp.pass(pg_temp.find(pg_temp.ws(107)->'members',pg_temp.m(106)::text) is null,'inactive members are not offered');

-- 4. Availability, own and leader-entered.
select pg_temp.pass((pg_temp.cmd(107,'availability.save',jsonb_build_object('expected',0,'ranges',jsonb_build_array(
 jsonb_build_object('kind','weekly','weekday',extract(isodow from (now() at time zone 'America/Los_Angeles')::date+3)::integer,'from','09:00','to','13:00'))))->>'version')='1','member saves weekly availability until changed');
select pg_temp.fails(107,'availability.save','{"expected":0,"ranges":[]}','PR_STALE','stale availability version is refused');
select pg_temp.fails(107,'availability.save',jsonb_build_object('expected',1,'ranges',jsonb_build_array(jsonb_build_object('kind','weekly','weekday',8,'from','09:00','to','13:00'))),'PR_INVALID','weekday must be 1 to 7');
select pg_temp.fails(107,'availability.save',jsonb_build_object('expected',1,'ranges',jsonb_build_array(jsonb_build_object('kind','date','date',pg_temp.day(2),'from','13:00','to','09:00'))),'PR_INVALID_TIME','end before start is refused');
select pg_temp.fails(101,'availability.save',jsonb_build_object('memberId',pg_temp.m(108),'expected',0,'ranges','[]'::jsonb,'method','in-person','reason','Told me after service'),'PR_DENIED','a leader cannot enter availability outside their unit');
select pg_temp.fails(101,'availability.save',jsonb_build_object('memberId',pg_temp.m(107),'expected',1,'ranges','[]'::jsonb),'PR_INVALID','leader entry needs how and why');
select pg_temp.pass((pg_temp.cmd(101,'availability.save',jsonb_build_object('memberId',pg_temp.m(107),'expected',1,'method','in-person','reason','Told me after service',
 'ranges',jsonb_build_array(jsonb_build_object('kind','date','date',pg_temp.day(3),'from','09:00','to','13:00'))))->>'version')='2','unit leader records availability for a member, with how and why');
select pg_temp.pass((select (e->'availability'->>'version')::integer from jsonb_array_elements(pg_temp.ws(101)->'led') e where e->>'id'=pg_temp.m(107)::text)=2
 and (select e->'availability' from jsonb_array_elements(pg_temp.ws(103)->'led') e where e->>'id'=pg_temp.m(107)::text) is null,'a leader reads the availability and version of members they lead, and only theirs');
select pg_temp.pass(pg_temp.ws(107)->'availability'->>'enteredBy'='Ava Example' and pg_temp.notices(107,'preach:availability:')=1,'member sees who entered it and gets a notice');
select pg_temp.fails(102,'availability.save',jsonb_build_object('expected',0,'ranges','[]'::jsonb,'method','in-person','reason','x'),'PR_INVALID','members cannot add how and why to their own entry');
select pg_temp.cmd(109,'availability.save',jsonb_build_object('expected',0,'ranges',jsonb_build_array(jsonb_build_object('kind','date','date',pg_temp.day(-20),'from','09:00','to','10:00'),
 jsonb_build_object('kind','date','date',pg_temp.day(5),'from','09:00','to','10:00'))));
select pg_temp.pass(jsonb_array_length(pg_temp.ws(109)->'availability'->'ranges')=1,'a day already past is dropped and never blocks saving the rest');

-- 5. A member's plan is official at once (pr-d05 b) and may include a partner from another group.
create temp table t(k text primary key,v text);
insert into t select 'a',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],3,'10:00','11:00'))->>'id';
select pg_temp.pass(pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='a'))->>'phase'='published','member plan with a partner from another group is published at once');
select pg_temp.pass((select e->>'response' from jsonb_array_elements(pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='a'))->'participants') e where (e->>'self')::boolean)='accepted'
 and (select e->>'response' from jsonb_array_elements(pg_temp.find(pg_temp.ws(108)->'mine',(select v from t where k='a'))->'participants') e where (e->>'self')::boolean)='pending','the planner is accepted; the partner is asked');
select pg_temp.pass(pg_temp.notices(108,'preach:ask:')=1,'the partner gets a notice that needs an answer');
select pg_temp.pass(pg_temp.notices(101,'preach:review:')=1 and pg_temp.notices(103,'preach:review:')=1 and pg_temp.notices(109,'preach:review:')=0,'leaders of both partners get one notice each (pr-d11 a); others none');
select pg_temp.pass(pg_temp.activity(107,(select v from t where k='a'))='scheduled' and pg_temp.activity(108,(select v from t where k='a'))='scheduled','the session shows in both partners'' My Week');
select pg_temp.pass(pg_temp.find(pg_temp.ws(102)->'schedule',(select v from t where k='a')) is not null and pg_temp.find(pg_temp.ws(104)->'schedule',(select v from t where k='a')) is not null,'both groups see it on their group schedule');
select pg_temp.pass(not(pg_temp.find(pg_temp.ws(102)->'schedule',(select v from t where k='a')) ? 'participants') and pg_temp.find(pg_temp.ws(102)->'mine',(select v from t where k='a')) is null,'the group schedule shows names, time and place only');
select pg_temp.pass(pg_temp.find(pg_temp.ws(101)->'review',(select v from t where k='a')) is not null and pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='a')) is not null and pg_temp.ws(102)->'review'='null'::jsonb,'either group''s leader sees it to review; members get no review list');
select pg_temp.pass((select e->'free' from jsonb_array_elements(pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='a'))->'participants') e where e->>'id'=pg_temp.m(108)::text)='null'::jsonb
 and (select e->'free' from jsonb_array_elements(pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='a'))->'participants') e where e->>'id'=pg_temp.m(107)::text)='null'::jsonb
 and (select e->'free' from jsonb_array_elements(pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='a'))->'participants') e where e->>'id'=pg_temp.m(108)::text)<>'null'::jsonb,
 'availability hints only reach the member and their own leaders');
select pg_temp.fails(102,'session.respond',jsonb_build_object('id',(select v from t where k='a'),'expected',1,'expectedResponse',0,'response','accepted'),'PR_DENIED','someone outside the session cannot answer');
select pg_temp.pass((pg_temp.cmd(108,'session.respond',jsonb_build_object('id',(select v from t where k='a'),'expected',1,'expectedResponse',0,'response','accepted'))->>'version')='1','the partner accepts');
select pg_temp.fails(108,'session.respond',jsonb_build_object('id',(select v from t where k='a'),'expected',1,'expectedResponse',0,'response','accepted'),'PR_STALE_RESPONSE','a stale answer is refused');

-- A catalog rename refreshes only the generated place label on upcoming My Week items.
savepoint place_rename;
insert into t select 'rename-cancelled',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],14,'10:00','11:00'))->>'id';
select pg_temp.cmd(107,'session.cancel',jsonb_build_object('id',(select v from t where k='rename-cancelled'),'expected',1));
insert into t select 'rename-past',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],15,'10:00','11:00'))->>'id';
-- Move this fixture into history without rewriting the generated location label.
update app_private.preach_sessions set starts_at=now()-interval '1 day',ends_at=now()-interval '23 hours'
 where id=(select v from t where k='rename-past')::uuid;
update app_private.module_activities set begins_at=now()-interval '1 day',ends_at=now()-interval '23 hours'
 where module_id=app_private.preach_module_id() and external_reference like 'preach:'||(select v from t where k='rename-past')||':%';
insert into t select 'rename-custom',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],16,'10:00','11:00'))->>'id';
update app_private.module_activities set location_label='Fictional custom meeting point'
 where module_id=app_private.preach_module_id() and external_reference='preach:'||(select v from t where k='rename-custom')||':'||pg_temp.m(107);

create temp table before_place_rename as
 select a.id, a.recipient_member_id, t.k, to_jsonb(a) as activity
 from app_private.module_activities a join t on a.external_reference='preach:'||t.v||':'||a.recipient_member_id
 where a.module_id=app_private.preach_module_id() and t.k in ('a','rename-cancelled','rename-custom','rename-past');

select pg_temp.cmd(104,'place.edit',jsonb_build_object('id',p.id,'expected',p.version,'label','Fictional Renamed Campus',
 'region',p.region,'area',p.area,'address',p.address,'kind',p.kind,'teamLimit',p.team_limit))
 from app_private.preach_places p where p.id=pg_temp.place();
select pg_temp.pass((select count(*)=2 and bool_and(
 a.location_label='Fictional Renamed Campus' and to_jsonb(a)-'location_label'=b.activity-'location_label')
 from before_place_rename b join app_private.module_activities a using(id) where b.k='a'),
 'place rename changes only the upcoming activity label for both partners across groups');
select pg_temp.pass((select count(*)=4 and bool_and(to_jsonb(a)=b.activity)
 from before_place_rename b join app_private.module_activities a using(id) where b.k in ('rename-cancelled','rename-past')),
 'place rename preserves cancelled activities and historical labels');
select pg_temp.pass((select count(*)=2 and bool_and(a.location_label=case when b.recipient_member_id=pg_temp.m(107)
 then 'Fictional custom meeting point' else 'Fictional Renamed Campus' end)
 from before_place_rename b join app_private.module_activities a using(id) where b.k='rename-custom'),
 'place rename preserves a custom label even while refreshing another partner generated label');
select pg_temp.login(107);
select pg_temp.pass(
 pg_temp.find(public.member_module_home()->'activities',(select id::text from before_place_rename where k='a' and recipient_member_id=pg_temp.m(107)))->>'location'='Fictional Renamed Campus'
 and pg_temp.find(public.member_module_home()->'activities',(select id::text from before_place_rename where k='a' and recipient_member_id=pg_temp.m(108))) is null
 and pg_temp.find(public.member_module_home()->'activities',(select id::text from before_place_rename where k='rename-cancelled' and recipient_member_id=pg_temp.m(107))) is null,
 'My Week returns the new label only to the recipient and keeps cancelled entries hidden');
select pg_temp.login(108);
select pg_temp.pass(
 pg_temp.find(public.member_module_home()->'activities',(select id::text from before_place_rename where k='a' and recipient_member_id=pg_temp.m(108)))->>'location'='Fictional Renamed Campus'
 and pg_temp.find(public.member_module_home()->'activities',(select id::text from before_place_rename where k='a' and recipient_member_id=pg_temp.m(107))) is null,
 'the partner in the other group gets their own updated My Week entry');
rollback to savepoint place_rename;

-- 6. No overlapping commitments, across groups.
select pg_temp.fails(102,'session.create',pg_temp.plan(array[102,108],3,'10:30','11:30'),'PR_OVERLAP','a partner already committed at that time cannot be booked twice');
select pg_temp.fails(107,'session.create',pg_temp.plan(array[107],3,'12:00','13:00'),'PR_INVALID','a plan alone must ask for a partner');
select pg_temp.fails(107,'session.create',pg_temp.plan(array[107,106],4,'10:00','11:00'),'PR_PARTNER','an inactive member cannot be a partner');
select pg_temp.fails(107,'session.create',pg_temp.plan(array[107,108],-1,'10:00','11:00'),'PR_INVALID_TIME','a session in the past is refused');

-- 7. Review after: looks good, or reject with a reason.
select pg_temp.fails(109,'session.review',jsonb_build_object('id',(select v from t where k='a'),'expected',1),'PR_DENIED','a leader of neither partner cannot review');
select pg_temp.pass((pg_temp.cmd(101,'session.review',jsonb_build_object('id',(select v from t where k='a'),'expected',1))->>'version')='1','command accepted');
select pg_temp.pass((pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='a'))->>'reviewed')::boolean,'either leader marks it reviewed and the other sees that');

-- 8. Either partner changes the place with a reason; everyone confirms again.
select pg_temp.fails(108,'session.revise',pg_temp.plan(array[107,108],3,'10:00','11:00')||jsonb_build_object('id',(select v from t where k='a'),'expected',1,
 'placeId',(select id from app_private.preach_places where label='Fictional Park'),'reason',''),'PR_INVALID','a partner''s place change needs a reason');
select pg_temp.fails(108,'session.revise',pg_temp.plan(array[107,108],3,'10:30','11:30')||jsonb_build_object('id',(select v from t where k='a'),'expected',1,'reason','Rain'),'PR_DENIED','a partner who did not plan it cannot move the time');
select pg_temp.pass((pg_temp.cmd(108,'session.revise',pg_temp.plan(array[107,108],3,'10:00','11:00')||jsonb_build_object('id',(select v from t where k='a'),'expected',1,
 'placeId',(select id from app_private.preach_places where label='Fictional Park'),'reason','Rain expected at the campus'))->>'version')='2','the other partner changes the place with a reason');
select pg_temp.pass((select (e->>'reconfirm')::boolean from jsonb_array_elements(pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='a'))->'participants') e where (e->>'self')::boolean)
 and pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='a'))->>'changeReason'='Rain expected at the campus' and pg_temp.notices(107,'preach:change:')=1,'the planner is asked to confirm again and sees why');
select pg_temp.pass((select count(*) from app_private.preach_commitments where session_id=(select v from t where k='a')::uuid)=2,'the time stays held for both while they reconfirm');
select pg_temp.pass(not (pg_temp.find(pg_temp.ws(101)->'review',(select v from t where k='a'))->>'reviewed')::boolean,'a changed session needs a new review');

-- 9. A leader plans for members they lead: a proposal they publish.
select pg_temp.fails(101,'session.create',pg_temp.plan(array[107,102],5,'10:00','11:00'),'PR_DENIED','a unit leader cannot plan for someone outside their unit');
insert into t select 'b',pg_temp.cmd(103,'session.create',pg_temp.plan(array[104,108],5,'14:00','15:00'))->>'id';
select pg_temp.pass(pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='b'))->>'phase'='proposal' and pg_temp.find(pg_temp.ws(108)->'schedule',(select v from t where k='b')) is null
 and pg_temp.activity(108,(select v from t where k='b')) is null,'a leader''s plan for others starts as a proposal, off the schedule');
select pg_temp.pass((pg_temp.cmd(103,'session.publish',jsonb_build_object('id',(select v from t where k='b'),'expected',1))->>'version')='1','command accepted');
select pg_temp.pass(pg_temp.activity(104,(select v from t where k='b'))='scheduled' and pg_temp.notices(104,'preach:ask:')=1,'the leader publishes it; partners are asked');
select pg_temp.fails(103,'session.reject',jsonb_build_object('id',(select v from t where k='b'),'expected',1,'reason',''),'PR_INVALID','a rejection needs a reason');
select pg_temp.pass((pg_temp.cmd(103,'session.reject',jsonb_build_object('id',(select v from t where k='b'),'expected',1,'reason','Overlaps the group meeting'))->>'version')='1','command accepted');
select pg_temp.pass(pg_temp.find(pg_temp.ws(108)->'mine',(select v from t where k='b'))->>'rejectReason'='Overlaps the group meeting'
 and pg_temp.activity(108,(select v from t where k='b'))='cancelled','rejecting removes it from My Week and partners see why');

-- 10. Decline and cancel.
insert into t select 'c',pg_temp.cmd(102,'session.create',pg_temp.plan(array[102,109],6,'09:00','10:00'))->>'id';
select pg_temp.pass((pg_temp.cmd(109,'session.respond',jsonb_build_object('id',(select v from t where k='c'),'expected',1,'expectedResponse',0,'response','declined'))->>'version')='1','command accepted');
select pg_temp.pass(pg_temp.activity(109,(select v from t where k='c'))='cancelled' and pg_temp.notices(102,'preach:declined:')=1,'a decline leaves My Week and tells the planner');
select pg_temp.fails(109,'session.cancel',jsonb_build_object('id',(select v from t where k='c'),'expected',1),'PR_DENIED','a partner who did not plan it cannot cancel');
select pg_temp.pass((pg_temp.cmd(102,'session.cancel',jsonb_build_object('id',(select v from t where k='c'),'expected',1))->>'version')='1','command accepted');
select pg_temp.pass(pg_temp.activity(102,(select v from t where k='c'))='cancelled','the planner cancels; it leaves My Week');

-- 11. Partner needed.
insert into t select 'd',pg_temp.cmd(109,'session.create',pg_temp.plan(array[109],7,'16:00','17:00')||'{"needsPartner":true}')->>'id';
select pg_temp.pass((pg_temp.find(pg_temp.ws(102,date_trunc('week',(now() at time zone 'America/Los_Angeles')::date+7)::date)->'schedule',(select v from t where k='d'))->>'needsPartner')::boolean,'a plan alone shows on the group schedule as partner needed');

-- 12. One shared result; any partner who accepted may record it (gap fixed).
insert into t select 'e',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,109],8,'10:00','11:00'))->>'id';
update app_private.preach_sessions set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id=(select v from t where k='e')::uuid;
select pg_temp.fails(109,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',0,'outcome','completed','note',''),'PR_DENIED','a partner who never accepted cannot record');
select pg_temp.pass((pg_temp.cmd(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',0,'outcome','completed','note','Good talks'))->>'version')='1','the partner who accepted records it although the other never answered');
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',0,'outcome','completed','note',''),'PR_STALE_REPORT','a second first result is refused');
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',1,'outcome','not-held','note',''),'PR_INVALID','a correction needs a reason');
select pg_temp.pass((pg_temp.cmd(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',1,'outcome','completed','note','Good talks','reason','Fixed the note'))->>'version')='2','command accepted');
select pg_temp.pass((pg_temp.find(pg_temp.ws(107)->'mine',(select v from t where k='e'))->'report'->>'corrected')::boolean,'a correction keeps history');
select pg_temp.fails(107,'session.cancel',jsonb_build_object('id',(select v from t where k='e'),'expected',1),'PR_CLOSED','a session with a result cannot be cancelled');

-- 13. Retries.
create temp table r(id uuid);insert into r values(gen_random_uuid());
select pg_temp.cmd(104,'place.add','{"label":"Fictional Plaza","region":"","area":"","address":"","kind":"strip","teamLimit":3}',(select id from r));
select pg_temp.pass((pg_temp.cmd(104,'place.add','{"label":"Fictional Plaza","region":"","area":"","address":"","kind":"strip","teamLimit":3}',(select id from r))->>'replayed')::boolean,'a retry returns the first receipt');
select pg_temp.pass((select count(*) from app_private.preach_places where label='Fictional Plaza')=1,'a retry writes nothing twice');
do $$ declare msg text;begin
 begin perform pg_temp.cmd(104,'place.add','{"label":"Other","region":"","area":"","address":"","kind":"strip","teamLimit":3}',(select id from r));exception when others then msg:=sqlerrm;end;
 if msg is distinct from 'PR_RETRY_CONFLICT' then raise exception 'FAIL: retry conflict got %',msg;end if;raise notice 'PR PASS: a request id reused for other details is refused';
end $$;
update app_private.module_access_grants set ended_at=clock_timestamp() where member_id=pg_temp.m(104) and module_id=app_private.preach_module_id() and permission='manager';
select pg_temp.fails(104,'place.retire',jsonb_build_object('id',pg_temp.place(),'expected',1),'PR_DENIED','an ended manager grant takes effect at once');
select pg_temp.fails(107,'nothing.here','{}','PR_INVALID','unknown actions are refused');
select pg_temp.fails(107,'session.create',pg_temp.plan(array[107,108],9,'10:00','11:00')||'{"actorId":"x"}','PR_INVALID','unknown fields (such as an actor) are refused');

-- A leader of one partner changes a cross-group session and keeps the other partner; adding someone else they do not lead is refused.
insert into t select 'x',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],15,'16:00','17:00'))->>'id';
select pg_temp.pass((pg_temp.cmd(103,'session.revise',pg_temp.plan(array[107,108],15,'17:00','18:00')||jsonb_build_object('id',(select v from t where k='x'),'expected',1))->>'version')='2','a leader of one partner changes the time and keeps the other group''s partner');
select pg_temp.fails(103,'session.revise',pg_temp.plan(array[107,108,102],15,'17:00','18:00')||jsonb_build_object('id',(select v from t where k='x'),'expected',2),'PR_DENIED','that leader cannot add someone they do not lead');
select pg_temp.cmd(107,'session.revise',pg_temp.plan(array[107,105],15,'17:00','18:00')||jsonb_build_object('id',(select v from t where k='x'),'expected',2));
select pg_temp.pass(pg_temp.notices(108,'preach:removed:')=1 and pg_temp.activity(108,(select v from t where k='x'))='cancelled','a partner taken off the session is told and it leaves their My Week');

-- Unassigned (intake) members open the module like everyone else (2026-10-24 open access).
update public.members set status='intake' where id=pg_temp.m(108);
select pg_temp.pass((pg_temp.ws(108)->'me'->>'id')=pg_temp.m(108)::text,'an intake member opens Preaching');
update public.members set status='active' where id=pg_temp.m(108);

-- 14. Slice 2: store kinds, favorites and place requests.
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
 values(pg_temp.m(103),app_private.preach_module_id(),'manager','Fictional second manager',now()-interval '1 hour');
select pg_temp.pass((pg_temp.cmd(103,'place.add','{"label":"Fictional Grocer","region":"West","area":"","address":"","kind":"grocery","teamLimit":null}')->>'version')='1','a store kind from the public list is accepted');
select pg_temp.cmd(107,'favorite.place',jsonb_build_object('placeId',(select id from app_private.preach_places where label='Fictional Grocer'),'on',true));
select pg_temp.cmd(107,'favorite.region','{"region":"west","on":true}');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(107)->'favorites'->'places')=1 and (pg_temp.ws(107)->'favorites'->'regions')='["west"]'::jsonb,'a member stars a place and a region');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(108)->'favorites'->'places')=0,'favorites are private to the member');
select pg_temp.cmd(107,'favorite.region','{"region":"West","on":false}');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(107)->'favorites'->'regions')=0,'unstarring a region ignores letter case');
select pg_temp.fails(107,'favorite.region','{"region":"Nowhere","on":true}','PR_UNAVAILABLE','only a region on the list can be starred');
select pg_temp.fails(106,'request.add','{"label":"Fictional Corner","region":"","area":"","address":"","note":""}','PR_DENIED','an inactive member cannot suggest a place');
select pg_temp.fails(107,'request.add','{"label":"Fictional Grocer","region":"","area":"","address":"","note":""}','PR_DUPLICATE','a place already on the list cannot be suggested');
select pg_temp.cmd(107,'request.add','{"label":"Fictional Corner","region":"South","area":"","address":"","note":"Busy on Saturdays"}');
select pg_temp.cmd(108,'request.add','{"label":"Fictional Square","region":"","area":"","address":"","note":""}');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(107)->'requests')=1 and pg_temp.ws(107)->'manage'='null'::jsonb,'the member sees their own request only');
select pg_temp.pass(jsonb_array_length(pg_temp.ws(103)->'manage'->'requests')=2 and (pg_temp.ws(103)->'manage'->'requests'->0->>'from') is not null,'managers see open requests and who sent them');
select pg_temp.fails(108,'request.decide',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Corner'),'expected',1,'decision','decline','reason','No'),'PR_DENIED','a member cannot decide requests');
select pg_temp.fails(108,'request.withdraw',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Corner'),'expected',1),'PR_DENIED','a member cannot withdraw someone else''s request');
select pg_temp.cmd(103,'request.decide',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Corner'),'expected',1,'decision','add',
 'label','Fictional Corner Market','region','South','area','','address','','kind','community','teamLimit',2));
select pg_temp.pass((select status from app_private.preach_place_requests where label='Fictional Corner')='added'
 and exists(select 1 from app_private.preach_places where label='Fictional Corner Market' and active),'adding a request puts the edited place on the list');
select pg_temp.pass(pg_temp.notices(107,'preach:request:')=1,'the member is told about the decision');
select pg_temp.fails(103,'request.decide',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Corner'),'expected',2,'decision','decline','reason','Late'),'PR_STALE','a decided request cannot be decided again');
select pg_temp.fails(103,'request.decide',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Square'),'expected',1,'decision','decline','reason',''),'PR_INVALID','declining needs a reason');
select pg_temp.cmd(108,'request.withdraw',jsonb_build_object('id',(select id from app_private.preach_place_requests where label='Fictional Square'),'expected',1));
select pg_temp.pass(jsonb_array_length(pg_temp.ws(103)->'manage'->'requests')=0,'withdrawn and decided requests leave the managers'' list');
select pg_temp.pass(not has_function_privilege('authenticated','app_private.preach_workspace_core(date)','execute')
 and not has_table_privilege('authenticated','app_private.preach_place_requests','select'),'the new tables and the inner reader stay private');


-- 15. Slice 3: a leader publishes the week's proposals in one step, all or none.
insert into t select 'w1',pg_temp.cmd(103,'session.create',pg_temp.plan(array[104,108],20,'10:00','11:00'))->>'id';
insert into t select 'w2',pg_temp.cmd(103,'session.create',pg_temp.plan(array[104,108],21,'10:00','11:00'))->>'id';
select pg_temp.fails(107,'week.publish',jsonb_build_object('sessions',jsonb_build_array(jsonb_build_object('id',(select v from t where k='w1'),'expected',1))),'PR_DENIED','only a leader of the members publishes their week');
select pg_temp.fails(103,'week.publish',jsonb_build_object('sessions',jsonb_build_array(jsonb_build_object('id',(select v from t where k='w1'),'expected',1),jsonb_build_object('id',(select v from t where k='w2'),'expected',9))),'PR_STALE','one changed proposal stops the whole step');
select pg_temp.pass(pg_temp.find(pg_temp.ws(103)->'review',(select v from t where k='w1'))->>'phase'='proposal','nothing is published when one item fails');
select pg_temp.fails(103,'week.publish',jsonb_build_object('sessions',jsonb_build_array(jsonb_build_object('id',(select v from t where k='w1'),'expected',1),jsonb_build_object('id',(select v from t where k='w1'),'expected',1))),'PR_INVALID','a session listed twice is refused');
select pg_temp.fails(103,'week.publish','{"sessions":[]}','PR_INVALID','an empty week is refused');
select pg_temp.pass((pg_temp.cmd(103,'week.publish',jsonb_build_object('sessions',jsonb_build_array(jsonb_build_object('id',(select v from t where k='w1'),'expected',1),jsonb_build_object('id',(select v from t where k='w2'),'expected',1))))->>'version')='2','the leader publishes both');
select pg_temp.pass(pg_temp.activity(108,(select v from t where k='w1'))='scheduled' and pg_temp.activity(108,(select v from t where k='w2'))='scheduled','both are on My Week and partners are asked');
select pg_temp.pass(not has_function_privilege('authenticated','app_private.preach_act_week_publish(uuid,jsonb,boolean)','execute'),'the week handler stays private');


-- 16. Slice 4: joining a Partner needed session, and the day-of check.
insert into t select 'jn',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107],25,'10:00','11:00')||'{"needsPartner":true}')->>'id';
select pg_temp.fails(107,'session.join',jsonb_build_object('id',(select v from t where k='jn'),'expected',1),'PR_CLOSED','the creator cannot join their own session');
select pg_temp.fails(106,'session.join',jsonb_build_object('id',(select v from t where k='jn'),'expected',1),'PR_DENIED','an inactive member cannot join');
select pg_temp.pass((pg_temp.cmd(109,'session.join',jsonb_build_object('id',(select v from t where k='jn'),'expected',1))->>'version')='2','a member joins a Partner needed session');
select pg_temp.pass((select needs_partner from app_private.preach_sessions where id=(select v from t where k='jn')::uuid)=false
 and (select count(*) from app_private.preach_responses where session_id=(select v from t where k='jn')::uuid and session_version=2 and response='accepted')=2
 and pg_temp.notices(107,'preach:joined:')=1 and pg_temp.activity(109,(select v from t where k='jn'))='scheduled','both are confirmed, the creator is told and it is on My Week');
select pg_temp.fails(102,'session.join',jsonb_build_object('id',(select v from t where k='jn'),'expected',2),'PR_CLOSED','a session that has a partner cannot be joined again');
-- A leader changes a solo session's time; a joiner does not confirm the creator for the new details.
insert into t select 'jl',pg_temp.cmd(108,'session.create',pg_temp.plan(array[108],27,'10:00','11:00')||'{"needsPartner":true}')->>'id';
select pg_temp.cmd(103,'session.revise',pg_temp.plan(array[108],27,'12:00','13:00')||jsonb_build_object('id',(select v from t where k='jl'),'expected',1,'reason','Later start'));
select pg_temp.pass((pg_temp.cmd(104,'session.join',jsonb_build_object('id',(select v from t where k='jl'),'expected',2))->>'version')='3'
 and not exists(select 1 from app_private.preach_responses where session_id=(select v from t where k='jl')::uuid and session_version=3 and member_id=pg_temp.m(108)),'the creator is asked again, not confirmed for them');
insert into t select 'jd',pg_temp.cmd(108,'session.create',pg_temp.plan(array[108],28,'10:00','11:00')||'{"needsPartner":true}')->>'id';
select pg_temp.cmd(103,'session.revise',pg_temp.plan(array[108],28,'12:00','13:00')||jsonb_build_object('id',(select v from t where k='jd'),'expected',1,'reason','Later start'));
select pg_temp.cmd(108,'session.respond',jsonb_build_object('id',(select v from t where k='jd'),'expected',2,'expectedResponse',0,'response','declined'));
select pg_temp.fails(104,'session.join',jsonb_build_object('id',(select v from t where k='jd'),'expected',2),'PR_CLOSED','a session its creator declined cannot be joined');

insert into t select 'dc',pg_temp.cmd(107,'session.create',pg_temp.plan(array[107,108],26,'10:00','11:00'))->>'id';
select pg_temp.cmd(108,'session.respond',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedResponse',0,'response','accepted'));
select pg_temp.fails(107,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',0,'answer','coming'),'PR_CLOSED','the check opens only on the session''s day');
-- Move it to today for the check (a test shortcut; members cannot do this).
update app_private.preach_sessions set starts_at=now(),ends_at=now()+interval '1 hour' where id=(select v from t where k='dc')::uuid;
select pg_temp.pass((pg_temp.cmd(107,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',0,'answer','coming'))->>'version')='1','a partner says Coming on the day');
select pg_temp.fails(108,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',1,'answer','cannot'),'PR_STALE_RESPONSE','the check version is checked');
select pg_temp.cmd(108,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',0,'answer','cannot'));
select pg_temp.pass(pg_temp.notices(107,'preach:cannot:')=1 and (select phase from app_private.preach_sessions where id=(select v from t where k='dc')::uuid)='published','Cannot tells the partner and never cancels by itself');
select pg_temp.fails(105,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',0,'answer','coming'),'PR_DENIED','someone outside the session cannot answer');
select pg_temp.fails(107,'day.check',jsonb_build_object('id',(select v from t where k='dc'),'expected',1,'expectedCheck',1,'answer','maybe'),'PR_INVALID','only Coming or Cannot');
select pg_temp.pass((select e->'dayCheck'->>'answer' from jsonb_array_elements(pg_temp.find(pg_temp.ws(107,date_trunc('week',now() at time zone 'America/Los_Angeles')::date)->'mine',(select v from t where k='dc'))->'participants') e where e->>'name'='Hugo Example')='cannot','partners see each other''s answer for the current version');
select pg_temp.pass(not has_table_privilege('authenticated','app_private.preach_day_checks','select'),'day checks stay private');

select pg_temp.pass((select count(*) from app_private.module_notices where module_id=app_private.preach_module_id() and external_reference like 'preach:review:%' and kind is distinct from 'reviews')=0
 and exists(select 1 from app_private.module_notices where module_id=app_private.preach_module_id() and external_reference like 'preach:review:%'),'leader review notices use the Review queues setting');


-- 17. Slice 5a: people preached to in 20 categories, kept with each result version.
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',2,'outcome','completed','note','','reason','Counts','counts',jsonb_build_object('teens',1)),'PR_INVALID','only the 20 categories are accepted');
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',2,'outcome','completed','note','','reason','Counts','counts',jsonb_build_object('men_30s',100)),'PR_INVALID','a count is 0 to 99');
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',2,'outcome','not-held','note','','reason','Counts','counts',jsonb_build_object('men_30s',1)),'PR_INVALID','Not held carries no counts');
select pg_temp.fails(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',2,'outcome','completed','note','','reason','Counts','counts',(select jsonb_object_agg(k,99) from unnest(app_private.preach_count_keys()) k)),'PR_INVALID','a result carries at most 999 people in all');
select pg_temp.pass((pg_temp.cmd(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',2,'outcome','completed','note','Good talks','reason','Added counts',
 'counts',jsonb_build_object('men_30s',2,'women_40s',1,'university_student_f',0)))->>'version')='3','counts are saved with a new result version');
select pg_temp.pass(pg_temp.find(pg_temp.ws(109)->'mine',(select v from t where k='e'))->'report'->'counts'='{"men_30s":2,"women_40s":1}'::jsonb
 and (select counts from app_private.preach_reports where session_id=(select v from t where k='e')::uuid and version=2) is null,'zeros are not stored; the earlier version keeps its own counts');
-- Slice 5b: the result fills Our Group for each partner who went, locked and replaced as a whole.
select pg_temp.pass((select count(*) from app_private.gg_logs g where g.preach_session_id=(select v from t where k='e')::uuid and g.deleted_at is null
 and g.source='preaching' and g.preaching_times=1 and g.people_preached=3 and g.preaching_minutes>0
 and g.activity_date=((select starts_at from app_private.preach_sessions where id=(select v from t where k='e')::uuid) at time zone 'America/Los_Angeles')::date)
 =1 and exists(select 1 from app_private.gg_logs where preach_session_id=(select v from t where k='e')::uuid and member_id=pg_temp.m(107) and deleted_at is null)
 and not exists(select 1 from app_private.gg_logs where preach_session_id=(select v from t where k='e')::uuid and member_id=pg_temp.m(109)),'the partner who confirmed gets 1 time, the minutes and the 3 people in Our Group; one who never confirmed gets nothing');
select pg_temp.cmd(107,'report.save',jsonb_build_object('id',(select v from t where k='e'),'expected',1,'expectedReport',3,'outcome','not-held','note','','reason','Did not go'));
select pg_temp.pass(not exists(select 1 from app_private.gg_logs where preach_session_id=(select v from t where k='e')::uuid and deleted_at is null),'a Not held correction removes the Our Group entries');

rollback;
