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
type Duty={dutyId:string;department:string;memberId:string|null;name:string|null;isMine:boolean;version:number;askedOff:boolean;needsCover:boolean;canCover:boolean;offered:boolean;conflict:boolean};
type Board={me:{memberId:string;placed:boolean;manages:string[];departments:string[]};settings:{swaps:boolean;version:number};visibleDepartments:string[];
 services:{id:string;status:string;version:number;churchServiceId:string;duties:Duty[]}[];swaps:{id:string;status:string;fromMe:boolean;toMe:boolean;leader:boolean;fromName:string;toName:string}[];requests:{id:string;status:string}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};

test('the member board, visibility and swaps follow one set of rules',async t=>{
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
  const board=(from=plus(-1),to=plus(30))=>one<Board>('select public.worship_board($1::date,$2::date) v',[from,to]);
  const command=(c:Record<string,unknown>)=>one<{swapId:string}>('select public.worship_board_command($1::jsonb) v',[JSON.stringify(c)]);
  const duty=(b:Board,s:string,d:string)=>b.services.find(x=>x.id===s)!.duties.find(x=>x.dutyId===d)!;

  await t.test('placed members see names; members not placed yet see only their own',async()=>{
   await as(109);let b=await board();
   assert.equal(b.me.placed,true);
   assert.equal(duty(b,S1,'usher_1').name,'Ava Example');assert.equal(duty(b,S1,'usher_1').isMine,false);
   assert.equal(duty(b,S2,'usher_1').isMine,true);
   assert.ok(!b.services.some(s=>s.id===DRAFT),'members never see drafts');
   assert.ok(b.services[0].churchServiceId,'every service is on the shared list');
   await as(105);b=await board();
   assert.equal(b.me.placed,false);
   assert.equal(duty(b,S1,'usher_1').name,'Assigned member');assert.equal(duty(b,S1,'usher_1').memberId,null);
   await as(107);b=await board();
   assert.deepEqual(b.me.manages,['Usher Brothers']);
   assert.ok(b.services.some(s=>s.id===DRAFT),'leaders see drafts');
  });
  await t.test('a member who serves only in a department set apart sees only it',async()=>{
   await as(104);const b=await board();
   assert.deepEqual(b.visibleDepartments,["Children's Teachers"]);
   assert.ok(b.services.every(s=>s.duties.every(d=>d.department==="Children's Teachers")));
   assert.equal(duty(b,S2,'teacher_main_1').isMine,true);
   await as(109);assert.ok((await board()).visibleDepartments.length>=9);
  });
  await t.test('the range is bounded and anonymous visitors are refused',async()=>{
   await as(101);await denied(()=>board(plus(0),plus(200)),'22023');
   await as(101,'anon');await denied(()=>board(),'42501');
  });
  await t.test('swaps stay off until the owner turns them on',async()=>{
   await as(101);
   await denied(()=>one('select public.worship_swap_options($1,$2) v',[S1,'usher_1']),'23514');
   await denied(()=>command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:1,memberId:member(102),returnServiceId:null,returnDutyId:null,returnVersion:null}),'23514');
   await denied(()=>command({op:'settings',swaps:true,expectedVersion:0}),'42501');
   await admin();await db.exec('update app_private.worship_settings set swaps_enabled=true');
  });
  await t.test('one-way swaps retain incompatible duties already held by the teammate',async()=>{
   await admin();await db.exec('begin');
   try{
    await db.exec(`insert into app_private.worship_assignments(service_id,duty_id,member_id) values ('${S1}','usher_2','${member(109)}')`);
    await as(101);
    const options=await one<{teammates:{memberId:string;oneWay:boolean}[]}>('select public.worship_swap_options($1,$2) v',[S1,'usher_1']);
    assert.ok(!options.teammates.some(teammate=>teammate.memberId===member(109)&&teammate.oneWay));
    await denied(()=>command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:1,memberId:member(109),
     returnServiceId:null,returnDutyId:null,returnVersion:null}),'23514');
   }finally{await db.exec('rollback');await admin();}
  });
  let swap='';
  await t.test('only the holder may offer a swap, to a teammate who fits',async()=>{
   await as(102);await denied(()=>one('select public.worship_swap_options($1,$2) v',[S1,'usher_1']),'42501');
   await as(101);
   const o=await one<{teammates:{memberId:string;oneWay:boolean;returns:{serviceId:string;dutyId:string}[]}[]}>('select public.worship_swap_options($1,$2) v',[S1,'usher_1']);
   const ids=o.teammates.map(x=>x.memberId).sort();
   assert.deepEqual(ids,[member(102),member(109)].sort());
   assert.deepEqual(o.teammates.find(x=>x.memberId===member(109))!.returns.map(r=>r.serviceId),[S2]);
   await denied(()=>command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:1,memberId:member(104),returnServiceId:null,returnDutyId:null,returnVersion:null}),'23514');
   await denied(()=>command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:9,memberId:member(102),returnServiceId:null,returnDutyId:null,returnVersion:null}),'40001');
   swap=(await command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:1,memberId:member(109),returnServiceId:S2,returnDutyId:'usher_1',returnVersion:1})).swapId;
   await denied(()=>command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:1,memberId:member(102),returnServiceId:null,returnDutyId:null,returnVersion:null}),'23505');
  });
  for(const cancelled of [S1,S2])await t.test(`swaps cannot be approved after the ${cancelled===S1?'original':'return'} service is cancelled`,async()=>{
   await admin();await db.exec('begin');
   try{
    await as(109);await command({op:'swap_answer',swapId:swap,answer:'accept'});
    await admin();await db.query("update app_private.worship_services set status='cancelled' where id=$1",[cancelled]);
    await as(107);await db.exec('savepoint attempted_approval');
    await denied(()=>command({op:'swap_decide',swapId:swap,answer:'approve'}),'40001');
    await db.exec('rollback to savepoint attempted_approval');
    const after=await board();
    assert.equal(duty(after,S1,'usher_1').memberId,member(101));
    assert.equal(duty(after,S2,'usher_1').memberId,member(109));
    assert.equal(after.swaps.find(s=>s.id===swap)?.status,'accepted');
   }finally{await db.exec('rollback');await admin();}
  });
  await t.test('the teammate answers, then a leader of both duties decides in one step',async()=>{
   await as(101);await denied(()=>command({op:'swap_answer',swapId:swap,answer:'accept'}),'42501');
   await as(109);let b=await board();assert.equal(b.swaps[0].toMe,true);assert.equal(b.swaps[0].status,'pending');
   await command({op:'swap_answer',swapId:swap,answer:'accept'});
   await db.exec('reset role');assert.ok((await db.query<{k:string|null}>("select kind k from app_private.module_notices where external_reference like 'swap-accepted:%'")).rows.every(r=>r.k==='reviews'),'leaders get a review notice');
   assert.equal((await db.query<{k:string|null}>("select kind k from app_private.module_notices where external_reference like 'swap-answer:%'")).rows[0].k,null,'the member keeps the shared default');
   await as(109);await denied(()=>command({op:'swap_decide',swapId:swap,answer:'approve'}),'42501');
   await as(107);b=await board();assert.equal(b.swaps.find(s=>s.id===swap)!.leader,true);
   await command({op:'swap_decide',swapId:swap,answer:'approve'});
   b=await board();
   assert.equal(duty(b,S1,'usher_1').memberId,member(109));assert.equal(duty(b,S2,'usher_1').memberId,member(101));
   await admin();
   assert.equal(await one<number>("select count(*)::int v from app_private.module_activities where external_reference like $1",[S1+':usher_1:'+member(109)]),1);
   assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation like 'swap.%'"),3);
  });
  await t.test('a swap whose duty changed cannot be approved; the asker may withdraw while it waits',async()=>{
   await as(109);
   const id=(await command({op:'swap_ask',serviceId:S1,dutyId:'usher_1',expectedVersion:2,memberId:member(102),returnServiceId:null,returnDutyId:null,returnVersion:null})).swapId;
   await as(102);await command({op:'swap_answer',swapId:id,answer:'accept'});
   await admin();await db.exec(`update app_private.worship_assignments set version=version+1 where service_id='${S1}' and duty_id='usher_1'`);
   await as(107);await denied(()=>command({op:'swap_decide',swapId:id,answer:'approve'}),'40001');
   await as(109);await command({op:'swap_withdraw',swapId:id});
   await denied(()=>command({op:'swap_withdraw',swapId:id}),'40001');
  });
  await t.test('private tables and helpers stay closed',async()=>{
   await as(101);
   for(const table of ['worship_swaps','worship_settings'])await denied(()=>db.query('select * from app_private.'+table),'42501');
   await denied(()=>db.query('select app_private.worship_placed($1)',[member(101)]),'42501');
  });
 }finally{await db.close();}
});
