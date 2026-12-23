import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Migration 20261225042000_preaching_led_fast must change speed only: every kind of member gets the identical
// Preaching week before and after, and the rule "who leads whom" gives the same pairs for every member record.
// Never connects to Supabase or any hosted service.
const target='20261225042000_preaching_led_fast.sql';
const pad=(n:number)=>String(n).padStart(12,'0');
const mid=(n:number)=>'44444444-4444-4444-8444-'+pad(n);
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002',unitA2='33333333-3333-4333-8333-000000000002';
// Seed: 101 Ava leads unit A1; 103 Cara leads group B; 105 Eira pastoral staff; 106 inactive. Added here:
// 109 Isla leads group A, 102 Ben leads unit A2 until two days ago, 110 is an unplaced signup, 112 has no login.
const logins=[101,102,103,104,105,106,107,108,109,110];

test('the Preaching week is the same before and after the faster version',async()=>{
 const db=new PGlite();
 const read=async(as:number)=>{
  try{
   return{answer:await db.transaction(async tx=>{
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
     ['99999999-9999-4999-8999-'+pad(as),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(as)})]);
    await tx.exec('set local role authenticated');
    const value=(await tx.query<{v:Record<string,unknown>}>(`select public.preaching_workspace(date_trunc('week',(now() at time zone 'America/Los_Angeles')::date)::date) v`)).rows[0].v;
    delete value.now;return value;
   })};
  }catch(e){return{refused:(e as {code?:string}).code??String(e)};}
 };
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of logins)out[n+' week']=await read(n);
  return out;
 };
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  assert.ok(all.includes(target),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<target).map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake'),('${mid(112)}','Kit Example','active');
   insert into public.member_placements(id,member_id,group_id,unit_id,started_at) values(gen_random_uuid(),'${mid(112)}','${groupB}',null,now()-interval '5 days');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,110)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,110)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'preach_'||n from generate_series(101,110)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(109)}','group_leader','${groupA}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at,ended_at) values('${mid(102)}','unit_leader','${unitA2}',now()-interval '9 days',now()-interval '2 days');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());
  `);
  // The rule itself, for every pair of member records, with or without a login.
  const pairs=()=>db.query<{leader:string;led:string}>(`select a.id leader,m.id led from public.members a cross join public.members m where app_private.preach_leads_member(a.id,m.id) order by 1,2`).then(r=>r.rows);
  const before=await snapshot(),pairsBefore=await pairs();
  await db.exec(await readFile('supabase/migrations/'+target,'utf8'));
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);
  assert.deepEqual(await pairs(),pairsBefore);

  // The comparison only means something if leaders really saw their members and others saw none.
  type Week={answer?:{me:{leader:boolean};led:{id:string}[];members:unknown[]};refused?:string};
  const seen=(n:number)=>before[n+' week'] as Week,led=(n:number)=>seen(n).answer!.led.map(x=>x.id).sort();
  for(const n of [101,103,109]){
   assert.ok(seen(n).answer!.me.leader&&led(n).length>0,n+' leads someone');
   assert.deepEqual(led(n),pairsBefore.filter(p=>p.leader===mid(n)).map(p=>p.led).sort(),n+' sees exactly the members the rule gives');
  }
  assert.ok(led(109).length>led(101).length,'a group leader leads more members than a unit leader in that group');
  assert.ok(!led(103).includes(mid(112)),'the rule leaves out a member with no login, before and after');
  for(const n of [102,107,110])assert.deepEqual(led(n),[],n+' leads nobody');
  assert.equal(seen(102).answer!.me.leader,false,'an ended appointment leads nobody');
  assert.deepEqual(seen(110).answer!.members,[],'an unplaced signup gets no partner list');
  // Applying it twice stops instead of overwriting.
  await assert.rejects(db.exec(await readFile('supabase/migrations/'+target,'utf8')));
 }finally{await db.close();}
});
