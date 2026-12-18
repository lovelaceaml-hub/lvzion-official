-- Morning Prayer ready for 2027 (2026-12-18). Fictional members only; everything rolls back.
-- Seed: 101 Ava (A1), 102 Ben (A2), 103 Cara (B), 104 Devin (B1), 105 Eira, 106 Finn inactive, 107 Gina (A1),
-- 108 Hugo (B1), 109 Isla (A2). 116 Pia signs up and stays Unassigned. 900 is the verified owner.
begin;
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.owner() returns uuid language sql stable as $$select member_id from app_private.account_links where auth_user_id='99999999-9999-4999-8999-000000000900'$$;
create function pg_temp.login(n integer) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(n::text,12,'0'),true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','',true);end $$;
create function pg_temp.pass(value boolean,label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'MP PASS: %',label;end $$;
create function pg_temp.denied(statement text,expected text,label text) returns void language plpgsql as $$
declare state text;
begin
 begin execute statement;exception when others then get stacked diagnostics state=returned_sqlstate;end;
 if state is distinct from expected then raise exception 'FAIL: % expected % got %',label,expected,coalesce(state,'success');end if;
 raise notice 'MP PASS: %',label;
end $$;
create function pg_temp.sid() returns uuid language sql stable as $$select mpg_private.live_series()$$;
create function pg_temp.v() returns bigint language sql stable as $$select version from mpg_private.series where id=mpg_private.live_series()$$;
create function pg_temp.home(n integer) returns jsonb language plpgsql as $$
declare d date:=(now() at time zone 'America/Los_Angeles')::date;
begin perform pg_temp.login(n);return public.mpg_live_home(d,d+31);end $$;
create function pg_temp.caps(n integer) returns text[] language sql as $$select array(select jsonb_array_elements_text(pg_temp.home(n)->'capabilities') order by 1)$$;
-- Morning Prayer commands as a member, with the live version and a fresh request key.
create function pg_temp.cmd(n integer,action jsonb) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.mpg_live_command(pg_temp.v(),gen_random_uuid(),action);end $$;
create function pg_temp.meeting(n integer,action jsonb) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.mpg_meeting_settings(pg_temp.v(),gen_random_uuid(),action);end $$;
-- A gathering n days ahead at 7:00 to 7:30 AM Las Vegas time, written directly as fixture data.
create function pg_temp.gathering(days integer,verified boolean default true) returns uuid language plpgsql as $$
declare d date:=(now() at time zone 'America/Los_Angeles')::date+days;o uuid;
begin
 insert into mpg_private.occurrences(series_id,original_date,local_date,starts_at,ends_at,timezone,kind,schedule_verified,origin)
 values(pg_temp.sid(),d,d,(d+time '07:00') at time zone 'America/Los_Angeles',(d+time '07:30') at time zone 'America/Los_Angeles','America/Los_Angeles','gathering',verified,'app')
 returning id into o;return o;
end $$;

-- Fictional accounts for the seeded members, and one Unassigned signup.
insert into public.members(id,display_name,status) values(pg_temp.m(116),'Pia Example','intake');
insert into app_private.self_service_enrollments(member_id) values(pg_temp.m(116));
insert into auth.users(id,email,email_confirmed_at)
 select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,116)n where n<=109 or n=116;
insert into auth.sessions(id,user_id,created_at)
 select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,116)n where n<=109 or n=116;
