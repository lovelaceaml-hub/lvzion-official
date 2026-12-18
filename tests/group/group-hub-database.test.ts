import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Focused checks for the Our Group areas (students, care, attendance, calendar) on the real migrations with
// the fictional seed only. A minimal stand-in for the Contacts table checks the no-Contacts fallback; the real link is
// tested against the Contacts migrations in group-contacts-link-database.test.ts. Stand-in loaded without the
// owner-activated Contacts migration. Never connects to any hosted service.
// Seed: Demo Group A has units A1 (Ava leads it, Eira, Gina) and A2 (Ben, Isla); Demo Group B has Cara (its leader), Devin, Hugo.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002';
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Hub={groupId:string|null;students:{id:string;name:string;stage:string;version:number;canEdit:boolean;contactLinked:boolean;teacherId:string}[];
 myContacts:{id:string;name:string}[];care:{id:string;title:string;status:string;version:number;canAssign:boolean;assigneeId:string|null;praying:{amen:number};leaders?:{id:string;name:string}[]|null}[];
 canManageServices:boolean;services:{id:string;present:number;absent:number;mine:string|null;roster:{memberId:string;status:string}[]}[];
 missedRecently:{memberId:string}[];events:{id:string;title:string;version:number;going:number;mine:string|null;goingNames:string[];canEdit:boolean}[]};

const receiptMigration='20261218010000_our_group_receipt_digest.sql';

