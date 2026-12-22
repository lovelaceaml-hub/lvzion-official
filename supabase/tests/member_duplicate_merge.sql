-- Roster check and duplicate merge. Fictional people only; every write rolls back. Seed: 101 Ava unit leader A1;
-- 102 Ben department manager; 103 Cara group leader B; 104 Devin technical admin and the fictional owner;
-- 105 Eira pastoral staff; 106 Finn inactive; 107 Gina (department member); 108 Hugo; 109 Isla. 200 is a
-- fictional second signup for Gina, made here.
begin;
insert into public.members(id,display_name,status) values('44444444-4444-4444-8444-000000000200','gina   EXAMPLE','intake');
insert into app_private.self_service_enrollments(member_id) values('44444444-4444-4444-8444-000000000200');
insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'merge-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[101,103,104,105,107,200])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[101,103,104,105,107,200])n;
insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'merge_'||n from unnest(array[101,103,104,105,200])n;
insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
insert into app_private.member_private_contacts(member_id,email,phone) values
 ('44444444-4444-4444-8444-000000000107','gina@example.invalid',null),
 ('44444444-4444-4444-8444-000000000200',' GINA@example.invalid ','555-010-0200'),
 ('44444444-4444-4444-8444-000000000108',null,'(555) 010 0108'),
 ('44444444-4444-4444-8444-000000000109',null,'555.010.0108');
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'MERGE PASS: %',label;end $$;
create function pg_temp.denied(stmt text,expected text,label text) returns void language plpgsql as $$declare actual text;begin begin execute stmt;exception when others then get stacked diagnostics actual=returned_sqlstate;end;if actual is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(actual,'success');end if;raise notice 'MERGE PASS: %',label;end $$;
create function pg_temp.says(stmt text,fragment text,label text) returns void language plpgsql as $$declare msg text;begin begin execute stmt;exception when others then get stacked diagnostics msg=message_text;end;if msg is null or position(fragment in msg)=0 then raise exception 'FAIL: % got %',label,coalesce(msg,'success');end if;raise notice 'MERGE PASS: %',label;end $$;
create function pg_temp.send(n integer,body jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.member_merge_command(jsonb_build_object('requestId',gen_random_uuid())||body);end $$;
create function pg_temp.check_roster(n integer) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.member_duplicates();end $$;
create function pg_temp.pair(a integer,b integer) returns jsonb language sql as $$select e from jsonb_array_elements(pg_temp.check_roster(104)->'pairs') e
 where (e->'a'->>'id',e->'b'->>'id') in ((pg_temp.m(a)::text,pg_temp.m(b)::text),(pg_temp.m(b)::text,pg_temp.m(a)::text))$$;
create function pg_temp.merge(keep integer,away integer,why text default 'Same person, checked in person at church') returns jsonb language sql as $$
 select pg_temp.send(104,jsonb_build_object('action','merge','keepId',pg_temp.m(keep),'mergeId',pg_temp.m(away),'reason',why))$$;

-- 1. Who runs the roster check.
select pg_temp.denied('select pg_temp.check_roster(107)','42501','a member cannot run the roster check');
select pg_temp.denied('select pg_temp.check_roster(103)','42501','a group leader alone cannot run it');
select pg_temp.denied('select pg_temp.check_roster(101)','42501','a unit leader alone cannot run it');
select pg_temp.pass((pg_temp.check_roster(105)->>'owner')='false','pastoral staff run the roster check');
select pg_temp.pass((pg_temp.check_roster(104)->>'owner')='true','the owner runs it as owner');

-- 2. What the check finds.
select pg_temp.pass(pg_temp.pair(107,200)->'reasons'='["name","email"]'::jsonb,'a second signup is found by name and email');
select pg_temp.pass(pg_temp.pair(108,109)->'reasons'='["phone"]'::jsonb,'phone numbers match whatever the punctuation');
select pg_temp.pass(pg_temp.pair(101,102) is null,'different people are not paired');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.check_roster(104)->'pairs') e where e->'a'->>'id'=pg_temp.m(106)::text or e->'b'->>'id'=pg_temp.m(106)::text),'inactive records are left out');
select pg_temp.pass(pg_temp.check_roster(104)::text !~* 'example\.invalid|555','contacts are compared but never returned');
select pg_temp.pass((pg_temp.check_roster(104)->'counts'->>'active')='8' and (pg_temp.check_roster(104)->'counts'->>'unassigned')='1' and (pg_temp.check_roster(104)->'counts'->>'pairs')='2','the counts add up');
select pg_temp.pass((pg_temp.check_roster(104)->'counts'->>'withLogin')='4','logins on active records are counted');