insert into app_private.account_links(member_id,auth_user_id,username)
 select pg_temp.m(n),('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp_'||n from generate_series(101,116)n where n<=109 or n=116;
update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
insert into mpg_private.series(module_id,name,enabled,timezone)
 select id,'Fictional Morning Prayer',true,'America/Los_Angeles' from app_private.app_modules where module_key='work-mission-prayer'
 and not exists(select 1 from mpg_private.series);
update mpg_private.series set enabled=true;

-- ============================================================================ 1. Members get Join and Materials
select pg_temp.pass(pg_temp.caps(107)=array['join_gathering','view_materials','view_schedule','volunteer_host'],'a placed member with no grant row gets view, join, read and may ask to host');
select pg_temp.pass((select count(*)=0 from mpg_private.grants where member_id=pg_temp.m(107)),'that member still has no grant rows');
select pg_temp.pass(cardinality(pg_temp.caps(900))=8,'the owner gets all eight capabilities');
select pg_temp.pass(pg_temp.caps(116)=array['join_gathering','view_materials','view_schedule'],'an Unassigned signup gets view, join and read, and may not ask to host');
select pg_temp.logout();
select pg_temp.denied($q$select public.mpg_live_home(current_date,current_date+7)$q$,'42501','a signed-in role with no member session gets nothing');
set local role anon;
select pg_temp.denied($q$select public.mpg_live_home(current_date,current_date+7)$q$,'42501','a signed-out visitor gets nothing');
reset role;
-- ============================================================================ 2. One recurring Zoom link
create function pg_temp.soon(verified boolean default true,kind text default 'gathering') returns uuid language plpgsql as $$
declare o uuid;st timestamptz:=now()+interval '5 minutes';
begin
 insert into mpg_private.occurrences(series_id,original_date,local_date,starts_at,ends_at,timezone,kind,schedule_verified,origin)
 values(pg_temp.sid(),(st at time zone 'America/Los_Angeles')::date+0,(st at time zone 'America/Los_Angeles')::date,st,st+interval '30 minutes','America/Los_Angeles',kind,verified,'app')
 returning id into o;return o;
end $$;
-- Only one occurrence a day: each soon() call uses a fresh, far-off original date to stay unique.
create function pg_temp.soon_on(days integer,verified boolean default true,kind text default 'gathering') returns uuid language plpgsql as $$
declare o uuid;st timestamptz:=now()+interval '5 minutes';
begin
 insert into mpg_private.occurrences(series_id,original_date,local_date,starts_at,ends_at,timezone,kind,schedule_verified,origin)
 values(pg_temp.sid(),(st at time zone 'America/Los_Angeles')::date+days,(st at time zone 'America/Los_Angeles')::date+days,st+days*interval '1 day',st+days*interval '1 day'+interval '30 minutes','America/Los_Angeles',kind,verified,'app')
 returning id into o;return o;
end $$;
create function pg_temp.ready(n integer,o uuid) returns boolean language plpgsql as $$begin perform pg_temp.login(n);return public.mpg_join_ready(o);end $$;
create function pg_temp.join(n integer,o uuid) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.mpg_live_join(o);end $$;
create table pg_temp.ids(name text primary key,id uuid);
insert into pg_temp.ids values('today',pg_temp.soon()),('later',pg_temp.soon_on(3)),('unverified',pg_temp.soon_on(4,false)),('appday',pg_temp.soon_on(5,true,'app_day')),('cancelled',pg_temp.soon_on(6,true,'cancelled'));
create function pg_temp.o(name text) returns uuid language sql stable as $$select id from pg_temp.ids where ids.name=$1$$;
select pg_temp.meeting(900,'{"type":"set_window","windowMinutes":30}');
select pg_temp.pass(not pg_temp.ready(107,pg_temp.o('today')),'with no link set, a gathering cannot be joined');
select pg_temp.denied($q$select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://evilzoom.us/j/12345678901?pwd=abc.1"}')$q$,'22023','a look-alike host is refused');
select pg_temp.denied($q$select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://us02web.zoom.us.example.com/j/12345678901"}')$q$,'22023','a host that only starts with zoom.us is refused');
select pg_temp.denied($q$select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://us02web.zoom.us/j/12345678901?pwd=abc&uname=x"}')$q$,'22023','extra parameters are refused');
select pg_temp.denied($q$select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://us02web.zoom.us/w/12345678901?pwd=abc"}')$q$,'22023','another path is refused');
select pg_temp.denied($q$select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"http://us02web.zoom.us/j/12345678901"}')$q$,'22023','plain http is refused');
select pg_temp.denied($q$select pg_temp.meeting(107,'{"type":"set_series_meeting","url":"https://us02web.zoom.us/j/12345678901?pwd=Fict10nal.1"}')$q$,'42501','a member cannot set the link');
select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://us02web.zoom.us/j/12345678901?pwd=Fict10nal.1"}');
select pg_temp.pass(pg_temp.ready(107,pg_temp.o('today')),'a dotted passcode is accepted and a member can join inside the window');
select pg_temp.pass(pg_temp.join(107,pg_temp.o('today'))->>'joinUrl'='https://us02web.zoom.us/j/12345678901?pwd=Fict10nal.1','the member receives the recurring link');
select pg_temp.pass(not pg_temp.ready(107,pg_temp.o('later')),'a later date is not joinable outside its window');
select pg_temp.denied($q$select pg_temp.join(107,pg_temp.o('later'))$q$,'42501','joining outside the window is refused');
select pg_temp.denied($q$select pg_temp.join(107,pg_temp.o('unverified'))$q$,'42501','an unconfirmed date never joins');
select pg_temp.denied($q$select pg_temp.join(107,pg_temp.o('appday'))$q$,'42501','a Pray Daily day never joins');
select pg_temp.denied($q$select pg_temp.join(107,pg_temp.o('cancelled'))$q$,'42501','a cancelled date never joins');
select pg_temp.pass(position('Fict10nal' in pg_temp.home(900)::text)=0 and position('Fict10nal' in pg_temp.home(107)::text)=0,'the link is never in page data, for the owner or a member');
select pg_temp.pass((pg_temp.home(900)->'seriesMeeting'->>'set')::boolean and pg_temp.home(107)->'seriesMeeting'='null'::jsonb,'managers see that the link is set, members do not');
select pg_temp.pass((select count(*)=0 from mpg_private.command_receipts where result::text like '%Fict10nal%') and (select count(*)=0 from mpg_private.audit_events where action::text like '%Fict10nal%'),'the link is never in receipts or audit');
select pg_temp.meeting(900,jsonb_build_object('type','revoke_meeting','occurrenceId',pg_temp.o('today')));
select pg_temp.pass(not pg_temp.ready(107,pg_temp.o('today')),'stopping one date takes effect at once, even with the recurring link set');
select pg_temp.meeting(900,jsonb_build_object('type','restore_meeting','occurrenceId',pg_temp.o('today')));
select pg_temp.pass(pg_temp.ready(107,pg_temp.o('today')),'that date goes back to the recurring link');
select pg_temp.meeting(900,jsonb_build_object('type','configure_meeting','occurrenceId',pg_temp.o('today'),'url','https://zoom.us/j/98765432101?pwd=Other.2'));
select pg_temp.pass(pg_temp.join(107,pg_temp.o('today'))->>'joinUrl'='https://zoom.us/j/98765432101?pwd=Other.2','a date with its own link uses it');
select pg_temp.meeting(900,'{"type":"stop_series_meeting"}');
select pg_temp.pass(pg_temp.ready(107,pg_temp.o('today')) and not exists(select 1 from mpg_private.series where meeting_set_at is not null),'stopping the recurring link leaves a date with its own link');
select pg_temp.meeting(900,jsonb_build_object('type','restore_meeting','occurrenceId',pg_temp.o('today')));
select pg_temp.pass(not pg_temp.ready(107,pg_temp.o('today')),'with the recurring link stopped, nothing can be joined');
select pg_temp.meeting(900,'{"type":"set_series_meeting","url":"https://us02web.zoom.us/j/12345678901?pwd=Fict10nal.1"}');
update mpg_private.series set join_window_minutes=null;
select pg_temp.pass(not pg_temp.ready(107,pg_temp.o('today')),'without a joining window nothing can be joined');
update mpg_private.series set join_window_minutes=30;
select pg_temp.pass((select count(*)=1 from vault.decrypted_secrets where decrypted_secret like '%Fict10nal%'),'saving the recurring link again reuses one Vault secret');
-- ============================================================================ 3. Hosting rules
create function pg_temp.host(n integer) returns text language plpgsql as $$
declare d date:=(now() at time zone 'America/Los_Angeles')::date;
begin perform pg_temp.login(n);
 return (select string_agg(e->>'date'||'='||(e->>'host'),',' order by e->>'date') from jsonb_array_elements(public.mpg_live_home(d,d+40)->'occurrences') e where e->>'kind'='gathering' and (e->>'date')::date>=d+20);
end $$;
create function pg_temp.hosting(n integer,action jsonb) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.mpg_hosting_command(pg_temp.v(),gen_random_uuid(),action);end $$;
insert into pg_temp.ids values('h1',pg_temp.gathering(20)),('h2',pg_temp.gathering(21)),('h3',pg_temp.gathering(22)),('h4',pg_temp.gathering(23)),('h5',pg_temp.gathering(24));
-- 107 Gina asks; 105 Eira is a reviewer with a grant; the owner approves.
insert into mpg_private.grants(series_id,member_id,capability,reason) values(pg_temp.sid(),pg_temp.m(105),'review_requests','Fictional reviewer grant'),(pg_temp.sid(),pg_temp.m(105),'manage_schedule','Fictional coordinator grant');
update mpg_private.grants set granted_at=now()-interval '1 minute' where member_id=pg_temp.m(105);
insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
 select pg_temp.m(105),id,'manager','Fictional coordinator',now()-interval '1 minute' from app_private.app_modules where module_key='work-mission-prayer';
select pg_temp.cmd(107,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array(pg_temp.o('h1'))));
select pg_temp.pass((select count(*)=1 from mpg_private.host_requests where member_id=pg_temp.m(107) and status='pending'),'a placed member with no grant or approval step may ask to host');
select pg_temp.denied($q$select pg_temp.cmd(116,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array(pg_temp.o('h2'))))$q$,'42501','an Unassigned member may not ask to host');
select pg_temp.denied($q$select pg_temp.cmd(107,jsonb_build_object('type','review','requestId',(select id from mpg_private.host_requests where member_id=pg_temp.m(107)),'decision','approve'))$q$,'42501','nobody approves their own request');
select pg_temp.cmd(105,jsonb_build_object('type','review','requestId',(select id from mpg_private.host_requests where member_id=pg_temp.m(107)),'decision','approve'));
select pg_temp.pass((select host_id=pg_temp.m(107) from mpg_private.occurrences where id=pg_temp.o('h1')),'a coordinator approves it');
select pg_temp.cmd(107,jsonb_build_object('type','request_change','occurrenceId',pg_temp.o('h1'),'note','Fictional reason'));
select pg_temp.pass((select n.note='Fictional reason' from mpg_private.host_requests r join mpg_private.request_notes n on n.request_id=r.id where r.member_id=pg_temp.m(107) and r.kind='change'),'a change request keeps its optional reason');
select pg_temp.pass(position('Gina Example' in pg_temp.host(108))>0,'a member of another group sees the host name');
select pg_temp.hosting(105,jsonb_build_object('type','pause_host','memberId',pg_temp.m(108)));
select pg_temp.denied($q$select pg_temp.cmd(108,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array(pg_temp.o('h2'))))$q$,'42501','a paused member may not ask to host');
select pg_temp.pass(not ('volunteer_host'=any(pg_temp.caps(108))),'a paused member does not see the volunteer option');
select pg_temp.denied($q$select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h2'),'memberId',pg_temp.m(108)))$q$,'42501','a paused member cannot be assigned');
select pg_temp.hosting(105,jsonb_build_object('type','resume_host','memberId',pg_temp.m(108)));
select pg_temp.pass('volunteer_host'=any(pg_temp.caps(108)),'resuming gives the option back');
select pg_temp.denied($q$select pg_temp.hosting(107,jsonb_build_object('type','pause_host','memberId',pg_temp.m(108)))$q$,'42501','a member cannot pause anyone');
select pg_temp.denied($q$select pg_temp.hosting(105,jsonb_build_object('type','pause_host','memberId',pg_temp.owner()))$q$,'42501','nobody pauses the owner');
select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h2'),'memberId',pg_temp.owner()));
select pg_temp.pass((select host_id=pg_temp.owner() from mpg_private.occurrences where id=pg_temp.o('h2')),'the owner can be assigned to host');
select pg_temp.cmd(900,jsonb_build_object('type','confirm_host','occurrenceId',pg_temp.o('h2')));
select pg_temp.pass((select host_confirmed from mpg_private.occurrences where id=pg_temp.o('h2')),'and confirms it himself');
-- 102 Ben has no working sign-in.
update app_private.account_links set enabled=false where member_id=pg_temp.m(102);
select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h3'),'memberId',pg_temp.m(102)));
select pg_temp.pass((select host_id=pg_temp.m(102) and host_confirmed from mpg_private.occurrences where id=pg_temp.o('h3')),'an active member with no login can be assigned, and the assignment stands for them');
select pg_temp.denied($q$select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h4'),'memberId',pg_temp.m(106)))$q$,'42501','an inactive member cannot be assigned');
select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h4'),'hostName','  Fictional   Guest  '));
select pg_temp.pass((select host_label='Fictional Guest' and host_id is null from mpg_private.occurrences where id=pg_temp.o('h4')),'a name only can be the host');
select pg_temp.pass(position('Fictional Guest' in pg_temp.host(107))>0,'members see the name-only host');
select pg_temp.denied($q$select pg_temp.cmd(108,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array(pg_temp.o('h4'))))$q$,'40001','a date with a name-only host is not open');
select pg_temp.denied($q$select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h5'),'memberId',pg_temp.m(108),'hostName','Fictional Guest'))$q$,'22023','a member and a name together are refused');
select pg_temp.denied($q$select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('h5'),'hostName',repeat('x',61)))$q$,'22023','a name over 60 characters is refused');
select pg_temp.cmd(105,jsonb_build_object('type','schedule','occurrenceId',pg_temp.o('h4'),'mode','app_day'));
select pg_temp.pass((select host_label is null and kind='app_day' from mpg_private.occurrences where id=pg_temp.o('h4')),'the name goes when the date stops being a gathering');
select pg_temp.cmd(105,jsonb_build_object('type','unassign','occurrenceId',pg_temp.o('h3')));
select pg_temp.pass((select host_id is null from mpg_private.occurrences where id=pg_temp.o('h3')),'a coordinator can make a date open again');
select pg_temp.pass((select count(*)>=2 from jsonb_array_elements(pg_temp.home(107)->'openDates')),'open dates for this month and next are listed for members');
select pg_temp.pass(jsonb_array_length(pg_temp.home(107)->'eligibleHosts')=0 and jsonb_array_length(pg_temp.home(105)->'eligibleHosts')>=8,'only coordinators see who can host');
-- Moving a date keeps the confirmation of a name-only host and of a host who cannot sign in (neither can reconfirm).
insert into pg_temp.ids values('mv1',pg_temp.gathering(45)),('mv2',pg_temp.gathering(47));
select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('mv1'),'hostName','Fictional Guest'));
select pg_temp.cmd(105,jsonb_build_object('type','assign','occurrenceId',pg_temp.o('mv2'),'memberId',pg_temp.m(102)));
select pg_temp.cmd(105,jsonb_build_object('type','schedule','occurrenceId',pg_temp.o('mv1'),'mode','move',
 'startsAt',to_char((((now() at time zone 'America/Los_Angeles')::date+46)+time '07:00') at time zone 'America/Los_Angeles','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'endsAt',to_char((((now() at time zone 'America/Los_Angeles')::date+46)+time '07:30') at time zone 'America/Los_Angeles','YYYY-MM-DD"T"HH24:MI:SS"Z"')));
select pg_temp.cmd(105,jsonb_build_object('type','schedule','occurrenceId',pg_temp.o('mv2'),'mode','move',
 'startsAt',to_char((((now() at time zone 'America/Los_Angeles')::date+48)+time '07:00') at time zone 'America/Los_Angeles','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'endsAt',to_char((((now() at time zone 'America/Los_Angeles')::date+48)+time '07:30') at time zone 'America/Los_Angeles','YYYY-MM-DD"T"HH24:MI:SS"Z"')));
select pg_temp.pass((select bool_and(host_confirmed) from mpg_private.occurrences where id in (pg_temp.o('mv1'),pg_temp.o('mv2'))),'a moved date keeps a name-only host and a host without sign-in confirmed');
-- A pending request for a date next month shows in Me and in review even while this month is open.
insert into pg_temp.ids values('far',pg_temp.gathering(50));
select pg_temp.cmd(107,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array(pg_temp.o('far'))));
select pg_temp.pass(exists(select 1 from jsonb_array_elements(pg_temp.home(107)->'requests') e where (e->>'occurrenceId')::uuid=pg_temp.o('far') and (e->>'isMine')::boolean),'a member sees their pending request for a date beyond the month shown');
select pg_temp.pass(exists(select 1 from jsonb_array_elements(pg_temp.home(105)->'requests') e where (e->>'occurrenceId')::uuid=pg_temp.o('far')),'a coordinator sees it too');
-- ============================================================================ 4. Event, reading and PWP week
create function pg_temp.details(n integer,action jsonb) returns jsonb language plpgsql as $$
begin perform pg_temp.login(n);return public.mpg_details_command(pg_temp.v(),gen_random_uuid(),action);end $$;
create function pg_temp.d(o uuid,event text,ref text,title text,url text) returns jsonb language sql as $$
 select jsonb_build_object('type','date_details','occurrenceId',o,'eventLabel',event,'readingRef',ref,'readingTitle',title,'readingUrl',url)$$;
insert into pg_temp.ids values('d1',pg_temp.gathering(30));
select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'Fictional Day','Fictional Book 1 (1-3)','Fictional chapter title','https://watv.org/bible_word/fictional/'));
select pg_temp.pass((select e->>'eventLabel'='Fictional Day' and e->>'readingUrl'='https://watv.org/bible_word/fictional/' and e->>'readingRef'='Fictional Book 1 (1-3)'
 from jsonb_array_elements(pg_temp.home(107)->'occurrences') e where (e->>'id')::uuid=pg_temp.o('d1')),'a member sees the event label and reading link');
select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'','Fictional Book 2','','https://english.watv.org/fictional'));
select pg_temp.pass((select event_label is null and reading_title is null and reading_url='https://english.watv.org/fictional' from mpg_private.occurrences where id=pg_temp.o('d1')),'empty values clear a field; a watv.org subdomain is accepted');
select pg_temp.denied($q$select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'','','','https://watv.org.example.com/x'))$q$,'22023','a look-alike reading host is refused');
select pg_temp.denied($q$select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'','','','http://watv.org/x'))$q$,'22023','a plain http reading link is refused');
select pg_temp.denied($q$select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'','','','javascript:alert(1)//watv.org'))$q$,'22023','a script link is refused');
select pg_temp.denied($q$select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),repeat('x',81),'','',''))$q$,'22023','an event label over 80 characters is refused');
select pg_temp.denied($q$select pg_temp.details(105,pg_temp.d(pg_temp.o('d1'),'','',repeat('x',121),''))$q$,'22023','a chapter title over 120 characters is refused');
select pg_temp.denied($q$select pg_temp.details(107,pg_temp.d(pg_temp.o('d1'),'Fictional','','',''))$q$,'42501','a member cannot change date details');
select pg_temp.pass((select revision=1 from mpg_private.occurrences where id=pg_temp.o('d1')),'details do not change the date revision, so hosting requests stay valid');
-- PWP week dates: the owner drafts and publishes a fictional PWP week, then sets its days.
select pg_temp.login(900);
select public.mpg_live_setup(pg_temp.v(),gen_random_uuid(),'{"type":"create_material","key":"pwp-2027-01-week-1","kind":"pwp","sourceChecked":true,"body":{"title":"Fictional theme","summary":"Fictional quote","items":["Fictional weekly one","Fictional weekly two","Fictional monthly activity"],"sourceLabel":"Fictional PWP card"}}');
select public.mpg_live_command(pg_temp.v(),gen_random_uuid(),jsonb_build_object('type','material_publish','materialId',(select v.id from mpg_private.material_versions v join mpg_private.materials m on m.id=v.material_id where m.material_key='pwp-2027-01-week-1')));
select pg_temp.details(900,'{"type":"pwp_dates","key":"pwp-2027-01-week-1","startsOn":"2026-12-28","endsOn":"2027-01-09"}');
select pg_temp.pass((select e->>'startsOn'='2026-12-28' and e->>'endsOn'='2027-01-09' from jsonb_array_elements(pg_temp.home(107)->'materials') e where e->>'key'='pwp-2027-01-week-1'),'members see the PWP week dates across the year end');
select pg_temp.denied($q$select pg_temp.details(900,'{"type":"pwp_dates","key":"pwp-2027-01-week-1","startsOn":"2027-01-09","endsOn":"2027-01-01"}')$q$,'22023','an end before the start is refused');
select pg_temp.denied($q$select pg_temp.details(900,'{"type":"pwp_dates","key":"pwp-2027-01-week-1","startsOn":"2027-01-01","endsOn":"2027-01-30"}')$q$,'22023','a PWP week longer than two weeks is refused');
select pg_temp.denied($q$select pg_temp.details(105,'{"type":"pwp_dates","key":"pwp-2027-01-week-1","startsOn":"2027-01-01","endsOn":"2027-01-07"}')$q$,'42501','a coordinator without the editing permission cannot change PWP dates');
-- ============================================================================ 5. Yearly import with a review step
create function pg_temp.day(days integer) returns text language sql stable as $$select to_char((now() at time zone 'America/Los_Angeles')::date+days,'YYYY-MM-DD')$$;
create function pg_temp.r(days integer,host jsonb,event text default '',url text default '') returns jsonb language sql stable as $$
 select jsonb_build_object('date',pg_temp.day(days),'host',host,'eventLabel',event,'readingRef','Fictional Book 1','readingTitle','Fictional title','readingUrl',url)$$;