for (const digestApplied of [true,false]) test(
  `Our Group database: students, contacts link, care privacy, attendance and calendar (receipt digest ${digestApplied?'applied':'pending'})`,
  async()=>{

 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const read=(as:number,group:string|null=null)=>{actor=as;return call<Hub>('select public.group_hub_workspace($1::uuid) v',[group]);};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string;version?:number}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&(digestApplied||p!==receiptMigration)&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  const empty=await db.query<{n:number}>('select (select count(*) from app_private.gg_students)+(select count(*) from app_private.gg_care)+(select count(*) from app_private.gg_events)+(select count(*) from app_private.gg_services) n');
  eq(Number(empty.rows[0].n),0,'nothing seeded');
  const name=await db.query<{d:string}>("select display_name d from app_private.app_modules where module_key='group-goals'");eq(name.rows[0].d,'Our Group');
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'hub-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'hub_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');
   -- Minimal stand-in for the Contacts records table (fictional).
   create schema contacts_private;
   create table contacts_private.records(id uuid primary key default gen_random_uuid(),owner_member_id uuid not null,display_name text not null,lifecycle text not null default 'new',archived_at timestamptz);
   insert into contacts_private.records(id,owner_member_id,display_name) values('c0000000-0000-4000-8000-000000000001','${mid(P.gina)}','Fictional Contact One'),
    ('c0000000-0000-4000-8000-000000000002','${mid(P.ben)}','Fictional Contact Two');`);
  const day=(await db.query<{d:string}>("select to_char(app_private.gg_today(),'YYYY-MM-DD') d")).rows[0].d;
  const shift=(n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
  await denied(()=>read(P.gina,groupB));

  // Students: own contacts only, whole group sees names, teacher and leaders edit.
  let h=await read(P.gina);eq(h.myContacts.map(c=>c.name),['Fictional Contact One'],'only my own contacts');
  const student=(extra:Record<string,unknown>={})=>({op:'student.save',studentId:null,expectedVersion:null,contactId:null,name:'Fictional Student',stage:'studying',lessons:3,nextStep:'Lesson 4',nextOn:shift(2),note:null,...extra});
  await denied(()=>cmd(P.gina,student({contactId:'c0000000-0000-4000-8000-000000000002'})));
  const s1=await cmd(P.gina,student({contactId:'c0000000-0000-4000-8000-000000000001'}));ok(s1.ok);
  const s2=await cmd(P.ben,student({name:'Fictional Student Two',stage:'met',nextOn:null,nextStep:null}));ok(s2.ok);
  await denied(()=>cmd(P.gina,student({name:'x'})),'23514');
  h=await read(P.eira);eq(h.students.map(s=>s.name),['Fictional Student','Fictional Student Two'],'the whole group sees names');
  eq(h.students.map(s=>s.canEdit),[false,false]);eq(h.students.find(s=>s.id===s1.id)?.contactLinked,false,'the link shows only to the teacher');
  eq((await read(P.cara)).students,[],'another group sees nothing');
  await denied(()=>cmd(P.eira,student({studentId:s1.id,expectedVersion:1})));
  h=await read(P.ava);eq(h.students.map(s=>s.canEdit),[true,false],'unit A1 leader edits A1 students only');
  await denied(()=>cmd(P.ava,student({studentId:s1.id,expectedVersion:1,contactId:'c0000000-0000-4000-8000-000000000002'})),'42501');
  const s1b=await cmd(P.ava,student({studentId:s1.id,expectedVersion:1,contactId:null,stage:'preparing',lessons:8}));eq(s1b.version,2);
  eq((await read(P.gina)).students.find(s=>s.id===s1.id)?.contactLinked,true,'a leader edit keeps the teacher\'s link');
  await denied(()=>cmd(P.gina,student({studentId:s1.id,expectedVersion:1,contactId:'c0000000-0000-4000-8000-000000000001'})),'40001');
  ok((await cmd(P.isla,{op:'student.archive',studentId:s2.id,expectedVersion:1})).ok,'group leader archives');
  eq((await read(P.gina)).students.length,1);
  // A unit leader placed in another group sees only their appointed unit's students.
  const s3=await cmd(P.ben,student({name:'Fictional Student Three'}));
  await db.exec(`insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at) values('${mid(P.hugo)}','unit_leader','${unitA2}',now()-interval '1 day')`);
  h=await read(P.hugo,groupA);eq(h.students.map(s=>s.id),[s3.id]);eq(h.care,[]);
  await db.exec(`update app_private.role_assignments set ended_at=clock_timestamp() where member_id='${mid(P.hugo)}' and role_key='unit_leader'`);

  // Care: prayer requests for the group; leaders-only needs stay with leaders, the creator and the assignee.
  const care=(extra:Record<string,unknown>={})=>({op:'care.save',careId:null,expectedVersion:null,groupId:groupA,kind:'prayer',aboutMemberId:null,title:'Fictional prayer request',details:null,visibility:'group',...extra});
  const c1=await cmd(P.eira,care());
  const c2=await cmd(P.eira,care({kind:'visit',title:'Fictional visit needed',aboutMemberId:mid(P.gina),visibility:'leaders'}));
  await denied(()=>cmd(P.cara,care()));
  await denied(()=>cmd(P.eira,care({aboutMemberId:mid(P.cara)})));
  h=await read(P.ben);eq(h.care.map(c=>c.title),['Fictional prayer request'],'unit A2 member sees only the shared request');
  h=await read(P.ava);eq(h.care.map(c=>c.title).sort(),['Fictional prayer request','Fictional visit needed'],'unit A1 leader sees the A1 need');
  ok(h.care.find(c=>c.id===c2.id)?.canAssign);
  eq((await read(P.gina)).care.map(c=>c.title),['Fictional prayer request'],'the member it is about does not see a leaders-only need');
  // A group leader placed in A2 edits an A1 member's leaders-only item: it stays with unit A1.
  const c3=await cmd(P.eira,care({kind:'help',title:'Fictional help needed',visibility:'leaders'}));
  ok((await cmd(P.isla,care({careId:c3.id,expectedVersion:1,kind:'help',title:'Fictional help needed, edited',visibility:'leaders'}))).ok);
  ok((await read(P.ava)).care.some(c=>c.id===c3.id),'unit A1 leader still sees it');
  await denied(()=>cmd(P.ben,{op:'care.assign',careId:c2.id,expectedVersion:1,assigneeId:mid(P.ben)}));
  await denied(()=>cmd(P.ava,{op:'care.assign',careId:c2.id,expectedVersion:1,assigneeId:mid(P.cara)}));
  // Follow-ups (one app plan og-d02 b): a leaders-only item goes only to a leader over it.
  const offered=(await read(P.ava)).care.find(c=>c.id===c2.id)?.leaders?.map(l=>l.id)??[];
  ok(offered.includes(mid(P.ava))&&offered.includes(mid(P.isla))&&!offered.includes(mid(P.ben)),'the assign list holds only leaders over it');
  eq((await read(P.ava)).care.find(c=>c.id===c1.id)?.leaders??null,null,'a group item sends no leader list');
  await denied(()=>cmd(P.ava,{op:'care.assign',careId:c2.id,expectedVersion:1,assigneeId:mid(P.ben)}));
  ok((await cmd(P.ava,{op:'care.assign',careId:c2.id,expectedVersion:1,assigneeId:mid(P.isla)})).ok);
  ok((await cmd(P.isla,{op:'care.status',careId:c2.id,expectedVersion:2,status:'done'})).ok,'the assigned leader marks it done');
  await db.exec(`update app_private.role_assignments set ended_at=clock_timestamp()
    where member_id='${mid(P.isla)}' and role_key='group_leader' and group_id='${groupA}' and ended_at is null`);
  const formerLeader=await read(P.isla);
  ok(formerLeader.care.some(c=>c.id===c1.id),'group placement retains access to shared care');
  ok(!formerLeader.care.some(c=>c.id===c2.id),'leaders-only follow-up requires a current appointment');
  await denied(()=>cmd(P.isla,{op:'care.status',careId:c2.id,expectedVersion:3,status:'open'}));
  await denied(()=>cmd(P.isla,{op:'care.pray',careId:c2.id,on:true}));
  ok((await read(P.ava)).care.some(c=>c.id===c2.id),'the current unit leader retains access');
  ok((await cmd(P.eira,{op:'care.status',careId:c2.id,expectedVersion:3,status:'open'})).ok,'the creator retains completion authority');
  ok((await cmd(P.ava,{op:'care.assign',careId:c2.id,expectedVersion:4,assigneeId:mid(P.ava)})).ok,'the current leader can take over');
  await db.exec(`insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
    values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 second')`);
  ok((await read(P.isla)).care.some(c=>c.id===c2.id),'a current group appointment grants access');

  // A group item may go to any member; making it leaders-only drops an assignee who is not a leader over it.
  const c4=await cmd(P.eira,care({kind:'visit',title:'Fictional group visit',visibility:'group'}));
  ok((await cmd(P.ava,{op:'care.assign',careId:c4.id,expectedVersion:1,assigneeId:mid(P.ben)})).ok);
  h=await read(P.ben);eq(h.care.find(c=>c.id===c4.id)?.assigneeId,mid(P.ben),'the assignee is shown');
  ok((await cmd(P.ben,{op:'care.status',careId:c4.id,expectedVersion:2,status:'done'})).ok,'a member assignee may complete shared care');
  ok((await cmd(P.eira,care({careId:c4.id,expectedVersion:3,kind:'visit',title:'Fictional group visit',visibility:'leaders'}))).ok);
  eq((await db.query<{a:string|null}>(`select assignee_id a from app_private.gg_care where id='${c4.id}'`)).rows[0].a,null,'a member assignee is dropped when it becomes leaders-only');
  ok(!(await read(P.ben)).care.some(c=>c.id===c4.id),'and no longer sees it');
  await denied(()=>cmd(P.ben,{op:'care.status',careId:c1.id,expectedVersion:1,status:'done'}),'42501');
  await cmd(P.ben,{op:'care.pray',careId:c1.id,on:true});await cmd(P.gina,{op:'care.pray',careId:c1.id,on:true});
  eq((await read(P.isla)).care.find(c=>c.id===c1.id)?.praying.amen,2);
  await denied(()=>cmd(P.ben,{op:'care.remove',careId:c1.id,expectedVersion:1}));

  // Attendance: the group leader lists services; leaders mark their people; members check in on the day only.
  await denied(()=>cmd(P.ava,{op:'service.create',groupId:groupA,date:day,title:'Fictional service'}));
  const sv1=await cmd(P.isla,{op:'service.create',groupId:groupA,date:shift(-7),title:'Fictional service one'});
  const sv2=await cmd(P.isla,{op:'service.create',groupId:groupA,date:day,title:'Fictional service two'});
  const sv3=await cmd(P.isla,{op:'service.create',groupId:groupA,date:shift(50),title:'Fictional later service'});
  ok((await read(P.isla)).services.some(s=>s.id===sv3.id),'services up to 60 days ahead stay listed');
  await db.exec(`insert into app_private.gg_services(group_id,service_on,title,created_by) select '${groupA}',app_private.gg_today()+n,'Fictional future '||n,'${mid(P.isla)}' from generate_series(1,40) n where n<=60`);
  ok((await read(P.isla)).services.some(s=>s.id===sv2.id),'many future services never hide today\'s');
  await db.exec(`delete from app_private.gg_services where title like 'Fictional future %'`);
  const mark=(as:number,service:string,member:number,status:string|null)=>cmd(as,{op:'attendance.mark',serviceId:service,memberId:mid(member),status});
  await mark(P.ava,sv1.id,P.gina,'absent');await mark(P.ava,sv2.id,P.gina,'absent');await mark(P.isla,sv2.id,P.ben,'present');
  await denied(()=>mark(P.ava,sv2.id,P.ben,'absent'));
  await denied(()=>mark(P.eira,sv1.id,P.eira,'present'));
  ok((await mark(P.eira,sv2.id,P.eira,'present')).ok,'self check-in on the day');
  await denied(()=>mark(P.eira,sv2.id,P.eira,'excused'));
  await denied(()=>mark(P.eira,sv2.id,P.eira,null));
  await denied(()=>mark(P.cara,sv2.id,P.gina,'present'));
  h=await read(P.gina);const today=h.services.find(s=>s.id===sv2.id)!;eq([today.present,today.absent,today.mine],[2,1,'absent']);eq(today.roster,[],'members see counts, not others');
  h=await read(P.ava);eq(h.services.find(s=>s.id===sv2.id)!.roster.map(r=>r.memberId).sort(),[mid(P.eira),mid(P.gina)].sort(),'unit leader sees their unit only');
  eq(h.missedRecently.map(m=>m.memberId),[mid(P.gina)],'missed the last two services');
  eq((await read(P.ben)).missedRecently,[]);
  ok((await read(P.isla)).canManageServices);

  // A unit leader from another group (Hugo, leads A2): A2-only attendance counts, care for A2 members only.
  await db.exec(`update app_private.role_assignments set ended_at=null where member_id='${mid(P.hugo)}' and role_key='unit_leader'`);
  h=await read(P.hugo,groupA);const scoped=h.services.find(s=>s.id===sv2.id)!;eq([scoped.present,scoped.absent],[1,0],'counts only unit A2');
  const hc=await cmd(P.hugo,care({kind:'call',title:'Fictional call for Ben',aboutMemberId:mid(P.ben),visibility:'leaders'}));ok(hc.ok);
  await denied(()=>cmd(P.hugo,care({kind:'call',title:'Fictional call for Gina',aboutMemberId:mid(P.gina),visibility:'leaders'})));
  await denied(()=>cmd(P.hugo,care({title:'Fictional group request'})));
  ok((await cmd(P.hugo,care({careId:hc.id,expectedVersion:1,kind:'call',title:'Fictional call for Ben, edited',aboutMemberId:mid(P.ben),visibility:'leaders'}))).ok,'edits their unit care');
  await denied(()=>cmd(P.hugo,{op:'care.assign',careId:hc.id,expectedVersion:2,assigneeId:mid(P.gina)}));
  await denied(()=>cmd(P.hugo,{op:'care.assign',careId:hc.id,expectedVersion:2,assigneeId:mid(P.ben)}));
  ok((await cmd(P.hugo,{op:'care.assign',careId:hc.id,expectedVersion:2,assigneeId:mid(P.hugo)})).ok,'a unit leader takes their own unit follow-up');
  await db.exec(`update app_private.role_assignments set ended_at=clock_timestamp() where member_id='${mid(P.hugo)}' and role_key='unit_leader'`);

  // Calendar: group events for everyone; unit events for that unit; answers and cancel.
  const event=(extra:Record<string,unknown>={})=>({op:'event.save',eventId:null,expectedVersion:null,groupId:groupA,unitId:null,kind:'preaching',title:'Fictional outing',date:shift(3),startTime:'10:00',endTime:'12:00',place:'Fictional Park',details:null,...extra});
  const e1=await cmd(P.gina,event());
  const e2=await cmd(P.ava,event({unitId:unitA1,kind:'study',title:'Fictional unit study'}));
  await denied(()=>cmd(P.ben,event({unitId:unitA1})));
  await denied(()=>cmd(P.gina,event({startTime:'12:00',endTime:'10:00'})),'23514');
  await denied(()=>cmd(P.cara,event()));
  const far=await cmd(P.gina,event({title:'Fictional far event',date:shift(300)}));
  ok((await read(P.gina)).events.some(e=>e.id===far.id),'events up to a year ahead stay visible');
  h=await read(P.ben);eq(h.events.map(e=>e.title),['Fictional outing','Fictional far event'],'unit A2 does not see the A1 event');
  await cmd(P.ben,{op:'rsvp',eventId:e1.id,answer:'going'});await cmd(P.eira,{op:'rsvp',eventId:e1.id,answer:'maybe'});
  await denied(()=>cmd(P.ben,{op:'rsvp',eventId:e2.id,answer:'going'}));
  h=await read(P.isla);const outing=h.events.find(e=>e.id===e1.id)!;eq([outing.going,outing.goingNames],[1,['Ben Example']]);
  ok(h.events.some(e=>e.id===e2.id),'group leader sees unit events');
  await denied(()=>cmd(P.ben,{op:'event.cancel',eventId:e1.id,expectedVersion:1}));
  ok((await cmd(P.isla,{op:'event.cancel',eventId:e1.id,expectedVersion:1})).ok);
  ok(!(await read(P.ben)).events.some(e=>e.id===e1.id));

  // Retry with the same request id replays; private tables stay closed.
  const requestId=randomUUID();actor=P.gina;
  const first=await call<{id:string}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({requestId,...care({title:'Fictional retry'})})]);
  const again=await call<{id:string}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({requestId,...care({title:'Fictional retry'})})]);
  eq(first.id,again.id);
  if(!digestApplied){
   await db.exec(await readFile('supabase/migrations/'+receiptMigration,'utf8'));
   const after=await call<{id:string}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({requestId,...care({title:'Fictional retry'})})]);
   eq(first.id,after.id,'late receipt migration preserves replay after the Care change');
   ok(!(await read(P.ben)).care.some(c=>c.id===c2.id),'late receipt migration preserves Care scoping');
  }
  await assert.rejects(call('select count(*) v from app_private.gg_students'),(e:unknown)=>(e as {code?:string}).code==='42501');checks++;
  const rls=await db.query<{n:number}>("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relname like 'gg\\_%' and c.relkind='r' and c.relrowsecurity");
  eq(rls.rows[0].n,14); // Includes the private prayer counts and receipts tables.
  console.log(`Our Group database assertions: ${checks}`);
 }finally{await db.close();}
});
