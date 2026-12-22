-- Accounts and onboarding drive: owner safeguard, avatar initials and the match list. Fictional people only;
-- every write rolls back. Seed: 101 Ava unit leader A1; 102 Ben department manager; 103 Cara group leader B;
-- 104 Devin technical admin and the fictional owner; 105 Eira pastoral staff; 106 Finn inactive; 107 Gina member.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'drive-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[101,102,103,104,105,107])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,102,103,104,105,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'drive_'||n from unnest(array[101,102,103,104,105,107])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'DRIVE PASS: %',label;end $$;
create function pg_temp.denied(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then get stacked diagnostics actual=returned_sqlstate;end;if actual is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(actual,'success');end if;raise notice 'DRIVE PASS: %',label;end $$;
create function pg_temp.send(n integer,body jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.onboarding_match_command(jsonb_build_object('requestId',gen_random_uuid())||body);end $$;
create function pg_temp.drive(n integer) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.onboarding_drive();end $$;
create function pg_temp.row_of(name text) returns jsonb language sql as $$select e from jsonb_array_elements(pg_temp.drive(104)->'rows') e where e->>'name'=name$$;

-- 1. Who can see the list.
select pg_temp.denied('select pg_temp.drive(107)','42501','a member cannot open the match list');
select pg_temp.denied('select pg_temp.drive(101)','42501','a unit leader alone is not a verifier');
select pg_temp.denied('select pg_temp.drive(102)','42501','a department manager alone is not a verifier');
select pg_temp.pass((pg_temp.drive(103)->>'owner')='false','a group leader opens the list, not as owner');
select pg_temp.pass((pg_temp.drive(105)->>'owner')='false','pastoral staff open the list');
select pg_temp.pass((pg_temp.drive(104)->>'owner')='true','the owner opens the list as owner');
select pg_temp.pass(jsonb_array_length(pg_temp.drive(104)->'rows')=0,'the list starts empty');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.drive(103)->'members') e where e ? 'email' or e ? 'phone'),'the picker carries no contact details');
select pg_temp.pass((select e->>'placementCategory' from jsonb_array_elements(pg_temp.drive(103)->'members') e
 where e->>'id'=pg_temp.m(101)::text)='Demo Age Category','the verifier roster includes the current placement category');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.drive(103)->'members') e where e->>'id'=pg_temp.m(106)::text),'inactive records are not offered');
reset role;select pg_temp.login(104);
select pg_temp.denied($q$select public.onboarding_drive('another-app')$q$,'22023','only the duty list exists');

-- 2. Loading names: owner only, duplicates ignored, a suggestion only for one exact name.
select pg_temp.denied($q$select pg_temp.send(103,'{"action":"load","names":["Ava Example"]}')$q$,'42501','a group leader cannot load names');
select pg_temp.pass(pg_temp.send(104,'{"action":"load","names":["Ava Example","Mystery Person","  ava   example "]}')=jsonb_build_object('ok',true,'added',2,'alreadyListed',1),'the owner loads names and repeats are counted once');
select pg_temp.pass((pg_temp.row_of('Ava Example')->>'suggestedId')=pg_temp.m(101)::text,'one exact name gives a suggestion');
select pg_temp.pass((pg_temp.row_of('Mystery Person')->'suggestedId')='null'::jsonb,'no record, no suggestion');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"load","names":[]}')$q$,'22023','an empty load is refused');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"load","names":[7]}')$q$,'22023','names must be text');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"load","names":["A"]}')$q$,'22023','a one-letter name is refused');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"load","names":["Ok Name"],"extra":1}')$q$,'22023','unknown fields are refused');

-- 3. Confirming, with versions and one answer per request.
select set_config('drive.ava',pg_temp.row_of('Ava Example')->>'id',true);
select set_config('drive.req',gen_random_uuid()::text,true);
select pg_temp.login(103);
select pg_temp.pass((public.onboarding_match_command(jsonb_build_object('requestId',current_setting('drive.req'),'action','confirm','id',current_setting('drive.ava'),'expectedVersion',1,'memberId',pg_temp.m(101)))->>'version')='2','a group leader confirms a match');
select pg_temp.pass((public.onboarding_match_command(jsonb_build_object('requestId',current_setting('drive.req'),'action','confirm','id',current_setting('drive.ava'),'expectedVersion',1,'memberId',pg_temp.m(101)))->>'version')='2','a retried request returns the first answer');
select pg_temp.denied($q$select public.onboarding_match_command(jsonb_build_object('requestId',current_setting('drive.req'),'action','confirm','id',current_setting('drive.ava'),'expectedVersion',1,'memberId',pg_temp.m(102)))$q$,'22023','a reused request with other content is refused');
select pg_temp.pass((pg_temp.row_of('Ava Example')->>'state')='confirmed' and (pg_temp.row_of('Ava Example')->>'decidedBy')='Cara Example','the row says who confirmed it');
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','reopen','id',current_setting('drive.ava'),'expectedVersion',1))$q$,'40001','a stale version is refused');
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','reopen','id',current_setting('drive.ava')))$q$,'40001','a missing version is refused');
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','confirm','id',current_setting('drive.ava'),'expectedVersion',2,'memberId',pg_temp.m(106)))$q$,'22023','an inactive record cannot be matched');
select pg_temp.denied($q$select pg_temp.send(107,jsonb_build_object('action','reopen','id',current_setting('drive.ava'),'expectedVersion',2))$q$,'42501','a member cannot change a row');
select pg_temp.pass((select count(*)=1 from app_private.audit_events where operation='onboarding.match.confirm' and target_member_id=pg_temp.m(101)),'the confirmation is audited once');

