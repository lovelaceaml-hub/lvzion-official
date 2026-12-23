import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Migration 20261225041000_talk_my_spaces_fast must change speed only. For every member record and every Talk
// space (group boards, unit chats, leader rooms and department spaces) the list of "my spaces" has to be
// identical before and after, and so do the reads built on it. Never connects to Supabase or any hosted service.
const target='20261225041000_talk_my_spaces_fast.sql';
const pad=(n:number)=>String(n).padStart(12,'0');
const mid=(n:number)=>'44444444-4444-4444-8444-'+pad(n);
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
// 101 to 109 come from the fictional seed. 110 is an unplaced signup, 111 owns the app, 112 has an ended leader role.
const logins=[101,102,103,104,105,106,107,108,109,110,111,112];

test('each member has the same Talk spaces before and after the faster rule',async()=>{
 const db=new PGlite();
 const read=async(as:number,sql:string)=>{
  try{
   return{answer:await db.transaction(async tx=>{
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
     ['99999999-9999-4999-8999-'+pad(as),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(as)})]);
    await tx.exec('set local role authenticated');
    return (await tx.query<{v:unknown}>(sql)).rows[0].v;
   })};
  }catch(e){return{refused:(e as {code?:string}).code??String(e)};}
 };
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  // The rule itself: every member record, with or without a login, against every space.
  out.rule=(await db.query(`select m.id member,coalesce(array_agg(s.id order by s.id) filter(where s.id is not null),'{}') spaces,
    coalesce(array_agg(distinct s.kind) filter(where s.id is not null),'{}') kinds
   from public.members m left join lateral app_private.talk_my_spaces(m.id) s on true group by m.id order by m.id`)).rows;
  for(const n of logins){
   out[n+' inbox']=await read(n,'select public.talk_inbox(null) v');
   out[n+' inbox A']=await read(n,`select public.talk_inbox('${groupA}'::uuid) v`);
   out[n+' settings']=await read(n,'select public.talk_preferences() v');
   out[n+' little']=await read(n,'select public.talk_little(null) v');
   out[n+' threads']=await read(n,'select public.talk_threads() v');
  }
  return out;
 };
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  assert.ok(all.includes(target),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<target).map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake'),('${mid(111)}','Lee Example','intake'),('${mid(112)}','Kit Example','active');
   insert into public.member_placements(id,member_id,group_id,unit_id,started_at) values(gen_random_uuid(),'${mid(112)}','${groupB}',null,now()-interval '5 days');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,112)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,112)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,112)n;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-${pad(111)}');
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${mid(111)}','member_administrator',now()-interval '1 day');
   -- Isla leads group A although she is placed in one of its units; Kit's leader role over group A has ended.
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(109)}','group_leader','${groupA}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at,ended_at) values('${mid(112)}','group_leader','${groupA}',now()-interval '9 days',now()-interval '2 days');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at)
    select 'eeeeeeee-eeee-4eee-8eee-000000000001','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day'
    where not exists(select 1 from app_private.app_modules where module_key='worship-duty');
   -- Leader rooms on, and two worship departments with members and one manager, so every kind of space is in play.
   update app_private.talk_group_leaders_settings set enabled=true;
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002' where department_key='Worship';
   insert into public.department_memberships(member_id,department_id,started_at) values
    ('${mid(101)}','66666666-6666-4666-8666-000000000001',now()-interval '1 day'),('${mid(103)}','66666666-6666-4666-8666-000000000002',now()-interval '1 day') on conflict do nothing;
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason)
    select '${mid(102)}',id,'manager',now()-interval '1 day','Disposable fictional test grant' from app_private.app_modules where module_key='worship-duty';
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${mid(102)}','department_manager','66666666-6666-4666-8666-000000000002',now()-interval '1 day');
  `);
  const before=await snapshot();
  await db.exec(await readFile('supabase/migrations/'+target,'utf8'));
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);

  // The comparison only means something if every kind of space was really handed to someone, and refused to others.
  const rule=before.rule as {member:string;spaces:string[];kinds:string[]}[],of=(n:number)=>rule.find(r=>r.member===mid(n))!;
  for(const kind of ['group','unit','group_leaders','department'])assert.ok(rule.some(r=>r.kinds.includes(kind)),'someone has a '+kind+' space');
  assert.deepEqual(of(110).spaces,[],'an unplaced signup has no spaces');
  assert.ok(of(109).kinds.includes('group_leaders')&&!of(112).kinds.includes('group_leaders'),'a current leader has the leader room, an ended one does not');
  assert.ok(of(101).kinds.includes('department')&&of(102).kinds.includes('department')&&!of(104).kinds.includes('department'),'department spaces go to members and managers only');
  assert.ok(of(109).spaces.length>of(107).spaces.length,'a group leader has more spaces than a member of one unit');
  assert.ok(new Set(rule.map(r=>r.spaces.join())).size>=5,'members differ from each other');
  // Applying it twice stops instead of overwriting.
  await assert.rejects(db.exec(await readFile('supabase/migrations/'+target,'utf8')));
 }finally{await db.close();}
});