-- 3. What a merge refuses.
select pg_temp.denied($q$select pg_temp.send(103,jsonb_build_object('action','merge','keepId',pg_temp.m(107),'mergeId',pg_temp.m(200),'reason','Same person here'))$q$,'42501','a group leader cannot merge');
select pg_temp.denied($q$select pg_temp.merge(107,200,'no')$q$,'22023','a merge needs a reason');
select pg_temp.denied($q$select pg_temp.merge(107,107)$q$,'22023','a record cannot merge into itself');
select pg_temp.says($q$select pg_temp.merge(200,107)$q$,'Keep an active record','an unassigned record is not the one kept');
select pg_temp.says($q$select pg_temp.merge(107,101)$q$,'End the appointments','a record with a current appointment cannot be merged away');
select pg_temp.says($q$select pg_temp.merge(108,107)$q$,'public.department_memberships','a record with its own entries elsewhere is refused and the place is named');
select pg_temp.says($q$select pg_temp.merge(101,200)$q$,'Both records have a login','two logins are never joined');
select pg_temp.denied($q$select pg_temp.send(104,jsonb_build_object('action','merge','keepId',pg_temp.m(107),'mergeId',pg_temp.m(200),'reason','Same person here','extra',1))$q$,'22023','unknown fields are refused');
select pg_temp.pass(not exists(select 1 from app_private.member_merges),'nothing was merged by the refusals');

-- 4. Merging the second signup into the original record.
reset role;select pg_temp.login(104);
select public.onboarding_match_command('{"requestId":"0b0b0b0b-0000-4000-8000-000000000001","action":"load","names":["Gina Example"]}');
select set_config('merge.row',(select id::text from app_private.onboarding_matches where name_key='gina example'),true);
select public.onboarding_match_command(jsonb_build_object('requestId','0b0b0b0b-0000-4000-8000-000000000002','action','confirm','id',current_setting('merge.row'),'expectedVersion',1,'memberId',pg_temp.m(200)));
insert into app_private.concert_events(id,title,event_date,start_time,venue,created_by,updated_by) values('77777777-7777-4777-8777-000000000001','Demo Concert','2030-11-29','18:00','Demo Hall',pg_temp.m(104),pg_temp.m(104));
insert into app_private.concert_tickets(id,event_id,token_digest,guest_name,email,member_id) values('77777777-7777-4777-8777-000000000002','77777777-7777-4777-8777-000000000001',repeat('b',64),'Gina Example','gina@example.invalid',pg_temp.m(200));
update app_private.concert_events set event_date='2026-11-29' where id='77777777-7777-4777-8777-000000000001';
insert into app_private.invitations(member_id,expected_email,token_digest,expires_at,created_by) values(pg_temp.m(107),'gina@example.invalid',repeat('a',64),now()+interval '1 day',pg_temp.m(104));
select public.onboarding_match_command('{"requestId":"0b0b0b0b-0000-4000-8000-000000000003","action":"approve"}');
select pg_temp.says($q$select pg_temp.merge(107,200)$q$,'withdraws the approval','an approved match list blocks the merge');
reset role;select pg_temp.login(104);
select public.onboarding_match_command('{"requestId":"0b0b0b0b-0000-4000-8000-000000000004","action":"withdraw","note":"Merging a duplicate"}');
select set_config('merge.req',gen_random_uuid()::text,true);
select set_config('merge.id',(public.member_merge_command(jsonb_build_object('requestId',current_setting('merge.req'),'action','merge','keepId',pg_temp.m(107),'mergeId',pg_temp.m(200),'reason','Same person, checked in person at church'))->>'merge'),true);
select pg_temp.pass(current_setting('merge.id')<>'','the owner merges the second signup into the original record');
select pg_temp.pass((public.member_merge_command(jsonb_build_object('requestId',current_setting('merge.req'),'action','merge','keepId',pg_temp.m(107),'mergeId',pg_temp.m(200),'reason','Same person, checked in person at church'))->>'merge')=current_setting('merge.id'),'a retried request returns the first answer');
select pg_temp.pass((select member_id from app_private.account_links where auth_user_id='99999999-9999-4999-8999-000000000200')=pg_temp.m(107),'the login moved to the kept record');
select pg_temp.pass((select session_valid_after>now()-interval '1 minute' from app_private.account_links where member_id=pg_temp.m(107)),'the moved login signs in again');
select pg_temp.pass((select status from public.members where id=pg_temp.m(200))='inactive','the second record is inactive, not deleted');
select pg_temp.pass((select email from app_private.member_private_contacts where member_id=pg_temp.m(107))='gina@example.invalid','the kept record keeps its own contacts');
select pg_temp.pass((select decision from app_private.self_service_enrollments where member_id=pg_temp.m(200))='rejected','the pending signup leaves the leaders'' queue');
select pg_temp.pass((select member_id from app_private.onboarding_matches where id=current_setting('merge.row')::uuid)=pg_temp.m(107),'the match list follows the kept record');
select pg_temp.pass((select member_id from app_private.concert_tickets where id='77777777-7777-4777-8777-000000000002')=pg_temp.m(107),'the Concert ticket follows the person');
select pg_temp.pass((select revoked_at is not null from app_private.invitations where member_id=pg_temp.m(107)),'the kept record''s open invitation ends now that it has a login');
select pg_temp.pass((select count(*)=1 from app_private.audit_events where operation='member.merge' and target_member_id=pg_temp.m(200) and not after_state::text ~ '99999999'),'the merge is audited once, without the login id');
select pg_temp.pass(pg_temp.pair(107,200) is null and (pg_temp.check_roster(104)->'counts'->>'liveMerges')='1','the pair is gone and the merge is listed');
select pg_temp.pass((pg_temp.check_roster(104)->'merges'->0->>'movedLogin')='true','the list says the login moved');
select pg_temp.says($q$select pg_temp.merge(108,200)$q$,'already inactive','an inactive record cannot be merged again');
select pg_temp.says($q$select pg_temp.merge(109,107)$q$,'part of another merge','a kept record is not merged away while its merge stands');

