import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Runs inside disposable embedded PostgreSQL with fictional people. No URL, password or hosted project is used.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const service='dddddddd-dddd-4ddd-8ddd-000000000001',draft='dddddddd-dddd-4ddd-8ddd-000000000002',past='dddddddd-dddd-4ddd-8ddd-000000000003';
const migration='supabase/migrations/20261216213000_my_week_cover.sql';
const sql=(path:string)=>readFile(path,'utf8');
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:unknown)=>{assert.equal((e as {code?:string}).code,code,String(e));return true;});};
type Open={serviceId:string;dutyId:string;askedOff:boolean;offered:boolean};
type Week={open:Open[];asked:{requestId:string;reason:string|null;coverOpen:boolean}[]};
type Leader={notes:{requestId:string;reason:string}[];offers:{serviceId:string;dutyId:string;memberId:string;name:string}[]};

test('asking off, covering and the leader view follow one set of rules',async t=>{
 const db=new PGlite();
 try{
  for(const path of ['supabase/tests/bootstrap.sql','supabase/migrations/20261014020617_member_system_foundation.sql','supabase/migrations/20261014043055_member_command_hardening.sql','supabase/migrations/20261014045521_member_onboarding.sql','supabase/migrations/20261014074214_module_runtime_foundation.sql','supabase/migrations/20261024160000_worship_duty_review.sql','supabase/seed/fictional_members.sql',migration])await db.exec(await sql(path));
  // 102 leads Usher Brothers. 101, 107 and 109 are trained ushers; 108 is in the department but not trained.
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,109) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,109) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${moduleId}',case when n in (102,107) then 'manager' else 'viewer' end,now()-interval '1 day','Disposable fictional test grant' from generate_series(101,109) n;
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002' where department_key='Worship';
   insert into public.department_memberships(member_id,department_id,started_at) select m.id,d.id,now()-interval '1 day' from public.members m cross join public.departments d on conflict do nothing;
   insert into app_private.worship_qualifications(member_id,duty_id) select m.id,d.id from public.members m cross join app_private.worship_duties d where m.id in ('${member(101)}','${member(107)}','${member(109)}') and d.id in ('usher_1','usher_2','lobby_security');
   insert into app_private.worship_qualifications(member_id,duty_id) values('${member(108)}','presider');
   insert into app_private.role_assignments(member_id,role_key,department_id,appointed_at) values('${member(107)}','department_manager','66666666-6666-4666-8666-000000000002',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values
    ('${service}','Third Day','Evening',now()+interval '3 days',now()+interval '3 days 2 hours','published'),
    ('${draft}','Third Day','Evening',now()+interval '3 days',now()+interval '3 days 2 hours','draft'),
    ('${past}','Third Day','Evening',now()-interval '3 hours',now()-interval '1 hour','published');
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${service}','usher_1','${member(101)}'),('${service}','lobby_security','${member(107)}');
  `);
  const admin=()=>db.exec('reset role');
  const as=async(n:number,role='authenticated')=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role '+role);};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const week=()=>one<Week>("select public.worship_cover_week(((now()+interval '3 days') at time zone 'America/Los_Angeles')::date,((now()+interval '3 days') at time zone 'America/Los_Angeles')::date) v");
  const leader=()=>one<Leader>('select public.worship_cover_leader() v');
  const command=(c:Record<string,unknown>)=>one('select public.worship_cover_command($1::jsonb) v',[JSON.stringify(c)]);
  const base=(c:Record<string,unknown>)=>one('select public.worship_command($1::jsonb) v',[JSON.stringify(c)]);
  const ids=(w:Week)=>w.open.map(o=>o.dutyId).sort();
  const notices=async(n:number)=>{await admin();return one<number>("select count(*)::int v from app_private.module_notices where recipient_member_id=$1 and external_reference like 'cover-%'",[member(n)]);};

  await t.test('private tables and helpers are closed to browser roles',async()=>{
   await as(101);
   for(const table of ['worship_cover_requests','worship_cover_offers'])await denied(()=>db.query('select * from app_private.'+table),'42501');
   await denied(()=>db.query("select * from app_private.worship_cover_cells(now(),now()+interval '1 day')"),'42501');
   await denied(()=>db.query('select app_private.worship_can_cover($1,$2,$3)',[member(109),service,'usher_2']),'42501');
   await as(101,'anon');await denied(week,'42501');await denied(leader,'42501');await denied(()=>command({op:'offer',serviceId:service,dutyId:'usher_2'}),'42501');
  });
  await t.test('open duties show only roles the member is trained and free for, never drafts or past services',async()=>{
   await as(109);let w=await week();assert.deepEqual(ids(w),['usher_2']);assert.ok(w.open.every(o=>o.serviceId===service&&!o.askedOff));
   await as(108);w=await week();assert.deepEqual(ids(w),['presider']);
   await as(103);assert.deepEqual((await week()).open,[]);
   // Already serving in that service, and the duties may not be paired.
   await as(101);assert.deepEqual((await week()).open,[]);
   await denied(()=>one("select public.worship_cover_week(current_date,current_date+30) v"),'22023');
  });
  await t.test('I can\'t make it tells the leader and offers the duty in one step, without releasing it',async()=>{
   await as(109);await denied(()=>command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true}),'42501');
   await as(101);await denied(()=>command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:4,cover:true}),'40001');
   await denied(()=>command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true,reason:'anything else'}),'23514');
   await denied(()=>command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true,memberId:member(109)}),'22023');
   await command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true,reason:'travel'});
   const mine=await week();assert.deepEqual(mine.open,[]);assert.equal(mine.asked.length,1);assert.equal(mine.asked[0].reason,'travel');
   await denied(()=>command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true}),'23505');
   await admin();assert.equal(await one("select member_id::text v from app_private.worship_assignments where service_id=$1 and duty_id='usher_1'",[service]),member(101));
   await as(102);assert.equal((await leader()).notes[0].reason,'travel');
   assert.equal(await notices(102),1);assert.equal(await notices(101),0);assert.equal(await notices(107),0);
  });
  await t.test('a trained member sees the duty without who asked or why; others and other leaders see nothing',async()=>{
   await as(109);const w=await week();assert.deepEqual(ids(w),['usher_1','usher_2']);assert.equal(w.open.find(o=>o.dutyId==='usher_1')!.askedOff,true);
   const text=JSON.stringify(w);assert.ok(!text.includes('travel')&&!text.includes(member(101))&&!/name/i.test(text));assert.deepEqual(w.asked,[]);
   await as(108);assert.deepEqual(ids(await week()),['presider']);
   for(const n of [107,109,108]){await as(n);assert.deepEqual(await leader(),{notes:[],offers:[]});}
  });
  await t.test('an offer reaches only that duty\'s leader, can be taken back, and is never an assignment',async()=>{
   await as(108);await denied(()=>command({op:'offer',serviceId:service,dutyId:'usher_1'}),'23514');
   await as(101);await denied(()=>command({op:'offer',serviceId:service,dutyId:'usher_1'}),'40001');
   await as(109);await command({op:'offer',serviceId:service,dutyId:'usher_1'});assert.equal((await week()).open.find(o=>o.dutyId==='usher_1')!.offered,true);
   await as(102);assert.deepEqual((await leader()).offers.map(o=>[o.dutyId,o.memberId]),[['usher_1',member(109)]]);
   await as(109);await command({op:'take_back',serviceId:service,dutyId:'usher_1'});await denied(()=>command({op:'take_back',serviceId:service,dutyId:'usher_1'}),'40001');
   await as(102);assert.deepEqual((await leader()).offers,[]);
   await as(109);await command({op:'offer',serviceId:service,dutyId:'usher_1'});
   assert.equal(await notices(102),2,'offering again does not add another notice');
   assert.equal(await one("select member_id::text v from app_private.worship_assignments where service_id=$1 and duty_id='usher_1'",[service]),member(101));
  });
  await t.test('taking the request back closes the cover and its offers; a new request starts clean',async()=>{
   await as(101);const first=(await week()).asked[0].requestId;await base({op:'withdraw',requestId:first});assert.deepEqual((await week()).asked,[]);
   await as(109);assert.deepEqual(ids(await week()),['usher_2']);
   await as(102);assert.deepEqual(await leader(),{notes:[],offers:[]});
   await as(101);await command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:false,reason:'work'});
   await as(109);assert.deepEqual(ids(await week()),['usher_2'],'cover:false tells the leader only');
   await as(102);const l=await leader();assert.equal(l.notes[0].reason,'work');assert.deepEqual(l.offers,[]);
   await as(101);await base({op:'withdraw',requestId:(await week()).asked[0].requestId});
   await base({op:'request',serviceId:service,dutyId:'usher_1',expectedVersion:0});
   await as(109);assert.deepEqual(ids(await week()),['usher_2'],'a plain Worship Duty request stays with the leader');
   await as(101);await admin();await db.exec("update app_private.worship_requests set status='withdrawn',resolved_at=now() where status='pending'");
   await as(101);await command({op:'ask',serviceId:service,dutyId:'usher_1',expectedVersion:0,cover:true});
   await as(109);assert.equal((await week()).open.find(o=>o.dutyId==='usher_1')!.offered,false);
  });
  await t.test('a service months away can be offered for as soon as it is listed',async()=>{
   const far='dddddddd-dddd-4ddd-8ddd-000000000009';
   await admin();await db.query("insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values($1,'Third Day','Evening',now()+interval '200 days',now()+interval '200 days 2 hours','published')",[far]);
   const farWeek=()=>one<Week>("select public.worship_cover_week(d,d) v from (select ((now()+interval '200 days') at time zone 'America/Los_Angeles')::date d) x");
   await as(109);assert.ok((await farWeek()).open.some(o=>o.serviceId===far&&o.dutyId==='usher_2'));
   await command({op:'offer',serviceId:far,dutyId:'usher_2'});assert.equal((await farWeek()).open.find(o=>o.dutyId==='usher_2')!.offered,true);
   await as(102);assert.ok((await leader()).offers.some(o=>o.serviceId===far&&o.memberId===member(109)));
   await as(109);await command({op:'take_back',serviceId:far,dutyId:'usher_2'});
   await admin();await db.query("update app_private.worship_services set status='draft' where id=$1",[far]);
  });
  await t.test('a day off hides open duties and drops an earlier offer',async()=>{
   await as(109);await command({op:'offer',serviceId:service,dutyId:'usher_1'});
   const day=await one<string>("select to_char((now()+interval '3 days') at time zone 'America/Los_Angeles','YYYY-MM-DD') v");
   await base({op:'availability',day,unavailable:true,expectedVersion:0});assert.deepEqual((await week()).open,[]);
   await as(102);assert.deepEqual((await leader()).offers,[]);
   await as(109);await base({op:'availability',day,unavailable:false,expectedVersion:1});
  });
  await t.test('the leader approves the offer with the existing command and the opening disappears',async()=>{
   await as(101);const request=(await week()).asked[0].requestId;
   await as(109);await denied(()=>base({op:'resolve',requestId:request,decision:'replace',memberId:member(109),expectedVersion:0}),'42501');
   await as(102);await base({op:'resolve',requestId:request,decision:'replace',memberId:member(109),expectedVersion:0});assert.deepEqual(await leader(),{notes:[],offers:[]});
   await admin();assert.equal(await one("select member_id::text v from app_private.worship_assignments where service_id=$1 and duty_id='usher_1'",[service]),member(109));
   await as(101);const w=await week();assert.deepEqual(w.asked,[]);assert.deepEqual(ids(w),['usher_2']);
  });
  await t.test('closed services and lost access refuse every command; the audit never holds the reason',async()=>{
   await as(101);await denied(()=>command({op:'offer',serviceId:past,dutyId:'usher_2'}),'40001');await denied(()=>command({op:'offer',serviceId:draft,dutyId:'usher_2'}),'40001');
   await admin();assert.equal(await one("select count(*)::int v from app_private.worship_audit where coalesce(before_data::text,'')||coalesce(after_data::text,'') ~ 'travel|work\"'"),0);
   await db.exec(`update app_private.module_access_grants set ended_at=now() where member_id='${member(101)}'`);
   await as(101);await denied(week,'42501');await denied(()=>command({op:'offer',serviceId:service,dutyId:'usher_2'}),'42501');
  });
 }finally{await db.close();}
});

test('follow-ups for the week are the member\'s own, due or overdue, and nobody else\'s',async()=>{
 const db=new PGlite();
 const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 try{
  for(const p of ['supabase/tests/bootstrap.sql','supabase/migrations/20261014020617_member_system_foundation.sql','supabase/migrations/20261014043055_member_command_hardening.sql','supabase/migrations/20261014045521_member_onboarding.sql','supabase/migrations/20261014074214_module_runtime_foundation.sql','supabase/migrations/20261014155148_self_service_unassigned_enrollment.sql','supabase/migrations/20261014190128_production_owner_setup.sql'])await db.exec(await sql(p));
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${id(12)}','a@example.invalid',now()),('${id(22)}','b@example.invalid',now());
   insert into auth.sessions(id,user_id) values('${id(13)}','${id(12)}'),('${id(23)}','${id(22)}');
   insert into public.age_categories(id,name) values('${id(31)}','Fictional Category');
   insert into public.church_groups(id,name,age_category_id) values('${id(32)}','Fictional Group','${id(31)}');
   insert into public.church_units(id,name,group_id) values('${id(33)}','Fictional Unit','${id(32)}');
   begin;
   insert into public.members(id,display_name,status) values('${id(11)}','Fictional Owner','intake'),('${id(21)}','Fictional Other','active');
   insert into public.member_placements(member_id,group_id,unit_id,started_at) values('${id(21)}','${id(32)}','${id(33)}',now()-interval '1 day');
   commit;
   insert into app_private.account_links(member_id,auth_user_id,username) values('${id(11)}','${id(12)}','test_owner'),('${id(21)}','${id(22)}','test_other');
   insert into app_private.bootstrap_receipts(auth_user_id) values('${id(12)}');
   insert into app_private.role_assignments(member_id,role_key,appointed_by) values('${id(11)}','member_administrator','${id(11)}');`);
  for(const p of ['supabase/migrations/20261014224708_contacts_private_owner_pilot_v1.sql','supabase/migrations/20261024160000_worship_duty_review.sql',migration])await db.exec(await sql(p));
  await db.exec(`insert into app_private.module_access_grants(member_id,module_id,reason) select '${id(21)}',id,'Disposable fictional test grant' from app_private.app_modules where module_key='contacts';
   insert into contacts_private.records(id,owner_member_id,display_name,phone,lifecycle) values
    ('${id(101)}','${id(11)}','Jordan Example','702-555-0101','active'),('${id(102)}','${id(11)}','Lena Example',null,'new'),('${id(103)}','${id(11)}','Later Example',null,'active'),('${id(104)}','${id(11)}','Paused Example',null,'paused'),('${id(201)}','${id(21)}','Private Other',null,'active');
   insert into contacts_private.follow_ups(id,contact_id,assigned_member_id,due_at,action) values
    ('${id(301)}','${id(101)}','${id(11)}',now()-interval '2 days','Example overdue'),('${id(302)}','${id(102)}','${id(11)}',now()+interval '1 hour','Example soon'),('${id(303)}','${id(103)}','${id(11)}',now()+interval '20 days','Example later'),('${id(304)}','${id(104)}','${id(11)}',now()+interval '1 hour','Example paused'),('${id(305)}','${id(201)}','${id(21)}',now(),'Example other');`);
  const as=async(n:number,role='authenticated')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id(n+1),JSON.stringify({sub:id(n+1),session_id:id(n+2)})]);await db.exec('set role '+role);};
  const week=async()=>(await db.query<{v:{contact_id:string;name:string;version:number}[]}>('select public.contacts_week_r1(current_date+6) v')).rows[0].v;
  await as(11);assert.deepEqual((await week()).map(f=>f.name),['Jordan Example','Lena Example']);
  await db.query('select public.contacts_command_r3($1,$2,$3,$4,$5::jsonb)',[id(101),1,id(900),'complete',JSON.stringify({target:id(301)})]);
  assert.deepEqual((await week()).map(f=>f.name),['Lena Example']);
  await as(21);assert.deepEqual((await week()).map(f=>f.name),['Private Other']);
  await as(11,'anon');await denied(week,'42501');
 }finally{await db.close();}
});
