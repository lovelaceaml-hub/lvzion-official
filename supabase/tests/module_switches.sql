-- Owner module switches (hm-p03): owner only, a logged reason, retry safe, and paused or retired closes the module
-- for everyone. Fictional people only; every write rolls back. Seed: 103 Cara group leader B; 104 Devin technical
-- admin and the fictional owner; 107 Gina member.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'switch-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[103,104,107])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[103,104,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'switch_'||n from unnest(array[103,104,107])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
insert into app_private.app_modules(id,module_key,display_name,short_name,route_path)
 values('5f000000-0000-4000-8000-000000000001','switch-test','Switch Test','Switch','/modules/switch-test');
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.mod() returns uuid language sql immutable as $$select '5f000000-0000-4000-8000-000000000001'::uuid$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'SWITCH PASS: %',label;end $$;
create function pg_temp.denied(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then get stacked diagnostics actual=returned_sqlstate;end;if actual is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(actual,'success');end if;raise notice 'SWITCH PASS: %',label;end $$;
create function pg_temp.send(n integer,body jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.module_switch_command(jsonb_build_object('requestId',gen_random_uuid(),'moduleId',pg_temp.mod())||body);end $$;
create function pg_temp.list(n integer) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.module_switches();end $$;
create function pg_temp.status() returns text language sql as $$select status from app_private.app_modules where id=pg_temp.mod()$$;

-- 1. Only the owner reads the list or changes a status.
select pg_temp.denied('select pg_temp.list(107)','42501','a member cannot open the app switches');
select pg_temp.denied('select pg_temp.list(103)','42501','a group leader cannot open the app switches');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(pg_temp.list(104)->'modules') e where e->>'key'='switch-test' and e->>'status'='draft'),'the owner sees every module with its status');
select pg_temp.denied($q$select pg_temp.send(107,'{"status":"approved","expectedStatus":"draft","reason":"Ready to open"}')$q$,'42501','a member cannot open a module');
select pg_temp.denied($q$select pg_temp.send(103,'{"status":"approved","expectedStatus":"draft","reason":"Ready to open"}')$q$,'42501','a group leader cannot open a module');

-- 2. Checks on the command.
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","expectedStatus":"draft","reason":"ok"}')$q$,'22023','a reason needs five characters');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","expectedStatus":"draft"}')$q$,'22023','a reason is required');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"draft","expectedStatus":"draft","reason":"Back to draft"}')$q$,'22023','draft is not a switch');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","expectedStatus":"draft","reason":"Ready to open","extra":1}')$q$,'22023','unknown fields are refused');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","expectedStatus":"paused","reason":"Ready to open"}')$q$,'40001','a stale status is refused');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","reason":"Ready to open"}')$q$,'40001','a missing status is refused');
select pg_temp.denied($q$update app_private.app_modules set status='closed' where id=pg_temp.mod()$q$,'23514','only the four statuses are stored');
select pg_temp.pass(pg_temp.status()='draft','nothing changed after refusals');

-- 3. Opening: everyone can use it, once per request.
select set_config('switch.req',gen_random_uuid()::text,true);
select pg_temp.login(104);
select pg_temp.pass(public.module_switch_command(jsonb_build_object('requestId',current_setting('switch.req'),'moduleId',pg_temp.mod(),'status','approved','expectedStatus','draft','reason','Ready to open'))=jsonb_build_object('ok',true,'moduleId',pg_temp.mod(),'status','approved'),'the owner opens a module');
select pg_temp.pass(public.module_switch_command(jsonb_build_object('requestId',current_setting('switch.req'),'moduleId',pg_temp.mod(),'status','approved','expectedStatus','draft','reason','Ready to open'))->>'status'='approved','a retried request returns the first answer');
select pg_temp.denied($q$select public.module_switch_command(jsonb_build_object('requestId',current_setting('switch.req'),'moduleId',pg_temp.mod(),'status','retired','expectedStatus','draft','reason','Ready to open'))$q$,'22023','a reused request with other content is refused');
select pg_temp.pass((select approved_at is not null and approved_by=pg_temp.m(104) from app_private.app_modules where id=pg_temp.mod()),'opening records when and who');
select set_config('switch.first',(select approved_at::text from app_private.app_modules where id=pg_temp.mod()),true);
select pg_temp.pass(app_private.module_allowed(pg_temp.m(107),pg_temp.mod()),'an open module is open to every member');
select pg_temp.pass(app_private.module_manager(pg_temp.m(104),pg_temp.mod()),'the owner manages an open module');
select pg_temp.denied($q$select pg_temp.send(104,'{"status":"approved","expectedStatus":"approved","reason":"Open again"}')$q$,'22023','the same status is refused');

-- 4. Pausing closes it for everyone and keeps it; opening again restores the same access.
select pg_temp.pass(pg_temp.send(104,'{"status":"paused","expectedStatus":"approved","reason":"Fixing a problem"}')->>'status'='paused','the owner pauses a module');
select pg_temp.pass(not app_private.module_allowed(pg_temp.m(107),pg_temp.mod()),'a paused module is closed to members');
select pg_temp.pass(not app_private.module_manager(pg_temp.m(104),pg_temp.mod()),'a paused module is closed to managers too');
select pg_temp.pass(pg_temp.send(104,'{"status":"approved","expectedStatus":"paused","reason":"Problem fixed"}')->>'status'='approved','the owner opens it again');
select pg_temp.pass(app_private.module_allowed(pg_temp.m(107),pg_temp.mod()),'members get the same access back');
select pg_temp.pass((select approved_at::text=current_setting('switch.first') from app_private.app_modules where id=pg_temp.mod()),'the first opening time stays');

-- 5. Retiring, and the log.
select pg_temp.pass(pg_temp.send(104,'{"status":"retired","expectedStatus":"approved","reason":"Replaced by another app"}')->>'status'='retired','the owner retires a module');
select pg_temp.pass(not app_private.module_allowed(pg_temp.m(107),pg_temp.mod()),'a retired module is closed');
select pg_temp.pass((select count(*)=4 from app_private.audit_events where operation='module.switch' and actor_member_id=pg_temp.m(104)),'every change is audited once');
select pg_temp.pass((select e->>'module'='Switch Test' and e->>'from'='approved' and e->>'to'='retired' and e->>'reason'='Replaced by another app' from jsonb_array_elements(pg_temp.list(104)->'log') with ordinality x(e,i) where i=1),'the newest change is first in the log with its reason');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.list(104)->'log') e where e ? 'actor' or e ? 'email'),'the log carries no names or contact details');
rollback;
