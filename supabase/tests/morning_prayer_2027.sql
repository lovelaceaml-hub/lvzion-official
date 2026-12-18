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
select pg_temp.pass(pg_temp.caps(107)=array['join_gathering','view_materials','view_schedule'],'a member with no grant row gets exactly view, join and read');
select pg_temp.pass((select count(*)=0 from mpg_private.grants where member_id=pg_temp.m(107)),'that member still has no grant rows');
select pg_temp.pass(cardinality(pg_temp.caps(900))=8,'the owner gets all eight capabilities');
select pg_temp.pass(pg_temp.caps(116)=array['join_gathering','view_materials','view_schedule'],'an Unassigned signup gets the member view too');
select pg_temp.logout();
select pg_temp.denied($q$select public.mpg_live_home(current_date,current_date+7)$q$,'42501','a signed-in role with no member session gets nothing');
set local role anon;
select pg_temp.denied($q$select public.mpg_live_home(current_date,current_date+7)$q$,'42501','a signed-out visitor gets nothing');
reset role;
-- ============================================================================ end
rollback;
