-- Disposable Gospel Planning leader-parts regressions (inside Our Group since the 2026-12-19 group merge). Fictional members only. All writes ROLLBACK.
-- Seed: group A units A1/A2, group B unit B1. 101 Ava unit leader A1; 102 Ben A2; 103 Cara group leader B;
-- 104 Devin technical admin (B); 105 Eira pastoral staff (A1); 106 inactive; 107 Gina A1; 108 Hugo B1; 109 Isla A2.
begin;
insert into auth.users(id,email,email_confirmed_at)
 select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gospel-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
insert into auth.sessions(id,user_id,created_at)
 select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
insert into app_private.account_links(member_id,auth_user_id,username)
 select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gospel_'||n from generate_series(101,109)n;
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(value boolean,label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'GP PASS: %',label;end $$;
create function pg_temp.cmd(n integer,act text,payload jsonb,rid uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.gospel_planning_command(act,payload,rid);end $$;
create function pg_temp.ws(n integer,week date default (date_trunc('week',(now() at time zone 'America/Los_Angeles')::date+3))::date) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.gospel_planning_workspace(week);end $$;
-- Expects the exact error message code; the transaction state is restored by the subtransaction.
create function pg_temp.fails(n integer,act text,payload jsonb,expected text,label text) returns void language plpgsql as $$
declare msg text;
begin
 begin perform pg_temp.cmd(n,act,payload);exception when others then msg:=sqlerrm;end;
 if msg is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(msg,'success');end if;
 raise notice 'GP PASS: %',label;
end $$;
create function pg_temp.ws_fails(n integer,label text) returns void language plpgsql as $$
declare msg text;
begin
 begin perform pg_temp.ws(n);exception when others then msg:=sqlerrm;end;
 if msg is distinct from 'GP_DENIED' then raise exception 'FAIL: % got %',label,coalesce(msg,'success');end if;
 raise notice 'GP PASS: %',label;
end $$;
create function pg_temp.day(offset_days integer) returns text language sql stable as $$
 select to_char((now() at time zone 'America/Los_Angeles')::date+offset_days,'YYYY-MM-DD') $$;
create function pg_temp.week() returns text language sql stable as $$
 select to_char(date_trunc('week',(now() at time zone 'America/Los_Angeles')::date+3)::date,'YYYY-MM-DD') $$;
-- Planning week: the week containing the first fictional session, three days ahead.
-- Group A leader and fictional access for this test only.
insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
 values(pg_temp.m(109),'group_leader','22222222-2222-4222-8222-000000000001',now()-interval '1 day');

-- 1. The leaders' parts follow Our Group (group merge, 2026-12-19). The old tile is retired.
select pg_temp.pass((select status from app_private.app_modules where module_key='gospel-planning')='retired','the separate Gospel Planning tile is retired');
select pg_temp.pass(gp_private.module_id()=(select id from app_private.app_modules where module_key='group-goals'),'Gospel Planning looks its module up by name: Our Group');
select pg_temp.pass(not has_function_privilege('anon','public.gospel_planning_command(text,jsonb,uuid)','execute'),'anonymous role cannot call the command');
select pg_temp.pass(not has_function_privilege('anon','public.gospel_planning_workspace(date)','execute'),'anonymous role cannot read the workspace');
select pg_temp.pass(not has_schema_privilege('anon','gp_private','usage'),'anonymous role has no private schema access');
select pg_temp.pass((select bool_and(not has_table_privilege('authenticated','gp_private.'||tablename,'select')
  and not has_table_privilege('authenticated','gp_private.'||tablename,'insert')) from pg_tables where schemaname='gp_private'),'members cannot read or write private tables directly');
select pg_temp.pass((select bool_and(rowsecurity) from pg_tables where schemaname='gp_private'),'row level security is on for every private table');
select pg_temp.pass(not has_function_privilege('authenticated','gp_private.capable(uuid,text,uuid,uuid)','execute'),'authority helpers are not callable by members');
select pg_temp.pass((select count(*) from gp_private.locations)=0 and (select count(*) from gp_private.capability_grants)=0,'migrations seed no places or roles');

-- 108 Hugo manages Our Group (and so the Gospel roles).
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
 values(pg_temp.m(108),gp_private.module_id(),'manager','Fictional test access',now()-interval '1 hour');

-- The real browser role reaches the workspace only through the public wrapper.
select pg_temp.login(107);
set role authenticated;
select pg_temp.pass((public.gospel_planning_workspace((select date_trunc('week',(now() at time zone 'America/Los_Angeles')::date)::date))->'me'->>'name')='Gina Example','authenticated role reads through the public wrapper');
do $$ begin perform 1 from gp_private.plans;raise exception 'FAIL: private table readable';
exception when insufficient_privilege then raise notice 'GP PASS: authenticated role cannot select private tables';end $$;
reset role;

-- 2. Identity, own-group projection and absent leader sections.
select pg_temp.pass((pg_temp.ws(107)->'me'->>'name')='Gina Example','member identity comes from the session');
select pg_temp.pass(pg_temp.ws(107)->'candidates'='null'::jsonb and pg_temp.ws(107)->'reviewers'='null'::jsonb and pg_temp.ws(107)->'weekSummary'='null'::jsonb,'ordinary member gets no restricted leader sections');
select pg_temp.pass((select array_agg(e->>'name' order by e->>'name') from jsonb_array_elements(pg_temp.ws(109)->'candidates') e)
 =array['Ava Example','Ben Example','Eira Example','Gina Example','Isla Example'],'the group leader picks the responsible person from the group');
select pg_temp.pass((pg_temp.ws(107)->'plan'->'draft')='null'::jsonb,'ordinary member gets no plan draft');
select pg_temp.pass(not (pg_temp.ws(107) ?| array['sessions','availability','locations','updates']),'what moved elsewhere is no longer in the workspace');
select pg_temp.pass(pg_temp.ws(104)->'manage'='null'::jsonb and not (pg_temp.ws(104)->'me'->>'manager')::boolean,'signed-in technical administrator opens it (open access) without setup tools');
select pg_temp.ws_fails(106,'inactive member is denied');
select pg_temp.pass((pg_temp.ws(108)->'me'->>'manager')::boolean and pg_temp.ws(108)->'manage' is not null,'Our Group manager sees role setup');
select pg_temp.pass(pg_temp.ws(109)->'manage'='null'::jsonb,'group leader without manager grant gets no setup tools');
select pg_temp.pass((select bool_and(e->>'id'<>pg_temp.m(106)::text) from jsonb_array_elements(pg_temp.ws(108)->'manage'->'members') e),'manager list covers only active members with access');

-- 3. What moved elsewhere is refused before any write.
select pg_temp.fails(107,'availability.save','{"expected":0,"ranges":[]}','GP_MOVED','availability moved to Preaching');
select pg_temp.fails(107,'session.create','{"date":"2030-01-01","from":"10:00","to":"11:00","locationId":null,"participants":[]}','GP_MOVED','sessions moved to Preaching');
select pg_temp.fails(108,'location.add','{"label":"Fictional Library Lobby"}','GP_MOVED','meeting places moved to Preaching');
select pg_temp.fails(101,'update.create',jsonb_build_object('week',pg_temp.week(),'unitId','33333333-3333-4333-8333-000000000001','body','x','support','','nextAction',''),'GP_MOVED','Member Updates became Our Group follow-ups');
select pg_temp.fails(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(109),'capability','schedule','groupId','22222222-2222-4222-8222-000000000001'),'GP_MOVED','the Scheduler role is gone');

-- 4. Manager setup: Gospel roles.
select pg_temp.fails(107,'capability.grant',jsonb_build_object('memberId',pg_temp.m(109),'capability','publish'),'GP_DENIED','member cannot assign roles');
select pg_temp.fails(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(107),'capability','publish'),'GP_DENIED','publisher must be a current group leader');
select pg_temp.cmd(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(109),'capability','publish'));
select pg_temp.fails(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(109),'capability','publish'),'GP_STALE','duplicate role grant is rejected');
select pg_temp.cmd(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(105),'capability','oversee','groupId','22222222-2222-4222-8222-000000000001'));
select pg_temp.fails(108,'capability.grant',jsonb_build_object('memberId',pg_temp.m(106),'capability','oversee','groupId','22222222-2222-4222-8222-000000000001'),'GP_DENIED','role needs an active member with access');
select pg_temp.pass((pg_temp.ws(109)->'me'->>'publisher')::boolean and (pg_temp.ws(105)->'me'->>'overseer')::boolean,'granted roles are effective');
select pg_temp.pass(not exists(select 1 from information_schema.columns where table_schema='gp_private' and table_name in ('audit','receipts') and column_name in ('body','note','support','review','plan')),'audit and receipts store no note text');