-- 4. The exception queue and leaving a name out.
select set_config('drive.mystery',pg_temp.row_of('Mystery Person')->>'id',true);
select pg_temp.denied($q$select pg_temp.send(105,jsonb_build_object('action','exception','id',current_setting('drive.mystery'),'expectedVersion',1))$q$,'22023','the queue needs a reason');
select pg_temp.pass((pg_temp.send(105,jsonb_build_object('action','exception','id',current_setting('drive.mystery'),'expectedVersion',1,'note','Not sure who this is'))->>'ok')='true','pastoral staff send a name to the queue');
select pg_temp.pass((pg_temp.drive(104)->'rows'->0->>'name')='Mystery Person','queued names come first');
select pg_temp.pass((pg_temp.drive(104)->'readiness'->>'exceptions')='1' and (pg_temp.drive(104)->'readiness'->>'confirmed')='1' and (pg_temp.drive(104)->'readiness'->>'confirmedWithLogin')='1','readiness counts the list');
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','skip','id',current_setting('drive.mystery'),'expectedVersion',2,'note','Moved away'))$q$,'42501','only the owner leaves a name out');
select pg_temp.denied($q$select pg_temp.send(104,jsonb_build_object('action','remove','id',current_setting('drive.mystery'),'expectedVersion',2))$q$,'22023','a decided row cannot be removed');

-- 5. Approval locks the list.
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"approve"}')$q$,'22023','a list with a queued name cannot be approved');
select pg_temp.denied($q$select pg_temp.send(103,'{"action":"approve"}')$q$,'42501','a group leader cannot approve');
select pg_temp.pass((pg_temp.send(104,jsonb_build_object('action','skip','id',current_setting('drive.mystery'),'expectedVersion',2,'note','Not coming over'))->>'ok')='true','the owner leaves a name out');
select pg_temp.pass((pg_temp.send(104,'{"action":"approve"}')->>'ok')='true','the owner approves a finished list');
select pg_temp.pass((pg_temp.drive(103)->'approval'->>'current')='true' and (pg_temp.drive(103)->'approval'->>'rows')='2','everyone sees the approval');
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','reopen','id',current_setting('drive.ava'),'expectedVersion',2))$q$,'22023','an approved list cannot change');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"load","names":["Late Name"]}')$q$,'22023','no names are added to an approved list');
select pg_temp.denied($q$select pg_temp.send(104,'{"action":"withdraw"}')$q$,'22023','withdrawing needs a reason');
select pg_temp.pass((pg_temp.send(104,'{"action":"withdraw","note":"One more name to add"}')->>'ok')='true','the owner withdraws the approval');
select pg_temp.pass(pg_temp.drive(104)->'approval'='null'::jsonb,'the list is open again');
select pg_temp.pass((pg_temp.send(103,jsonb_build_object('action','reopen','id',current_setting('drive.ava'),'expectedVersion',2))->>'version')='3','a reopened row starts over');
select pg_temp.pass((pg_temp.send(104,'{"action":"load","names":["Late Name"]}')->>'added')='1','names can be added again');
select set_config('drive.late',pg_temp.row_of('Late Name')->>'id',true);
select pg_temp.pass((pg_temp.send(104,jsonb_build_object('action','remove','id',current_setting('drive.late'),'expectedVersion',1))->>'ok')='true','an open name loaded by mistake is removed');
select pg_temp.pass(pg_temp.row_of('Late Name') is null,'the removed name is gone');

-- 6. Avatar initials: only one's own, never another member's.
select pg_temp.login(107);
select pg_temp.pass(public.member_initials()='GE','a member reads their own initials');
select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claims','',true);
select pg_temp.pass(public.member_initials() is null,'no session, no initials');

-- 7. The owner keeps at least one administrator appointment.
reset role;
select pg_temp.denied($q$update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(104)$q$,'42501','the owner''s last administrator appointment cannot end');
select pg_temp.denied($q$delete from app_private.role_assignments where member_id=pg_temp.m(104)$q$,'42501','or be removed');
insert into app_private.role_assignments(member_id,role_key,appointed_at) values(pg_temp.m(104),'member_administrator',now()-interval '1 hour');
update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(104) and role_key='technical_admin';
select pg_temp.pass(true,'with a second appointment, one of them can end');
select pg_temp.denied($q$update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(104) and role_key='member_administrator'$q$,'42501','the remaining one cannot');
update app_private.role_assignments set ended_at=clock_timestamp() where member_id=pg_temp.m(105) and role_key='pastoral_staff';
select pg_temp.pass(true,'other members'' appointments end as before');
rollback;
