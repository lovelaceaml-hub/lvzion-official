import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Migration 20261225021000_work_mission_names_for_placed: the schedule stays open to every signed-in member,
// while host names and Join belong to members with a group. Everyone who had them for a reason keeps them:
// this compares each kind of member before and after. Fictional data only; never connects to a hosted service.
const target='20261225021000_work_mission_names_for_placed.sql';
const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
const pad=(n:number)=>String(n).padStart(12,'0');
const member=(n:number)=>'44444444-4444-4444-8444-'+pad(n),auth=(n:number)=>'99999999-9999-4999-8999-'+pad(n),session=(n:number)=>'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(n);
// Seeded and placed: 101 (made owner here), 102 (hosts a date), 104 (ordinary member).
// Added without a group: 110 a new signup, 111 a group leader, 112 an assigned host, 113 holds a Join grant.
const kept=[101,102,104,111,112,113],newcomer=110;
type Row={id:string;host:string;hostIsName:boolean;isMine:boolean;date:string};
type Home={occurrences:Row[];upcoming:Row[];capabilities:string[];meetingStates:{occurrenceId:string;ready:boolean}[];materials:unknown[]};

test('Work Mission: host names and Join need a group; placed members, leaders and hosts lose nothing',async()=>{
 const db=new PGlite();
 const one=async<T>(sql:string,args:unknown[]=[])=>(await db.query<{v:T}>(sql,args)).rows[0].v;
 const as=<T>(actor:number,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[auth(actor),JSON.stringify({session_id:session(actor)})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,args)).rows[0].v;
 });
 try{
  await db.exec(`create schema vault;
   create table vault.decrypted_secrets(id uuid primary key default gen_random_uuid(),decrypted_secret text not null);
   create function vault.create_secret(new_secret text) returns uuid language plpgsql as $$
    declare v uuid; begin insert into vault.decrypted_secrets(decrypted_secret) values(new_secret) returning id into v; return v; end $$;
   create function vault.update_secret(secret_id uuid,new_secret text) returns void language sql as $$
    update vault.decrypted_secrets set decrypted_secret=new_secret where id=secret_id $$;`);
  const all=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&!skip.test(f)).sort();
  assert.ok(all.includes(target),'migration present');
  for(const file of ['supabase/tests/bootstrap.sql',...all.filter(f=>f<target).map(f=>'supabase/migrations/'+f),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(file,'utf8'));}catch(error){throw Error(file+': '+(error as Error).message);}
  }
  const logins=[...kept,newcomer];
  await db.exec(`
   insert into public.members(id,display_name,status) values('${member(110)}','Jo Example','intake'),('${member(111)}','Lee Example','intake'),
    ('${member(112)}','Max Example','intake'),('${member(113)}','Noa Example','intake');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'names-'||n||'@example.invalid',now()-interval '1 day' from unnest(array[${logins}]) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from unnest(array[${logins}]) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'names_'||n from unnest(array[${logins}]) n;
   insert into app_private.bootstrap_receipts(auth_user_id) values('${auth(101)}') on conflict(singleton) do update set auth_user_id=excluded.auth_user_id;
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${member(101)}','member_administrator',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${member(111)}','group_leader','22222222-2222-4222-8222-000000000001',now()-interval '1 day');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
   insert into mpg_private.series(module_id,name,enabled,timezone,join_window_minutes)
    select id,'Fictional Work Mission',true,'America/Los_Angeles',15 from app_private.app_modules where module_key='work-mission-prayer';`);
  const series=await one<string>("select id v from mpg_private.series where name='Fictional Work Mission'");
  // Today's gathering is under way and hosted by a placed member; then a guest by name, a host with no group, an open date.
  const date=(days:number,host:string|null,label:string|null)=>one<string>(`insert into mpg_private.occurrences(series_id,original_date,local_date,timezone,starts_at,ends_at,kind,schedule_verified,host_id,host_label)
   values($1,(now() at time zone 'America/Los_Angeles')::date+$2::int,(now() at time zone 'America/Los_Angeles')::date+$2::int,'America/Los_Angeles',
    now()+$2::int*interval '1 day'-interval '5 minutes',now()+$2::int*interval '1 day'+interval '30 minutes','gathering',true,$3,$4) returning id v`,[series,days,host,label]);
  const today=await date(0,member(102),null),guest=await date(1,null,'Guest Example'),unplacedHost=await date(2,member(112),null),open=await date(3,null,null);
  await db.query(`insert into mpg_private.grants(series_id,member_id,capability,granted_by,reason) values($1,$2,'join_gathering',$3,'Fictional grant for the test')`,[series,member(113),member(101)]);
  const from=await one<string>("select ((now() at time zone 'America/Los_Angeles')::date)::text v"),to=await one<string>("select ((now() at time zone 'America/Los_Angeles')::date+10)::text v");
  const home=(actor:number)=>as<Home>(actor,'select public.mpg_live_home($1::date,$2::date) v',[from,to]);
  const version=await one<number>('select version v from mpg_private.series where id=$1',[series]);
  await as(101,'select public.mpg_meeting_settings($1,$2,$3) v',[version,randomUUID(),{type:'set_series_meeting',url:'https://zoom.us/j/10000000001'}]);
  const join=(actor:number)=>as<{joinUrl:string}>(actor,'select public.mpg_live_join($1::uuid) v',[today]);
  const snapshot=async(actors:number[])=>{const out:Record<string,unknown>={};for(const n of actors){out[n+' home']=await home(n);out[n+' join']=await join(n);}return out;};

  const before=await snapshot([...kept,newcomer]);
  await db.exec(await readFile('supabase/migrations/'+target,'utf8'));
  const after=await snapshot(kept);
  for(const key of Object.keys(after))assert.deepEqual(after[key],before[key],key);

  // The comparison covers real names, a ready Join and each reason for keeping them.
  const was=before[newcomer+' home'] as Home,host=(view:Home,id:string)=>view.occurrences.find(o=>o.id===id);
  assert.equal(host(was,today)?.host,'Ben Example');
  assert.equal(host(was,guest)?.host,'Guest Example');
  for(const n of kept){
   const view=after[n+' home'] as Home;
   assert.equal(host(view,today)?.host,n===102?'You':'Ben Example',n+' still sees the host');
   assert.equal(host(view,guest)?.host,'Guest Example');
   assert.ok(view.capabilities.includes('join_gathering'),n+' can still join');
   assert.equal(view.meetingStates.find(s=>s.occurrenceId===today)?.ready,true);
   assert.match((after[n+' join'] as {joinUrl:string}).joinUrl,/^https:\/\/zoom\.us\/j\//);
  }

  // A signed-in member with no group still sees the whole schedule and the materials, without people or Join.
  const now=await home(newcomer);
  assert.deepEqual(now.occurrences.map(o=>o.id),was.occurrences.map(o=>o.id));
  assert.deepEqual(now.occurrences.map(o=>o.date),was.occurrences.map(o=>o.date));
  assert.deepEqual(now.materials,was.materials);
  assert.deepEqual([today,guest,unplacedHost,open].map(id=>host(now,id)?.host),['Host assigned','Host assigned','Host assigned','Host needed']);
  assert.ok(now.occurrences.every(o=>!o.hostIsName&&!o.isMine));
  assert.ok(!JSON.stringify(now).includes('Example'),'no member or guest name anywhere in the answer');
  assert.deepEqual(now.capabilities,was.capabilities.filter(c=>c!=='join_gathering'));
  assert.ok(now.meetingStates.every(s=>!s.ready));
  await assert.rejects(join(newcomer),{code:'42501'});
  // Being placed is enough: the same member, once in a group, has both.
  await db.exec(`update public.members set status='active' where id='${member(110)}';
   insert into public.member_placements(id,member_id,group_id,unit_id,started_at) values(gen_random_uuid(),'${member(110)}','22222222-2222-4222-8222-000000000002',null,now()-interval '1 minute');`);
  assert.equal(host(await home(newcomer),today)?.host,'Ben Example');
  assert.match((await join(newcomer)).joinUrl,/^https:\/\/zoom\.us\/j\//);

  const openTo=await one<number>(`select count(*)::int v from information_schema.routine_privileges
   where specific_schema='mpg_private' and routine_name='sees_people' and grantee in ('PUBLIC','anon','authenticated','service_role')`);
  assert.equal(openTo,0);
 }finally{await db.close();}
});