-- 5. Undo puts every piece back.
select pg_temp.denied($q$select pg_temp.send(104,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','no'))$q$,'22023','undo needs a reason');
select pg_temp.denied($q$select pg_temp.send(107,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','Wrong person'))$q$,'42501','the member cannot undo it');
update app_private.account_links set enabled=false where member_id=pg_temp.m(107);
select pg_temp.says($q$select pg_temp.send(104,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','Wrong person after all'))$q$,'switched off since','a login switched off after the merge is not switched back on');
update app_private.account_links set enabled=true where member_id=pg_temp.m(107);
reset role;select pg_temp.login(104);
select public.onboarding_match_command('{"requestId":"0b0b0b0b-0000-4000-8000-000000000005","action":"approve"}');
select pg_temp.says($q$select pg_temp.send(104,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','Wrong person after all'))$q$,'withdraws the approval','an approved match list blocks the undo');
reset role;select pg_temp.login(104);
select public.onboarding_match_command('{"requestId":"0b0b0b0b-0000-4000-8000-000000000006","action":"withdraw","note":"Undoing a merge"}');
select pg_temp.pass((pg_temp.send(105,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','Wrong person after all'))->>'status')='intake','pastoral staff undo the merge');
select pg_temp.pass((select member_id from app_private.account_links where auth_user_id='99999999-9999-4999-8999-000000000200')=pg_temp.m(200),'the login is back on its record');
select pg_temp.pass((select status from public.members where id=pg_temp.m(200))='intake','the record is unassigned again');
select pg_temp.pass((select decision from app_private.self_service_enrollments where member_id=pg_temp.m(200))='pending','the signup waits for a leader again');
select pg_temp.pass((select member_id from app_private.onboarding_matches where id=current_setting('merge.row')::uuid)=pg_temp.m(200),'the match list row is back');
select pg_temp.pass((select member_id from app_private.concert_tickets where id='77777777-7777-4777-8777-000000000002')=pg_temp.m(200),'the Concert ticket is back');
select pg_temp.denied($q$select pg_temp.send(104,jsonb_build_object('action','undo','mergeId',current_setting('merge.id'),'reason','Again please'))$q$,'22023','a merge is undone once');

-- 6. Placement: a placed duplicate's placement ends, and undo gives it back.
delete from app_private.member_private_contacts where member_id in (pg_temp.m(108),pg_temp.m(109));
select set_config('merge.place',(pg_temp.merge(109,108)->>'merge'),true);
select pg_temp.pass(not exists(select 1 from public.member_placements where member_id=pg_temp.m(108) and ended_at is null),'the merged record''s placement ends');
select pg_temp.pass((pg_temp.send(104,jsonb_build_object('action','undo','mergeId',current_setting('merge.place'),'reason','Two different people'))->>'status')='active','undo of a placed record');
select pg_temp.pass((select group_id from public.member_placements where member_id=pg_temp.m(108) and ended_at is null)='22222222-2222-4222-8222-000000000002','the placement is back in the same group');
select pg_temp.pass((select count(*)=2 from app_private.audit_events where operation like 'member.merge%' and target_member_id=pg_temp.m(108)),'the merge and its undo are both audited');
rollback;
