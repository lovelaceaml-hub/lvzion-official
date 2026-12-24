-- Who has not signed in yet, per leader. Fictional people only; every write rolls back. Seed people: 101 leads unit A1,
-- 103 leads group B, 105 is pastoral staff, 106 is inactive, 107 and 108 have no role.
begin;
create function pg_temp.m(n integer) returns uuid language sql immutable as $$select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.u(n integer) returns uuid language sql immutable as $$select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid$$;
-- 301 (group B, no login), 302 (group B, prepared login nobody used), 303 (group B, signed in), 304 (group A without a unit),
-- 305 (Unassigned), 306 (inactive, group B), 307 (unit A1), 308 (the made-up test member, below).
insert into public.members(id,display_name,status) select pg_temp.m(n),'Waiting Example '||n,case n when 305 then 'intake' when 306 then 'inactive' else 'active' end from generate_series(301,307)n;
insert into public.member_placements(member_id,group_id,unit_id,started_at)
 select pg_temp.m(n),'22222222-2222-4222-8222-000000000002',null,now()-interval '1 day' from unnest(array[301,302,303,306])n;
insert into public.member_placements(member_id,group_id,unit_id,started_at)
 select pg_temp.m(304),u.group_id,null,now()-interval '1 day' from public.church_units u where u.id='33333333-3333-4333-8333-000000000001';
insert into public.member_placements(member_id,group_id,unit_id,started_at)
 select pg_temp.m(307),u.group_id,u.id,now()-interval '1 day' from public.church_units u where u.id='33333333-3333-4333-8333-000000000001';
insert into public.church_groups(id,age_category_id,name,is_active,is_test) select '22222222-2222-4222-8222-000000000308',age_category_id,'Test group',false,true from public.church_groups where id='22222222-2222-4222-8222-000000000002';
insert into public.members(id,display_name,status) values(pg_temp.m(308),'Test member','test');
insert into public.member_placements(member_id,group_id,started_at) values(pg_temp.m(308),'22222222-2222-4222-8222-000000000308',now()-interval '1 day');
insert into auth.users(id,email,email_confirmed_at) select pg_temp.u(n),'waiting-'||n||'@example.invalid',case when n=302 then null else now()-interval '1 day' end from unnest(array[101,103,105,107,302,303])n;
insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,pg_temp.u(n),now()-interval '1 hour' from unnest(array[101,103,105,107])n;
insert into app_private.account_links(member_id,auth_user_id,username) select pg_temp.m(n),pg_temp.u(n),'waiting_'||n from unnest(array[101,103,105,107,302,303])n;
create function pg_temp.login(n integer) returns void language plpgsql as $$begin
 perform set_config('request.jwt.claim.sub',pg_temp.u(n)::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('session_id','aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::text,true);
end $$;
create function pg_temp.pass(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'WAITING PASS: %',label;end $$;
create function pg_temp.refused(n integer,label text) returns void language plpgsql as $$declare code text;begin perform pg_temp.login(n);
 begin perform public.members_not_signed_in();exception when others then get stacked diagnostics code=returned_sqlstate;end;perform pg_temp.pass(code='42501',label);end $$;
create function pg_temp.sees(n integer) returns jsonb language plpgsql as $$begin perform pg_temp.login(n);return public.members_not_signed_in();end $$;
create function pg_temp.has(list jsonb,n integer) returns boolean language sql as $$select list ? pg_temp.m(n)::text$$;

select pg_temp.pass(pg_temp.has(pg_temp.sees(103),301) and pg_temp.has(pg_temp.sees(103),302),'a group leader sees members with no login and with a prepared one alike');
select pg_temp.pass(not pg_temp.has(pg_temp.sees(103),303) and not pg_temp.has(pg_temp.sees(103),103),'someone who signed in is not on the list');
select pg_temp.pass(not pg_temp.has(pg_temp.sees(103),304) and not pg_temp.has(pg_temp.sees(103),307) and not pg_temp.has(pg_temp.sees(103),305),'a group leader never sees another group or Unassigned people');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements_text(pg_temp.sees(103)) i where not app_private.manages_member(pg_temp.m(103),i::uuid)),'every id is a member the leader already manages');
select pg_temp.pass(pg_temp.has(pg_temp.sees(101),307) and not pg_temp.has(pg_temp.sees(101),304) and not pg_temp.has(pg_temp.sees(101),301),'a unit leader sees only the unit');
select pg_temp.pass(pg_temp.has(pg_temp.sees(105),301) and pg_temp.has(pg_temp.sees(105),304) and pg_temp.has(pg_temp.sees(105),305),'pastoral staff see everyone who has not signed in');
select pg_temp.pass(not pg_temp.has(pg_temp.sees(105),306) and not pg_temp.has(pg_temp.sees(105),106) and not pg_temp.has(pg_temp.sees(105),308),'inactive and test members are left out');
select pg_temp.pass(not exists(select 1 from jsonb_array_elements(pg_temp.sees(105)) i where jsonb_typeof(i)<>'string' or i#>>'{}' !~ '^[0-9a-f-]{36}$'),'the answer holds ids and nothing else');
select pg_temp.refused(107,'an ordinary member is refused');
update app_private.role_assignments set ended_at=now() where member_id=pg_temp.m(103) and role_key='group_leader';
select pg_temp.refused(103,'a leader whose appointment ended is refused');
update auth.users set email_confirmed_at=now() where id=pg_temp.u(302);
select pg_temp.pass(not pg_temp.has(pg_temp.sees(105),302),'a member leaves the list once they open their link');
update app_private.account_links set session_valid_after=now()+interval '1 hour' where member_id=pg_temp.m(105);
select pg_temp.refused(105,'an ended session is refused');
select pg_temp.pass(not has_function_privilege('anon','public.members_not_signed_in()','execute') and not has_function_privilege('service_role','public.members_not_signed_in()','execute'),'signed-out visitors and the server key cannot call it');
rollback;
