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
type Asks={needs:{serviceId:string;dutyId:string;requestId:string|null;holder:string|null}[];forMe:{askId:string;dutyId:string}[];led:{askId:string;status:string;asked:string;waiting:number;closedReason:string|null;tried:{name:string;outcome:string}[]}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};

test('Cover asks: one member or the next best in order, with time limits and a safe hand-over',async t=>{
 const db=new PGlite();
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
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
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const cmd=(c:Record<string,unknown>)=>one<{askId:string;outcome?:string}>('select public.worship_cover_ask_command($1::jsonb) v',[JSON.stringify(c)]);
  const asks=()=>one<Asks>('select public.worship_cover_asks_read() v');
  await admin();
  const version=await one<number>(`select version v from app_private.worship_assignments where service_id='${S1}' and duty_id='usher_1'`);
  const request=await one<string>(`insert into app_private.worship_requests(service_id,duty_id,requested_by,assignment_version) values('${S1}','usher_1','${member(101)}',${version}) returning id::text v`);

  await t.test('the time to answer is a day, never later than 2 hours before, at least an hour',async()=>{
   const hours=(sql:string)=>one<number>(`select round(extract(epoch from (${sql})-now())/3600)::int v`);
   assert.equal(await hours("app_private.worship_cover_expiry(now()+interval '30 days',now())"),24);
   assert.equal(await hours("app_private.worship_cover_expiry(now()+interval '10 hours',now())"),8);
   assert.equal(await hours("app_private.worship_cover_expiry(now()+interval '2 hours',now())"),1);
  });
  await t.test('leaders see who may cover, best first, and ask up to five in order',async()=>{
   await as(101);await denied(()=>one('select public.worship_cover_candidates($1::uuid,$2) v',[S1,'usher_1']),'42501');
   await as(107);
   const needs=(await asks()).needs;
   assert.ok(needs.some(n=>n.serviceId===S1&&n.dutyId==='usher_1'&&n.requestId===request),'the asked-off duty');
   assert.ok(needs.some(n=>n.serviceId===S2&&n.dutyId==='usher_2'&&n.holder===null),'an empty duty');
   assert.ok(!needs.some(n=>n.dutyId==='teacher_main_1'),'only duties this leader schedules');
   const c=await one<{candidates:{memberId:string}[];version:number}>('select public.worship_cover_candidates($1::uuid,$2) v',[S1,'usher_1']);
   assert.deepEqual(c.candidates.map(x=>x.memberId).sort(),[member(102),member(109)].sort(),'trained, free, not the member on the duty');
   await denied(()=>cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:null,memberIds:[member(102)],expectedVersion:version}),'23514');
   await denied(()=>cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:request,memberIds:[member(104)],expectedVersion:version}),'23514');
   await denied(()=>cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:request,memberIds:[member(102)],expectedVersion:version+1}),'40001');
   const r=await cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:request,memberIds:[member(102),member(109)],expectedVersion:version});
   assert.ok(r.askId);
   await denied(()=>cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:request,memberIds:[member(109)],expectedVersion:version}),'23505');
  });
  await t.test('a decline asks the next; running out of time ends it',async()=>{
   await as(109);assert.equal((await asks()).forMe.length,0);
   await as(102);const mine=(await asks()).forMe;assert.equal(mine.length,1);
   await as(109);await denied(()=>cmd({op:'answer',askId:mine[0].askId,decision:'accept'}),'42501');
   await as(102);assert.equal((await cmd({op:'answer',askId:mine[0].askId,decision:'decline'})).outcome,'declined');
   await as(109);assert.equal((await asks()).forMe.length,1);
   await admin();await db.exec("update app_private.worship_cover_asks set expires_at=now()-interval '1 minute' where status='asking'");
   assert.equal(await one<number>('select app_private.worship_cover_sweep() v'),1);
   await as(107);const led=(await asks()).led;
   assert.equal(led[0].status,'expired');
   assert.deepEqual(led[0].tried.map(x=>x.outcome),['declined','timeout']);
   await admin();assert.equal(await one<number>("select count(*)::int v from app_private.module_notices where external_reference like 'cover-%'"),3,'two asks and the leader told it ended');
   assert.deepEqual((await db.query<{k:string|null;n:number}>("select kind k,count(*)::int n from app_private.module_notices where external_reference like 'cover-%' group by kind order by kind nulls first")).rows.map(r=>[r.k,r.n]),[[null,2],['reviews',1]],'the leader\'s notice is a review; the asks keep the shared default');
  });
  await t.test('accepting hands the duty over and approves the request',async()=>{
   await as(107);const r=await cmd({op:'ask',serviceId:S1,dutyId:'usher_1',requestId:request,memberIds:[member(109)],expectedVersion:version});
   await as(109);assert.equal((await cmd({op:'answer',askId:r.askId,decision:'accept'})).outcome,'accepted');
   await admin();
   assert.equal(await one<string>(`select member_id::text v from app_private.worship_assignments where service_id='${S1}' and duty_id='usher_1'`),member(109));
   assert.equal(await one<string>(`select status v from app_private.worship_requests where id='${request}'`),'approved');
   assert.equal(await one<number>(`select count(*)::int v from app_private.module_activities where recipient_member_id='${member(109)}' and status='scheduled'`),1,'it reaches My Week, the calendar link and reminders');
   await as(109);assert.equal((await cmd({op:'answer',askId:r.askId,decision:'accept'})).outcome,'ended','a second answer changes nothing');
  });
  await t.test('an ask closes when the duty changes another way, and leaders can stop one',async()=>{
   await as(107);
   const r=await cmd({op:'ask',serviceId:S2,dutyId:'usher_2',requestId:null,memberIds:[member(102)],expectedVersion:0});
   await admin();await db.query(`insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${S2}','usher_2','${member(101)}')`);
   await as(102);assert.equal((await asks()).forMe.length,0,'no longer shown');
   assert.equal((await cmd({op:'answer',askId:r.askId,decision:'accept'})).outcome,'ended');
   await as(107);assert.equal((await asks()).led.find(a=>a.askId===r.askId)!.closedReason,'duty changed');
   await as(107);
   const s=await cmd({op:'ask',serviceId:S2,dutyId:'usher_1',requestId:null,memberIds:[member(102)],expectedVersion:0}).catch(()=>null);
   assert.equal(s,null,'usher_1 at S2 already has someone');
   await admin();await db.exec(`delete from app_private.worship_assignments where service_id='${S2}' and duty_id='usher_2'`);
   await as(107);const again=await cmd({op:'ask',serviceId:S2,dutyId:'usher_2',requestId:null,memberIds:[member(102)],expectedVersion:0});
   await as(101);await denied(()=>cmd({op:'stop',askId:again.askId}),'42501');
   await as(107);await cmd({op:'stop',askId:again.askId});
   assert.equal((await asks()).led.find(a=>a.askId===again.askId)!.status,'stopped');
   await as(101);await denied(()=>db.query('select * from app_private.worship_cover_asks'),'42501');
  });
  await t.test('an answer after the turn passed keeps the move to the next member',async()=>{
   await as(107);
   const c=await one<{candidates:{memberId:string}[]}>('select public.worship_cover_candidates($1::uuid,$2) v',[S2,'usher_2']);
   const ids=c.candidates.map(x=>x.memberId).slice(0,2);
   assert.equal(ids.length,2,'two members who may cover: '+JSON.stringify(c.candidates));
   const no=(id:string)=>Number(id.slice(-3));
   const r=await cmd({op:'ask',serviceId:S2,dutyId:'usher_2',requestId:null,memberIds:ids,expectedVersion:0});
   await admin();await db.exec(`update app_private.worship_cover_asks set expires_at=now()-interval '1 minute' where id='${r.askId}'`);
   await as(no(ids[0]));assert.equal((await cmd({op:'answer',askId:r.askId,decision:'accept'})).outcome,'ended','no error for the member asked first');
   await as(no(ids[1]));assert.equal((await asks()).forMe.filter(a=>a.askId===r.askId).length,1,'the next member was asked, and it stayed');
   await as(109);await denied(()=>cmd({op:'answer',askId:r.askId,decision:'accept'}),'42501');
   await as(107);await cmd({op:'stop',askId:r.askId});
  });
 }finally{await db.close();}
});