-- 5. Retry receipts.
create temp table t(k text primary key,v text);
grant all on t to public;
insert into t values('rid',gen_random_uuid()::text);
select pg_temp.cmd(109,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',0,'review','Fictional review v1','plan','Fictional plan v1','nextAction','Fictional next step'),(select v from t where k='rid')::uuid);
select pg_temp.pass((pg_temp.cmd(109,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',0,'review','Fictional review v1','plan','Fictional plan v1','nextAction','Fictional next step'),(select v from t where k='rid')::uuid)->>'replayed')::boolean,'retried request returns its receipt');
select pg_temp.pass((select version from gp_private.plans where group_id='22222222-2222-4222-8222-000000000001')=1,'retry does not apply twice');
do $$ declare msg text;begin
 begin perform pg_temp.cmd(109,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',1,'review','x','plan','x','nextAction',''),(select v from t where k='rid')::uuid);exception when others then msg:=sqlerrm;end;
 perform pg_temp.pass(msg='GP_RETRY_CONFLICT','a reused request id with changed content is rejected');
end $$;

-- 6. Group week: private draft, explicit group-safe publication.
select pg_temp.pass(pg_temp.ws(107)->'plan'->'published'='null'::jsonb and pg_temp.ws(107)::text not like '%Fictional plan v1%','draft is hidden from members');
select pg_temp.pass((pg_temp.ws(101)->'plan'->'draft'->>'plan')='Fictional plan v1' and not (pg_temp.ws(101)->'plan'->>'canEdit')::boolean,'unit leader reads the draft without editing');
select pg_temp.fails(101,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',1,'review','x','plan','x','nextAction',''),'GP_DENIED','unit leader cannot edit the group draft');
select pg_temp.fails(107,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',1,'review','x','plan','x','nextAction',''),'GP_DENIED','member cannot edit the group draft');
select pg_temp.fails(109,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',1,'review','x','plan','x','nextAction','','groupId','22222222-2222-4222-8222-000000000002'),'GP_DENIED','a group the actor does not lead cannot be named');
select pg_temp.fails(101,'plan.publish',jsonb_build_object('week',pg_temp.week(),'expected',1),'GP_DENIED','unit leader cannot publish the group plan');
select pg_temp.cmd(109,'plan.publish',jsonb_build_object('week',pg_temp.week(),'expected',1));
select pg_temp.pass((pg_temp.ws(107)->'plan'->'published'->>'plan')='Fictional plan v1','members see the published plan');
select pg_temp.cmd(109,'plan.save',jsonb_build_object('week',pg_temp.week(),'expected',1,'review','Fictional review v2','plan','Fictional plan v2','nextAction',''));
select pg_temp.pass((pg_temp.ws(107)->'plan'->'published'->>'plan')='Fictional plan v1','published version stays while a replacement is drafted');
select pg_temp.fails(109,'plan.publish',jsonb_build_object('week',pg_temp.week(),'expected',1),'GP_STALE','stale publish is rejected');
select pg_temp.pass(pg_temp.ws(103)::text not like '%Fictional plan%','other group cannot read this plan');

-- 7. Request for Overseer: requester and assigned reviewer only, with history.
select pg_temp.fails(107,'request.create',jsonb_build_object('week',pg_temp.week(),'reviewerId',pg_temp.m(105),'body','x'),'GP_DENIED','member cannot send an overseer request');
select pg_temp.fails(101,'request.create',jsonb_build_object('week',pg_temp.week(),'reviewerId',pg_temp.m(102),'body','x'),'GP_DENIED','reviewer must hold the oversee role');
insert into t select 'r1',pg_temp.cmd(101,'request.create',jsonb_build_object('week',pg_temp.week(),'reviewerId',pg_temp.m(105),'body','Fictional request'))->>'id';
select pg_temp.pass((select e->>'nextActor' from jsonb_array_elements(pg_temp.ws(105)->'requests') e where e->>'id'=(select v from t where k='r1'))='reviewer','assigned overseer sees the request and acts next');
select pg_temp.pass(pg_temp.ws(109)::text not like '%Fictional request%' and pg_temp.ws(107)::text not like '%Fictional request%','group leader and members cannot read another leader''s request');
select pg_temp.fails(101,'request.respond',jsonb_build_object('id',(select v from t where k='r1'),'expected',1,'decision','answer','body','x'),'GP_DENIED','requester cannot answer their own request');
select pg_temp.cmd(105,'request.respond',jsonb_build_object('id',(select v from t where k='r1'),'expected',1,'decision','clarification','body','Fictional question'));
select pg_temp.fails(105,'request.respond',jsonb_build_object('id',(select v from t where k='r1'),'expected',2,'decision','answer','body','x'),'GP_CLOSED','overseer waits for the requester after asking');
select pg_temp.cmd(101,'request.reply',jsonb_build_object('id',(select v from t where k='r1'),'expected',2,'body','Fictional reply'));
select pg_temp.cmd(105,'request.respond',jsonb_build_object('id',(select v from t where k='r1'),'expected',3,'decision','answer','body','Fictional answer'));
select pg_temp.pass((select jsonb_array_length(e->'events')=4 and e->>'status'='answered' from jsonb_array_elements(pg_temp.ws(101)->'requests') e where e->>'id'=(select v from t where k='r1')),'request keeps its full response history');
-- gp-d03 a: a member who has left keeps their history under a neutral label; the name is no longer shown.
update public.members set status='inactive' where id=pg_temp.m(101);
select pg_temp.pass((select e->>'author'='Former member' and e::text not like '%Ava Example%' and (select count(*) from jsonb_array_elements(e->'events') x where x->>'actor'='Former member')=2
 from jsonb_array_elements(pg_temp.ws(105)->'requests') e where e->>'id'=(select v from t where k='r1')),'a former member''s request reads as Former member');
select pg_temp.pass(gp_private.member_label(pg_temp.m(101))='Former member' and gp_private.history_name('22222222-2222-4222-8222-000000000001',pg_temp.m(101))='Former member'
 and gp_private.history_name('22222222-2222-4222-8222-000000000001',pg_temp.m(107))='Gina Example','labels name only current members');
update public.members set status='active' where id=pg_temp.m(101);
update gp_private.capability_grants set ended_at=clock_timestamp() where member_id=pg_temp.m(105) and capability='oversee';
select pg_temp.pass(pg_temp.ws(105)::text not like '%Fictional request%','ending the oversee role removes request access');

-- 8. Revocation and transfers.
update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(101) and role_key='unit_leader';
select pg_temp.pass(pg_temp.ws(101)->'weekSummary'='null'::jsonb and pg_temp.ws(101)::text not like '%Fictional request%','ended unit leader loses the review and requests');
update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(109) and role_key='group_leader';
select pg_temp.fails(109,'plan.publish',jsonb_build_object('week',pg_temp.week(),'expected',2),'GP_DENIED','publish role lapses with the leadership appointment');
select pg_temp.pass(pg_temp.ws(109)->'plan'->'draft'='null'::jsonb,'ended group leader loses the draft');
update app_private.account_links set technical_enabled=false where member_id=pg_temp.m(102);
select pg_temp.ws_fails(102,'a suspended account closes the workspace');
update public.member_placements set ended_at=now()-interval '2 seconds' where member_id=pg_temp.m(107) and ended_at is null;
insert into public.member_placements(member_id,group_id,unit_id,started_at) values(pg_temp.m(107),'22222222-2222-4222-8222-000000000002','33333333-3333-4333-8333-000000000003',now()-interval '1 second');
select pg_temp.pass(pg_temp.ws(107)::text not like '%Fictional plan%','the moved member does not see the old group plan');
rollback;
