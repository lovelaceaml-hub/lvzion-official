-- Sign-in limits and suggested matches. Fictional people only; every write rolls back. Seed people: see
-- member_duplicate_merge.sql. 104 is the fictional owner, 103 leads group B, 105 is pastoral staff.
begin;
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid$$;
insert into public.members(id,display_name,status) values
 (pg_temp.m(201),'Martha Sample','intake'),(pg_temp.m(202),'S. Martha C Sample','active'),(pg_temp.m(203),'Zoe','intake'),
 (pg_temp.m(204),'Zoë Fictional','intake'),(pg_temp.m(205),'Martha Other','active'),(pg_temp.m(206),'Martha Taken','active'),
 (pg_temp.m(207),'D. O''Hara Jr.','active'),(pg_temp.m(208),'OHara','intake');
insert into app_private.self_service_enrollments(member_id) select pg_temp.m(n) from unnest(array[201,204,208])n;
-- 202 has a prepared login nobody used. 206 uses theirs.
insert into auth.users(id,email,email_confirmed_at) select pg_temp.u(n),'first-'||n||'@example.invalid',case when n=202 then null else now()-interval '1 day' end from unnest(array[101,103,104,105,201,202,204,206,208])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,pg_temp.u(n),now()-interval '1 hour' from unnest(array[101,103,104,105,201])n;
insert into app_private.account_links(member_id,auth_user_id,username) select pg_temp.m(n),pg_temp.u(n),'first_'||n from unnest(array[101,103,104,105,201,202,204,206,208])n;
insert into app_private.bootstrap_receipts(auth_user_id) values(pg_temp.u(104));
insert into app_private.member_private_contacts(member_id,email) select pg_temp.m(n),'first-'||n||'@example.invalid' from unnest(array[201,202,204])n;
insert into app_private.role_assignments(member_id,role_key,group_id,appointed_by) select pg_temp.m(202),'group_leader',id,pg_temp.m(104) from public.church_groups order by id limit 1;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub',pg_temp.u(n)::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.h(t text) returns text language sql immutable as $$select md5(t)||md5(t)$$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'FIRST PASS: %',label;end $$;
create function pg_temp.says(stmt text,fragment text,label text) returns void language plpgsql as $$declare msg text;begin begin execute stmt;exception when others then get stacked diagnostics msg=message_text;end;if msg is null or position(fragment in msg)=0 then raise exception 'FAIL: % got %',label,coalesce(msg,'success');end if;raise notice 'FIRST PASS: %',label;end $$;
create function pg_temp.found(n integer) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.signup_matches();end $$;
create function pg_temp.hint(n integer) returns jsonb language sql as $$select e from jsonb_array_elements(pg_temp.found(105)->'waiting') e where e->>'id'=pg_temp.m(n)::text$$;
create function pg_temp.send(body jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(105);return public.member_merge_command(jsonb_build_object('requestId',gen_random_uuid())||body);end $$;
create function pg_temp.merge(keep integer,away integer) returns jsonb language sql as $$
 select pg_temp.send(jsonb_build_object('action','merge','keepId',pg_temp.m(keep),'mergeId',pg_temp.m(away),'reason','Suggested match confirmed'))$$;

-- 1. Limits.
select pg_temp.pass((select bool_and(public.consume_link_limits(pg_temp.h('net'),pg_temp.h('person-'||n))='ok') from generate_series(1,200)n),'200 people on one network each get a link');
select pg_temp.pass(public.consume_link_limits(pg_temp.h('net'),pg_temp.h('person-201'))='busy','the next one in the same 15 minutes waits');
select pg_temp.pass((select bool_and(public.consume_link_limits(pg_temp.h('net2'),pg_temp.h('one'))='ok') from generate_series(1,5)n) and public.consume_link_limits(pg_temp.h('net3'),pg_temp.h('one'))='busy','one address gets at most 5 links in 15 minutes from any network');
insert into app_private.auth_attempt_buckets select pg_temp.h('daily'),floor(extract(epoch from now())/900)-10,8;
select pg_temp.pass(public.consume_link_limits(pg_temp.h('net4'),pg_temp.h('daily'))='day','and at most 8 in a day');
select pg_temp.pass((select bool_and(public.consume_new_link()) from generate_series(1,40)n) and not public.consume_new_link(),'unknown addresses use at most 40 emails a day');
select pg_temp.pass(public.mail_refused() and not exists(select 1 from app_private.audit_events where operation='account.mail_refused'),'while the 40 are used up every address hears of trouble');
select pg_temp.pass((select sum(attempts) from app_private.auth_attempt_buckets where key_hash=pg_temp.h('one'))=5 and (select sum(attempts) from app_private.auth_attempt_buckets where key_hash=pg_temp.h('daily'))=8,'refused requests do not count for the address');
delete from app_private.auth_attempt_buckets where key_hash=repeat('0',63)||'1';
select pg_temp.pass(not public.mail_refused(),'no refused email yet');
select public.mail_refused(true);select public.mail_refused(true);
select pg_temp.pass(public.mail_refused() and (select count(*) from app_private.audit_events where operation='account.mail_refused')=1,'refused emails are recorded once an hour');
select pg_temp.pass((select bool_and(public.consume_auth_limits(pg_temp.h('wifi'),pg_temp.h('good-'||n))) and count(public.release_auth_attempt(pg_temp.h('wifi'),pg_temp.h('good-'||n))::text)=100 from generate_series(1,100)n),'100 correct passwords on one network all pass');
select pg_temp.pass(not exists(select 1 from app_private.auth_attempt_buckets where key_hash in (select pg_temp.h('good-'||n) from generate_series(1,100)n) or key_hash=pg_temp.h('wifi')),'a correct password leaves nothing counted');
select pg_temp.pass((select bool_and(public.consume_auth_limits(pg_temp.h('bad'),pg_temp.h('guess'))) from generate_series(1,10)n) and not public.consume_auth_limits(pg_temp.h('bad'),pg_temp.h('guess')),'wrong passwords still stop at 10');
select public.consume_auth_limits(pg_temp.h('bad'),pg_temp.h('own'));select public.release_auth_attempt(pg_temp.h('bad'),pg_temp.h('own'));
select pg_temp.pass((select attempts from app_private.auth_attempt_buckets where key_hash=pg_temp.h('bad'))=11,'a correct password gives back only its own try');
select pg_temp.pass(not has_function_privilege('authenticated','public.consume_link_limits(text,text)','execute') and not has_function_privilege('anon','public.release_auth_attempt(text,text)','execute') and not has_function_privilege('anon','public.signup_matches()','execute') and not has_function_privilege('authenticated','public.mail_refused(boolean)','execute') and not has_function_privilege('authenticated','public.consume_new_link()','execute'),'the browser cannot call the limits, or the matches signed out');

-- 2. Who sees suggestions, and what they see.
select pg_temp.says('select pg_temp.found(103)','Not authorized','a group leader does not see them');
select pg_temp.says('select pg_temp.found(201)','Not authorized','the person signing up does not see them');
select pg_temp.pass(pg_temp.hint(201)->'matches'->0->>'id'=pg_temp.m(202)::text and pg_temp.hint(201)->'matches'->0->>'why'='close' and (pg_temp.hint(201)->'matches'->0->>'leads')::boolean,'a title and middle initial still match, and the leader is marked');
select pg_temp.pass(pg_temp.hint(201)->'matches' @> jsonb_build_array(jsonb_build_object('id',pg_temp.m(205),'why','first')),'the same first name is offered as a weaker match');
select pg_temp.pass(not (pg_temp.found(105)::text ~ pg_temp.m(206)::text),'a record whose login is in use is never offered');
select pg_temp.pass(pg_temp.hint(204)->'matches'->0->>'id'=pg_temp.m(203)::text and pg_temp.hint(204)->'matches'->0->>'why'='only-first','a record with only a first name matches past an accent');
select pg_temp.pass(pg_temp.hint(208)->'matches'->0->>'id'=pg_temp.m(207)::text and pg_temp.hint(208)->'matches'->0->>'why'='same','title, apostrophe and suffix are ignored');
select pg_temp.pass(pg_temp.found(105)::text !~ 'example\.invalid','no email is returned');

-- 3. Matching.
select pg_temp.says('select pg_temp.merge(202,201)','Only the owner can connect','pastoral staff cannot connect a login to a leader''s record');
create function pg_temp.owner(body jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(104);return public.member_merge_command(jsonb_build_object('requestId',gen_random_uuid(),'action','merge','keepId',pg_temp.m(202),'mergeId',pg_temp.m(201),'reason','Checked in person')||body);end $$;
select pg_temp.says('select pg_temp.owner(''{}'')','Check in person first: this record leads or manages','the owner is asked a second time');
select pg_temp.pass((pg_temp.hint(201)->'matches'->0->>'prepared')::boolean and (pg_temp.found(104)->>'owner')::boolean and not (pg_temp.found(105)->>'owner')::boolean,'the screen knows a sign-in is ready, and who the owner is');
select set_config('first.id',pg_temp.owner('{"checked":true}')->>'merge',true);
select pg_temp.pass((select auth_user_id from app_private.account_links where member_id=pg_temp.m(202))=pg_temp.u(201),'the sign-up''s login replaces the prepared one nobody used');
select pg_temp.pass(pg_temp.hint(201) is null and (select status from public.members where id=pg_temp.m(201))='inactive','the sign-up leaves the queue');
select pg_temp.pass(not exists(select 1 from app_private.audit_events where operation='member.merge' and after_state::text ~ '99999999'),'the audit holds no login id');
select pg_temp.send(jsonb_build_object('action','undo','mergeId',current_setting('first.id'),'reason','Two different people'));
select pg_temp.pass((select auth_user_id from app_private.account_links where member_id=pg_temp.m(202))=pg_temp.u(202) and (select auth_user_id from app_private.account_links where member_id=pg_temp.m(201))=pg_temp.u(201),'undo puts both logins back');
select pg_temp.says('select pg_temp.merge(206,201)','Both records have a login','a login in use is never replaced');
update app_private.role_assignments set ended_at=greatest(now(),appointed_at+interval '1 millisecond'),ended_by=pg_temp.m(104) where member_id=pg_temp.m(202);
savepoint grants;
insert into app_private.module_access_grants(member_id,module_id,permission,reason) select pg_temp.m(202),id,'manager','Fictional manager' from app_private.app_modules limit 1;
select pg_temp.says('select pg_temp.merge(202,201)','Only the owner can connect','a record that manages an app is protected like a leader''s');
rollback to grants;
select pg_temp.says('select pg_temp.merge(202,201)','already has a sign-in ready under another email','a prepared login is not replaced in one tap');
select set_config('first.zoe',pg_temp.merge(203,204)->>'merge',true);
select pg_temp.pass((select auth_user_id from app_private.account_links where member_id=pg_temp.m(203))=pg_temp.u(204) and (select status from public.members where id=pg_temp.m(203))='intake','a sign-up joins an Unassigned record a leader added');
select pg_temp.says('select pg_temp.merge(201,208)','Keep an active record','one sign-up is never merged into another');
rollback;
