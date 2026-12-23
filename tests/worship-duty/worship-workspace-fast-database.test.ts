import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Migration 20261225030000_worship_workspace_fast must change speed only. This builds a fictional schedule on
// every earlier migration, records what each kind of member is shown, applies the migration and reads again:
// every answer has to be identical. Never connects to Supabase or any hosted service.
const target='20261225030000_worship_workspace_fast.sql';
const pad=(n:number)=>String(n).padStart(12,'0');
const mid=(n:number)=>'44444444-4444-4444-8444-'+pad(n);
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
// 101 to 109 come from the fictional seed. 110 is a signup with no placement, 111 owns the app, 112 has no login.
const everyone=[101,102,103,104,105,106,107,108,109,110,111,112];

test('the Worship Duty schedule read is the same before and after the faster version',async()=>{
 const db=new PGlite();
 const read=async(as:number,sql:string)=>{
  try{
   return{answer:await db.transaction(async tx=>{
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
     ['99999999-9999-4999-8999-'+pad(as),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(as)})]);
    await tx.exec('set local role authenticated');
    const value=(await tx.query<{v:Record<string,unknown>}>(sql)).rows[0].v;
    delete value.now;return value;
   })};
  }catch(e){return{refused:(e as {code?:string}).code??String(e)};}
 };
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){out[n+' v1']=await read(n,'select public.worship_workspace() v');out[n+' v2']=await read(n,'select public.worship_workspace_v2() v');}
  return out;
 };
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  assert.ok(all.includes(target),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<target).map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake'),('${mid(111)}','Lee Example','intake'),('${mid(112)}','Kit Example','intake');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'duty-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,111)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,111)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'duty_'||n from generate_series(101,111)n;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-${pad(111)}');
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${mid(111)}','member_administrator',now()-interval '1 day');
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) values('${mid(102)}','${moduleId}','manager',now()-interval '1 day','Disposable fictional test grant');
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002' where department_key='Worship';
   insert into public.department_memberships(member_id,department_id,started_at) select m.id,d.id,now()-interval '1 day' from public.members m cross join public.departments d where m.status='active' on conflict do nothing;
   insert into app_private.worship_qualifications(member_id,duty_id) select m.id,d.id from public.members m cross join app_private.worship_duties d where m.status='active';
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${mid(102)}','department_manager','66666666-6666-4666-8666-000000000002',now()-interval '1 day');
   insert into app_private.worship_song_editor_grants(member_id,granted_at,granted_by,reason) values('${mid(104)}',now()-interval '1 day','${mid(111)}','Disposable fictional test grant');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status)
    select ('77777777-7777-4777-8777-'||lpad(n::text,12,'0'))::uuid,case when n%2=0 then 'Sabbath Day' else 'Third Day' end,(array['Morning','Afternoon','Evening'])[1+n%3],
     now()+n*interval '1 day'-interval '2 days',now()+n*interval '1 day'-interval '2 days'+interval '1 hour',case when n%7=0 then 'draft' else 'published' end from generate_series(1,12) n;
   -- The write rules (who may hold which duty together) are not under test here, only what is read back.
   alter table app_private.worship_assignments disable trigger user;
   -- Each service: a presider (so someone may plan it), three more duties, some empty, some held by a name only.
   with d as (select id,row_number() over(order by sort_order) k from app_private.worship_duties where id<>'presider'),
    s as (select id,row_number() over(order by begins_at) n from app_private.worship_services)
   insert into app_private.worship_assignments(service_id,duty_id,member_id,legacy_held)
    select s.id,'presider',('44444444-4444-4444-8444-'||lpad((101+s.n%9)::text,12,'0'))::uuid,false from s
    union all select s.id,d.id,case when (s.n+d.k)%4=0 then null else ('44444444-4444-4444-8444-'||lpad((101+(s.n*3+d.k)%9)::text,12,'0'))::uuid end,(s.n+d.k)%4=0 and d.k%2=0
     from s join d on d.k in (1+s.n%5,7+s.n%5,13+s.n%5,19+s.n%5);
   alter table app_private.worship_assignments enable trigger user;
   -- Requests to step down (seen by the asker and by whoever manages that duty) and song programs (seen by planners).
   insert into app_private.worship_requests(service_id,duty_id,requested_by,assignment_version,status,created_at)
    select service_id,duty_id,member_id,greatest(version,1),case when row_number() over(order by service_id,duty_id)%3=0 then 'withdrawn' else 'pending' end,
     now()-row_number() over(order by service_id,duty_id)*interval '1 minute' -- distinct times: the order of ties is not defined
    from app_private.worship_assignments where member_id is not null and duty_id<>'presider';
   insert into app_private.worship_songs(id,code,title,duration_seconds) values('ffffffff-ffff-4fff-8fff-000000000001','TEST-01','Fictional test song',180);
   insert into app_private.worship_programs(service_id,status,version) select id,'draft',1 from app_private.worship_services;
   insert into app_private.worship_program_items(service_id,section,position,song_id) select id,'glory',1,'ffffffff-ffff-4fff-8fff-000000000001' from app_private.worship_services;
   insert into app_private.worship_roster_hold_services(source_day,source_period,service_id) select (begins_at at time zone 'America/Los_Angeles')::date,period,id from app_private.worship_services;
   insert into app_private.worship_roster_holds(service_id,duty_id,source_name,match_key)
    select service_id,duty_id,'Held Example '||row_number() over(),'held example '||row_number() over() from app_private.worship_assignments where legacy_held;
  `);
  const before=await snapshot();
  await db.exec(await readFile('supabase/migrations/'+target,'utf8'));
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);
  // The comparison only means something if the members really saw different things.
  type Seen={answer?:{requests:{isMine:boolean}[];programs:unknown[];services:{canPlan:boolean;assignments:{name:string;isMine:boolean;canManage?:boolean}[]}[];manageDepartments:unknown[]};refused?:string};
  const seen=(n:number)=>before[n+' v1'] as Seen;
  assert.equal(seen(112).refused!==undefined,true,'a member without a login is refused');
  assert.ok(seen(111).answer!.manageDepartments.length>seen(102).answer!.manageDepartments.length,'the owner manages more than a department manager');
  assert.ok(seen(102).answer!.manageDepartments.length>0&&seen(101).answer!.manageDepartments.length===0,'a manager and an ordinary member differ');
  assert.ok(seen(101).answer!.services.some(s=>s.assignments.some(a=>a.isMine)),'a member sees their own duty');
  assert.ok(seen(104).answer!.services.every(s=>s.canPlan),'a song editor may plan every service');
  const plans=seen(101).answer!.services.map(s=>s.canPlan);assert.ok(plans.includes(true)&&plans.includes(false),'a presider may plan only their own service');
  assert.ok(seen(111).answer!.requests.length>seen(102).answer!.requests.length&&seen(102).answer!.requests.some(r=>!r.isMine),'a manager sees requests for the duties they manage, the owner sees all');
  assert.ok(seen(101).answer!.requests.length>0&&seen(101).answer!.requests.every(r=>r.isMine),'an ordinary member sees only their own requests');
  assert.ok(seen(104).answer!.programs.length>seen(101).answer!.programs.length&&seen(101).answer!.programs.length>0&&seen(110).answer!.programs.length===0,'programs follow who may plan');
  assert.notDeepEqual(before['110 v1'],before['101 v1'],'an unplaced signup and a placed member differ');
 }finally{await db.close();}
});