create function pg_temp.nm(name text) returns jsonb language sql immutable as $$select jsonb_build_object('kind','name','name',name)$$;
create function pg_temp.preview(n integer,rows jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.mpg_import_preview(rows);end $$;
-- Saves send back the review keys of a fresh review, as the app does; pg_temp.imp_raw sends the action as given.
create function pg_temp.imp_raw(n integer,action jsonb) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.mpg_import_command(pg_temp.v(),gen_random_uuid(),action);end $$;
create function pg_temp.imp(n integer,action jsonb) returns jsonb language plpgsql as $$
begin
 if action->>'type'='schedule_import' and not action?'reviewed' then
  perform pg_temp.login(105);
  action:=action||jsonb_build_object('reviewed',(select jsonb_agg(e->'reviewKey' order by o) from jsonb_array_elements(public.mpg_import_preview(action->'rows')->'rows') with ordinality x(e,o)));
 end if;
 return pg_temp.imp_raw(n,action);
end $$;
create function pg_temp.row_of(plan jsonb,days integer) returns jsonb language sql stable as $$select e from jsonb_array_elements(plan->'rows') e where e->>'date'=pg_temp.day(days)$$;
create function pg_temp.occ(days integer) returns mpg_private.occurrences language sql stable as $$select * from mpg_private.occurrences where local_date=(now() at time zone 'America/Los_Angeles')::date+days$$;
insert into public.members(id,display_name,status) select pg_temp.m(n),'Zed Twin','active' from generate_series(117,118) n;
insert into pg_temp.ids values('gap',pg_temp.gathering(305));
create temporary table file as select jsonb_build_array(
 pg_temp.r(300,pg_temp.nm('B.  ava   EXAMPLE'),'Fictional Feast','https://watv.org/fictional/'),
 pg_temp.r(301,'{"kind":"open"}'),pg_temp.r(302,'{"kind":"app_day"}'),
 pg_temp.r(303,pg_temp.nm('Outside Visitor')),pg_temp.r(304,pg_temp.nm('Zed Twin')),
 pg_temp.r(306,pg_temp.nm('Ben Example')),pg_temp.r(-400,'{"kind":"open"}')) rows;
create temporary table pv as select pg_temp.preview(105,(select rows from file)) p;
select pg_temp.pass((select bool_and(e->>'status'='new') and count(*)=7 from pv,jsonb_array_elements(p->'rows') e),'the review lists every row as new and saves nothing');
select pg_temp.pass((select pg_temp.row_of(p,300)->>'hostId'=pg_temp.m(101)::text and pg_temp.row_of(p,300)->>'hostName'='Ava Example' from pv),'a host name matches a member, ignoring a one-letter title, spacing and case');
select pg_temp.pass((select pg_temp.row_of(p,303)->>'match'='name' and pg_temp.row_of(p,304)->>'match'='ambiguous' and pg_temp.row_of(p,304)->>'hostId' is null from pv),'an unknown name stays a name only; two members with one name are never guessed');
select pg_temp.pass((select pg_temp.row_of(p,302)->>'kind'='app_day' and pg_temp.row_of(p,301)->>'hostName' is null from pv),'PRAY DAILY APP becomes an app day and VOLUNTEER an open date');
select pg_temp.pass((select (pg_temp.row_of(p,306)->>'hostConfirmed')::boolean and not (pg_temp.row_of(p,300)->>'hostConfirmed')::boolean from pv),'a host who cannot sign in counts as confirmed; one who can still confirms');
select pg_temp.pass((select (pg_temp.row_of(p,303)->>'hostConfirmed')::boolean and (pg_temp.row_of(p,304)->>'hostConfirmed')::boolean from pv),'a name-only host counts as confirmed, since nobody could confirm it');
select pg_temp.pass((select p->'missing' @> to_jsonb(array[pg_temp.day(305)]) from pv),'a date in the app that the file leaves out is listed, not deleted');
select pg_temp.pass(not exists(select 1 from mpg_private.occurrences where local_date=(now() at time zone 'America/Los_Angeles')::date+300),'the review writes nothing');
select pg_temp.denied($q$select pg_temp.preview(107,(select rows from file))$q$,'42501','a member cannot review an import');
select pg_temp.denied($q$select pg_temp.preview(105,jsonb_build_array(pg_temp.r(310,'{"kind":"open"}','','https://watv.org.example.com/x')))$q$,'22023','a look-alike reading link stops the file');
select pg_temp.denied($q$select pg_temp.preview(105,jsonb_build_array(pg_temp.r(310,'{"kind":"open"}'),pg_temp.r(310,'{"kind":"open"}')))$q$,'22023','a date listed twice stops the file');
select pg_temp.denied($q$select pg_temp.preview(105,'[{"date":"2027-02-29","host":{"kind":"open"},"eventLabel":"","readingRef":"","readingTitle":"","readingUrl":""}]')$q$,'22023','a day that does not exist (February 29, 2027) stops the file');
select pg_temp.pass((select pg_temp.preview(105,'[{"date":"2028-02-29","host":{"kind":"open"},"eventLabel":"","readingRef":"","readingTitle":"","readingUrl":""}]')->'rows'->0->>'status'='new'),'a real leap day is accepted');
select pg_temp.denied($q$select pg_temp.preview(105,'[{"date":"2027-01-04","host":{"kind":"boss"},"eventLabel":"","readingRef":"","readingTitle":"","readingUrl":""}]')$q$,'22023','an unknown host kind stops the file');
select pg_temp.denied($q$select pg_temp.imp(105,jsonb_build_object('type','schedule_import','rows',(select rows from file),'checked',false))$q$,'22023','saving needs the box ticked that the file matches the official schedule');
select pg_temp.denied($q$select pg_temp.imp(107,jsonb_build_object('type','schedule_import','rows',(select rows from file),'checked',true))$q$,'42501','a member cannot import');
select pg_temp.pass((select (x->>'added')::int=7 from (select pg_temp.imp(105,jsonb_build_object('type','schedule_import','rows',(select rows from file),'checked',true)) x) t),'the reviewed file adds every date');
select pg_temp.pass((select o.host_id=pg_temp.m(101) and o.schedule_verified and o.origin='reference' and o.event_label='Fictional Feast' and o.reading_url='https://watv.org/fictional/'
 and (o.starts_at at time zone 'America/Los_Angeles')::time='07:00' from pg_temp.occ(300) o),'imported dates are confirmed, at 7:00 AM Las Vegas time, with their event and reading');
select pg_temp.pass((select o.host_label='Outside Visitor' and o.host_id is null from pg_temp.occ(303) o) and (select o.host_label='Zed Twin' from pg_temp.occ(304) o)
 and (select o.kind='app_day' from pg_temp.occ(302) o) and exists(select 1 from mpg_private.occurrences where local_date=(now() at time zone 'America/Los_Angeles')::date-400),'name-only hosts, app days and past dates are saved');
select pg_temp.pass((select x->>'added'='0' and x->>'updated'='0' and x->>'unchanged'='7' from (select pg_temp.imp(105,jsonb_build_object('type','schedule_import','rows',(select rows from file),'checked',true)) x) t)
 and (select revision=1 from pg_temp.occ(300)),'importing the same file again changes nothing');
-- A date changed in the app is kept and listed; a date only the import touched is updated.
select pg_temp.details(105,pg_temp.d((select id from pg_temp.occ(301)),'Changed in the app','','',''));
update file set rows=jsonb_set(jsonb_set(rows,'{1,eventLabel}','"From the file"'),'{3,host}',pg_temp.nm('Other Visitor'));
select pg_temp.pass((select x->'kept'=to_jsonb(array[pg_temp.day(301)]) and x->>'updated'='1' from (select pg_temp.imp(105,jsonb_build_object('type','schedule_import','rows',(select rows from file),'checked',true)) x) t),'a date changed in the app is kept and listed; an imported date is updated');
select pg_temp.pass((select event_label='Changed in the app' from pg_temp.occ(301)) and (select host_label='Other Visitor' and revision=2 from pg_temp.occ(303)),'the app change stands and the update bumps the date revision');
-- A gathering moved in the app is not added again at its first date when the file is imported again.
select pg_temp.pass((select pg_temp.row_of(pg_temp.preview(105,jsonb_build_array(pg_temp.r(45,pg_temp.nm('Fictional Guest')))),45)->>'status'='conflict'
 and pg_temp.row_of(pg_temp.preview(105,jsonb_build_array(pg_temp.r(45,pg_temp.nm('Fictional Guest')))),45)->>'movedTo'=pg_temp.day(46)),'a date moved in the app is kept, with where it moved');
select pg_temp.pass((select x->'kept'=to_jsonb(array[pg_temp.day(45)]) and x->>'added'='0' from (select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(45,pg_temp.nm('Fictional Guest'))))) x) t)
 and not exists(select 1 from mpg_private.occurrences where local_date=(now() at time zone 'America/Los_Angeles')::date+45),'importing does not bring a moved date back');
