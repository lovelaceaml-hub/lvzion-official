import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional people (supabase/seed/fictional_members.sql). No hosted project.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const S1='dddddddd-dddd-4ddd-8ddd-000000000001',S2='dddddddd-dddd-4ddd-8ddd-000000000002',DRAFT='dddddddd-dddd-4ddd-8ddd-000000000003';
type PlanData={version:number;pairVersion:number;owner:boolean;duties:{id:string}[];defaults:Record<string,string>;pairs:string[];roster:{memberId:string;name:string;active:boolean;duties:string[];manualOnly:boolean;unavailable:string[]}[];services:{id:string;inRange:boolean;applies:string[];assignments:Record<string,string>;version:number}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};

test('Manage: the plan read, roster changes, defaults and pairs follow one set of rules',async t=>{
 const db=new PGlite();
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  // 107 leads Usher Brothers. 101, 102 and 109 are trained ushers. 104 serves only in Children's Teachers (set apart).
  // 105 is in Usher Brothers but has no current placement (not placed yet).
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,109) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,109) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${moduleId}',case when n=107 then 'manager' else 'viewer' end,now()-interval '1 day','Disposable fictional test grant' from generate_series(101,109) n;
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002',separate=true where department_key='Children''s Teachers';
   delete from public.department_memberships;
   insert into public.department_memberships(member_id,department_id,started_at) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'66666666-6666-4666-8666-000000000001',now()-interval '1 day' from unnest(array[101,102,105,107,109]) n;
   insert into public.department_memberships(member_id,department_id,started_at) values('${member(104)}','66666666-6666-4666-8666-000000000002',now()-interval '1 day');
   update public.members set status='intake' where id='${member(105)}';
   update public.member_placements set ended_at=now()-interval '1 hour' where member_id='${member(105)}';
   insert into app_private.worship_qualifications(member_id,duty_id) select m,d from unnest(array['${member(101)}','${member(102)}','${member(109)}']::uuid[]) m cross join unnest(array['usher_1','usher_2']) d;
   insert into app_private.worship_qualifications(member_id,duty_id) values('${member(104)}','teacher_main_1');
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${member(107)}','department_manager','66666666-6666-4666-8666-000000000001',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values
    ('${S1}','Third Day','Evening',now()+interval '3 days',now()+interval '3 days 2 hours','published'),
    ('${S2}','Sabbath Day','Morning',now()+interval '6 days',now()+interval '6 days 2 hours','published'),
    ('${DRAFT}','Sabbath Day','Evening',now()+interval '6 days 8 hours',now()+interval '6 days 10 hours','draft');
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S1}','usher_1','${member(101)}'),('${S2}','usher_1','${member(109)}'),('${S2}','teacher_main_1','${member(104)}');
  `);
  const admin=()=>db.exec('reset role');
  const as=async(n:number,role='authenticated')=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role '+role);};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const today=await one<string>("select (now() at time zone 'America/Los_Angeles')::date::text v");
  const plus=(d:number)=>new Date(Date.parse(today+'T12:00:00Z')+d*86400000).toISOString().slice(0,10);

  const plan=(dept='Usher Brothers',from=plus(-1),to=plus(30))=>one<PlanData>('select public.worship_plan_data($1,$2::date,$3::date) v',[dept,from,to]);
  const manage=(c:Record<string,unknown>)=>one<{ok:boolean}>('select public.worship_manage_command($1::jsonb) v',[JSON.stringify(c)]);

  await t.test('only leaders of the department read its plan data; ranges are bounded',async()=>{
   await as(101);await denied(()=>plan(),'42501');
   await as(107);await denied(()=>plan('Worship'),'42501');
   await denied(()=>plan('Usher Brothers',plus(0),plus(90)),'22023');
   const p=await plan();
   assert.deepEqual(p.roster.map(r=>r.memberId).sort(),[member(101),member(102),member(105),member(107),member(109)].sort());
   assert.deepEqual(p.roster.find(r=>r.memberId===member(101))!.duties,['usher_1','usher_2']);
   assert.equal(p.roster.find(r=>r.memberId===member(105))!.active,false,'a member who is not active is never proposed');
   const s2=p.services.find(s=>s.id===S2)!;
   assert.deepEqual(s2.applies,['usher_1','usher_2','lobby_security']);
   assert.equal(s2.assignments.teacher_main_1,member(104),'other departments appear as ids, for one duty a day');
   assert.ok(!JSON.stringify(p).includes('Example Teacher'),'no names outside the department');
  });
  await t.test('leaders set who takes which duty and Manual only, with stale edits refused',async()=>{
   await as(107);let p=await plan();
   await manage({op:'qualify',memberId:member(102),dutyId:'lobby_security',enabled:true,expectedVersion:p.version});
   await denied(()=>manage({op:'qualify',memberId:member(102),dutyId:'lobby_security',enabled:false,expectedVersion:p.version}),'40001');
   await denied(()=>manage({op:'qualify',memberId:member(104),dutyId:'usher_1',enabled:true,expectedVersion:p.version+1}),'23514');
   await denied(()=>manage({op:'qualify',memberId:member(102),dutyId:'presider',enabled:true,expectedVersion:0}),'42501');
   await manage({op:'manual',memberId:member(109),department:'Usher Brothers',enabled:true,expectedVersion:p.version+1});
   p=await plan();
   assert.ok(p.roster.find(r=>r.memberId===member(102))!.duties.includes('lobby_security'));
   assert.equal(p.roster.find(r=>r.memberId===member(109))!.manualOnly,true);
   await as(101);await denied(()=>manage({op:'manual',memberId:member(109),department:'Usher Brothers',enabled:false,expectedVersion:p.version}),'42501');
  });
  await t.test('a default must take the duty, and cannot lose it while it is the default',async()=>{
   await as(107);let p=await plan();
   await denied(()=>manage({op:'default',dutyId:'lobby_security',memberId:member(101),expectedVersion:p.version}),'23514');
   await manage({op:'default',dutyId:'lobby_security',memberId:member(102),expectedVersion:p.version});
   p=await plan();assert.equal(p.defaults.lobby_security,member(102));
   await denied(()=>manage({op:'qualify',memberId:member(102),dutyId:'lobby_security',enabled:false,expectedVersion:p.version}),'23514');
   await manage({op:'default',dutyId:'lobby_security',memberId:null,expectedVersion:p.version});
   p=await plan();assert.deepEqual(p.defaults,{});
   await admin();assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation like 'manage.%'"),4);
  });
  await t.test('pairs are for the owner alone, never with Opening Prayer, and the database then allows them',async()=>{
   await as(107);let p=await plan();
   await denied(()=>manage({op:'pair',dutyA:'usher_1',dutyB:'lobby_security',enabled:true,reason:'Small team',expectedVersion:p.pairVersion}),'42501');
   await admin();assert.equal(await one<boolean>("select app_private.worship_allowed_together(array['usher_1','lobby_security']) v"),false);
   await db.exec(`insert into app_private.worship_approved_pairs(duty_a,duty_b,approved_by,reason) values('lobby_security','usher_1','${member(107)}','Fictional pair for the test')`);
   assert.equal(await one<boolean>("select app_private.worship_allowed_together(array['usher_1','lobby_security']) v"),true);
   await as(107);p=await plan();assert.deepEqual(p.pairs,['lobby_security|usher_1']);
  });
  await t.test('what Fill proposes is checked again by the assignment guard when saved',async()=>{
   // worship_batch (the leaders' save, in the owner's operations file) writes through this guard.
   await admin();
   await denied(()=>db.query(`insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S2}','usher_2','${member(109)}')`),'23514');
   await db.query(`insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S2}','usher_2','${member(102)}')`);
   await as(107);assert.equal((await plan()).services.find(s=>s.id===S2)!.assignments.usher_2,member(102));
  });
  await t.test('Fill reads a year of usual duties, and Checks sees who is away past the month',async()=>{
   const OLD='77777777-7777-4777-8777-000000000901',LATE='77777777-7777-4777-8777-000000000902';
   await admin();
   await db.exec(`alter table app_private.worship_assignments disable trigger user;
    insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values('${OLD}','Prayer Week','Evening',now()-interval '200 days',now()-interval '200 days'+interval '2 hours','published'),
     ('${LATE}','Third Day','Evening',now()+interval '40 days',now()+interval '40 days 2 hours','published');
    insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${OLD}','usher_2','${member(102)}');
    alter table app_private.worship_assignments enable trigger user;
    insert into app_private.worship_days_off(member_id,day) values('${member(109)}',((now()+interval '40 days') at time zone 'America/Los_Angeles')::date)`);
   await as(107);
   const p=await plan('Usher Brothers',plus(0),plus(30)) as PlanData&{usual:Record<string,string[]>};
   assert.deepEqual(p.usual['prayer week|Evening'],['usher_2'],'a kind last held 200 days ago still has its usual duties');
   assert.ok(!p.services.some(s=>s.id===OLD),'the workload history stays short');
   assert.ok(p.roster.find(r=>r.memberId===member(109))!.unavailable.includes(LATE),'away on a service Checks looks at after the month');
  });
  await t.test('private tables stay closed',async()=>{
   await as(101);
   for(const table of ['worship_duty_defaults','worship_roster_versions','worship_pair_versions'])await denied(()=>db.query('select * from app_private.'+table),'42501');
  });
 }finally{await db.close();}
});