-- Re-importing: an event change keeps a pending hosting request; a new host supersedes it.
select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(52,'{"kind":"open"}'))));
select pg_temp.cmd(107,jsonb_build_object('type','volunteer','occurrenceIds',jsonb_build_array((select id from pg_temp.occ(52)))));
select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(52,'{"kind":"open"}','New event'))));
select pg_temp.pass((select o.revision=1 and o.event_label='New event' from pg_temp.occ(52) o)
 and exists(select 1 from mpg_private.host_requests q where q.occurrence_id=(select id from pg_temp.occ(52)) and q.status='pending'),'an event change keeps the date revision and the pending request');
select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(52,pg_temp.nm('Outside Visitor'),'New event'))));
select pg_temp.pass((select o.revision=2 from pg_temp.occ(52) o)
 and exists(select 1 from mpg_private.host_requests q where q.occurrence_id=(select id from pg_temp.occ(52)) and q.status='superseded')
 and not exists(select 1 from mpg_private.host_requests q where q.occurrence_id=(select id from pg_temp.occ(52)) and q.status='pending'),'a new host from the file supersedes the pending request');
-- Members changing between review and save: the save stops and asks for a new review.
create temporary table rv as select pg_temp.preview(105,jsonb_build_array(pg_temp.r(53,pg_temp.nm('Solo Reviewed')))) p;
insert into public.members(id,display_name,status) values(pg_temp.m(119),'Solo Reviewed','active');
select pg_temp.denied($q$select pg_temp.imp_raw(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(53,pg_temp.nm('Solo Reviewed'))),
 'reviewed',(select jsonb_agg(e->'reviewKey') from rv,jsonb_array_elements(p->'rows') e)))$q$,'40001','a name that matches a different member than at review stops the save');
select pg_temp.denied($q$select pg_temp.imp_raw(105,jsonb_build_object('type','schedule_import','checked',true,'rows',jsonb_build_array(pg_temp.r(54,'{"kind":"open"}'))))$q$,'40001','a save without the review keys stops');
-- Safety stop: one part that would take the host off 30 dates is refused.
select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',(select jsonb_agg(pg_temp.r(n,pg_temp.nm('Ava Example'))) from generate_series(320,349) n)));
select pg_temp.denied($q$select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',(select jsonb_agg(pg_temp.r(n,'{"kind":"open"}')) from generate_series(320,349) n)))$q$,'22023','a part that would take the host off 30 dates stops');
select pg_temp.pass((select count(*)=30 from mpg_private.occurrences where host_id=pg_temp.m(101) and local_date between (now() at time zone 'America/Los_Angeles')::date+320 and (now() at time zone 'America/Los_Angeles')::date+349),'after the stop every host is still there');
select pg_temp.denied($q$select pg_temp.imp(105,jsonb_build_object('type','schedule_import','checked',true,'rows',(select jsonb_agg(pg_temp.r(n,'{"kind":"open"}')) from generate_series(400,462) n)))$q$,'22023','one part holds at most 62 dates');
-- PWP weeks: checked drafts with their days, then one publish step.
create temporary table pwp as select jsonb_build_array(
 jsonb_build_object('key','pwp-2031-01-week-1','startsOn','2030-12-29','endsOn','2031-01-04','body',jsonb_build_object('title','Fictional theme','summary','Fictional quote','items',jsonb_build_array('Fictional weekly one','Fictional weekly two','Fictional monthly activity'),'sourceLabel','Monthly PWP card')),
 jsonb_build_object('key','pwp-2031-01-week-2','startsOn','2031-01-05','endsOn','2031-01-11','body',jsonb_build_object('title','Fictional theme','summary','Fictional quote','items',jsonb_build_array('Fictional weekly three','Fictional weekly four','Fictional monthly activity'),'sourceLabel','Monthly PWP card'))) weeks;
select pg_temp.denied($q$select pg_temp.imp(105,jsonb_build_object('type','pwp_import','weeks',(select weeks from pwp),'checked',true))$q$,'42501','a coordinator without the editing permission cannot import PWP');
select pg_temp.pass((select x->>'added'='2' from (select pg_temp.imp(900,jsonb_build_object('type','pwp_import','weeks',(select weeks from pwp),'checked',true)) x) t),'PWP weeks are saved as checked drafts');
select pg_temp.pass((select x->>'unchanged'='2' from (select pg_temp.imp(900,jsonb_build_object('type','pwp_import','weeks',(select weeks from pwp),'checked',true)) x) t),'importing the same PWP weeks again changes nothing');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.home(107)->'materials') e where e->>'key'='pwp-2031-01-week-1'),'members do not see PWP drafts');
select pg_temp.pass((select (x->>'published')::int>=2 from (select pg_temp.imp(900,'{"type":"publish_checked"}') x) t),'one step publishes every checked draft');
select pg_temp.pass((select e->>'startsOn'='2030-12-29' from jsonb_array_elements(pg_temp.home(107)->'materials') e where e->>'key'='pwp-2031-01-week-1'),'members see the published week with its days');
select pg_temp.denied($q$select pg_temp.imp(900,jsonb_build_object('type','pwp_import','checked',true,'weeks',jsonb_build_array(jsonb_build_object('key','pwp-2031-02-week-1','startsOn','2031-02-01','endsOn','2031-02-07','body',jsonb_build_object('title','x','summary','see https://example.com','items',jsonb_build_array('x'),'sourceLabel','x')))))$q$,'22023','a PWP body with a web address is refused');
-- ============================================================================ end
rollback;
