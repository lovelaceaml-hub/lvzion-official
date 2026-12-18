import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {parseList,parseRecord,parseToday,parseStudies,parsePeople} from '../lib/contacts/server-contract.ts';
// Contacts, the Bible study half (migration 20261218194500_contacts_ministry): activity log, lessons, quiet days,
// planned studies, server search and counts, phone history and sharing with chosen members.
// Disposable embedded PostgreSQL with fictional people only. No URL, password or hosted project is used.
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const pilot='20261014224708_contacts_private_owner_pilot_v1.sql';
const OWNER=1,PARTNER=2,SECOND=3,STRANGER=4,NOACCOUNT=5;
const member=(n:number)=>id(100+n),auth=(n:number)=>id(200+n),session=(n:number)=>id(300+n);
const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn,(e:unknown)=>{assert.equal((e as {code?:string}).code,code,String(e));return true;});};

type Summary={id:string;version:number;name:string;role:'owner'|'shared';owner_name:string|null;phone:string|null;quiet_days:number;progress:Record<string,number[]>;shared_count:number;next:{id:string;kind:string;mine:boolean}|null;lifecycle:string};
type List={member_id:string;quiet_setting:number;counts:Record<string,number>;contacts:Summary[];more:boolean};
type Record_=Summary&{activities:{id:string;kind:string;outcome:string|null;author_name:string;lessons:{course:string;lesson:number}[]}[];notes:{text:string;author_name:string}[];follow_ups:{id:string;state:string;kind:string;reason:string|null;lessons:number[]|null}[];phone_changes:{old:string|null}[];shares:{member:string;name:string}[];activity_total:number};

test('Contacts Bible study half: log, lessons, quiet days, studies, search, phone history and sharing',async t=>{
 const db=new PGlite();
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!==pilot&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<pilot).map(p=>'supabase/migrations/'+p)])await db.exec(await readFile(p,'utf8'));
  // Fictional people: 1 owner (bootstrap account), 2 and 3 partners, 4 a stranger, 5 a member with no sign-in.
  for(const n of [OWNER,PARTNER,SECOND,STRANGER]){
   await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[auth(n),'fake-'+n+'@example.invalid']);
   await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session(n),auth(n)]);
  }
  for(const n of [OWNER,PARTNER,SECOND,STRANGER,NOACCOUNT])await db.query("insert into public.members(id,display_name,status) values($1,$2,'intake')",[member(n),'Fictional Person '+n]);
  for(const n of [OWNER,PARTNER,SECOND,STRANGER])await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',[member(n),auth(n),'fake_'+n]);
  await db.query('insert into app_private.bootstrap_receipts(auth_user_id) values($1)',[auth(OWNER)]);
  await db.query("insert into app_private.role_assignments(member_id,role_key,appointed_by) values($1,'member_administrator',$1)",[member(OWNER)]);
  await db.exec(await readFile('supabase/migrations/'+pilot,'utf8'));
  for(const p of all.filter(p=>p>pilot))await db.exec(await readFile('supabase/migrations/'+p,'utf8'));

  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[auth(n),JSON.stringify({sub:auth(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  let request=1000;
  const versions=new Map<string,number>();
  const cmd=async(contact:string,op:string,data:Record<string,string>={},rid=id(++request))=>{
   const r=await one<{id:string;version:number}>('select public.contacts_command_r3($1,$2,$3,$4,$5::jsonb) v',[contact,versions.get(contact)??0,rid,op,JSON.stringify(data)]);
   versions.set(contact,r.version);return r;
  };
  // Every read also goes through the browser projection, so the SQL and the TypeScript contract cannot drift apart.
  const list=async(query:string|null=null,filter='open',afterName:string|null=null,afterId:string|null=null)=>{const v=await one<List>('select public.contacts_list_r1($1,$2,$3,$4) v',[query,filter,afterName,afterId]);parseList(v);return v;};
  const record=async(contact:string)=>{const v=await one<Record_>('select public.contacts_record_r1($1) v',[contact]);parseRecord(v);return v;};
  const ago=(days:number)=>new Date(Date.now()-days*86400000).toISOString();
  const laDay=(daysAgo:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date(Date.now()-daysAgo*86400000));
  const soon=(days:number)=>new Date(Date.now()+days*86400000).toISOString();
  const A=id(501),B=id(502),C=id(503);

  await t.test('new tables are closed to browser roles and the entry points need a member',async()=>{
   await as(OWNER);
   for(const table of ['activities','activity_lessons','activity_removals','member_settings','phone_changes','courses','shares'])await denied(()=>db.query('select * from contacts_private.'+table));
   await denied(()=>db.query('select contacts_private.quiet_days($1)',[A]));
   await admin();await db.exec("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','{}',false)");await db.exec('set role anon');
   await denied(()=>db.query('select public.contacts_list_r1()'));
   await denied(()=>db.query('select public.contacts_today_r1()'));
  });

  await t.test('create with where met, log activity, lessons and progress',async()=>{
   await as(OWNER);
   await cmd(A,'create',{name:'Fictional Andrea',phone:'702-555-0101',preferred:'text',met_at:'Fictional park',met_with:'Fictional helper',met_on:laDay(20)});
   await cmd(B,'create',{name:'Fictional Bruno'});
   await cmd(C,'create',{name:'Fictional Celia',phone:'702-555-0303'});
   let a=await record(A);
   assert.equal(a.quiet_days,20);assert.equal(a.lifecycle,'new');assert.equal(a.role,'owner');
   await cmd(A,'log',{kind:'call',outcome:'answered',at:ago(2)});
   await cmd(A,'log',{kind:'study',mode:'virtual',course:'ea',lessons:'1,2',response:'4',text:'Fictional note on a study',at:ago(1)});
   await cmd(A,'log',{kind:'study',course:'sm',lessons:'5'});
   a=await record(A);
   assert.equal(a.lifecycle,'active','first real contact moves a new contact to active');
   assert.equal(a.quiet_days,0);
   assert.deepEqual(a.progress,{ea:[1,2],sm:[5]});
   assert.equal(a.activity_total,3);
   assert.equal(a.activities[0].author_name,'Fictional Person 1');
   // Invalid entries are refused.
   for(const bad of [{kind:'call'},{kind:'call',outcome:'replied'},{kind:'text',outcome:'replied',mode:'virtual'},{kind:'study',course:'ea',lessons:'51'},
    {kind:'study',course:'zz',lessons:'1'},{kind:'study',course:'ea'},{kind:'visit',course:'ea',lessons:'1'},{kind:'church',response:'6'},{kind:'church',at:soon(1)},{kind:'church',at:'2020-01-01T00:00:00Z'}])
    await denied(()=>cmd(A,'log',bad as unknown as Record<string,string>),'22023').catch(e=>{throw new Error(JSON.stringify(bad)+String(e));});
   // Removing a wrong entry: progress follows the log.
   const sm=a.activities.find(x=>x.lessons.some(l=>l.course==='sm'))!;
   await cmd(A,'remove-log',{target:sm.id});
   a=await record(A);
   assert.deepEqual(a.progress,{ea:[1,2]});assert.equal(a.activity_total,2);
   assert.equal((await admin(),await one<number>('select count(*)::int v from contacts_private.activities')),3,'nothing deleted');
   await as(OWNER);
   await denied(()=>db.query('update contacts_private.activities set note=null'));
  });

  await t.test('editable phone keeps the earlier number',async()=>{
   await as(OWNER);
   await cmd(A,'edit',{phone:'702-555-0199'});
   const a=await record(A);
   assert.equal(a.phone,'702-555-0199');assert.deepEqual(a.phone_changes.map(p=>p.old),['702-555-0101']);
   await cmd(A,'edit',{name:'Fictional Andrea'});
   assert.equal((await record(A)).phone_changes.length,1,'a change without a new phone adds no history');
   await denied(()=>cmd(A,'edit',{phone:'1'}),'22023');
  });

  await t.test('quiet days use the member setting and only real contact resets them',async()=>{
   await as(OWNER);
   let l=await list(null,'quiet');
   assert.equal(l.quiet_setting,7);
   assert.deepEqual(l.contacts.map(c=>c.name),[],'brand-new contacts are not quiet yet');
   await admin();await db.query("update contacts_private.records set created_at=now()-interval '9 days' where id in ($1,$2)",[B,C]);
   await as(OWNER);
   l=await list(null,'quiet');
   assert.deepEqual(l.contacts.map(c=>c.name),['Fictional Bruno','Fictional Celia']);
   assert.equal(l.counts.quiet,2);
   await cmd(B,'schedule',{target:member(OWNER),due:soon(2),text:'Fictional study',kind:'study',course:'ea',lessons:'3'});
   l=await list(null,'quiet');
   assert.equal(l.counts.quiet,2,'scheduling is not contact');
   assert.deepEqual(await one('select public.contacts_settings_r1(10) v'),{quiet_days:10});
   l=await list(null,'quiet');assert.equal(l.counts.quiet,0);
   await denied(()=>db.query('select public.contacts_settings_r1(0)'),'22023');
   await db.query('select public.contacts_settings_r1(7)');
  });

  await t.test('today, planned studies and the studies screen',async()=>{
   await as(OWNER);
   const today=await one<{next:{name:string;kind:string;lessons:number[]}[];quiet:Summary[];week:Record<string,number>}>('select public.contacts_today_r1() v');
   parseToday(today);
   assert.deepEqual(today.next.map(n=>[n.name,n.kind,n.lessons]),[['Fictional Bruno','study',[3]]]);
   assert.deepEqual(today.quiet.map(q=>q.name),['Fictional Bruno','Fictional Celia']);
   assert.equal(today.week.studies,1,'one study in the last 7 days (the removed one does not count)');
   assert.equal(today.week.reach_outs,1);
   const studies=await one<{recent:{name:string}[];progress:{name:string;progress:Record<string,number[]>}[]}>('select public.contacts_studies_r1() v');
   parseStudies(studies);
   assert.deepEqual(studies.recent.map(s=>s.name),['Fictional Andrea']);
   assert.deepEqual(studies.progress.map(p=>[p.name,p.progress]),[['Fictional Andrea',{ea:[1,2]}]]);
   await denied(()=>cmd(C,'schedule',{target:member(OWNER),due:soon(1),text:'x',mode:'virtual'}),'22023');
   await denied(()=>cmd(C,'schedule',{target:member(OWNER),due:soon(1),text:'x',kind:'study',course:'pa',lessons:'99'}),'22023');
  });

  await t.test('search and counts cover every contact, with pages of 100',async()=>{
   await as(OWNER);
   for(let i=0;i<105;i++){const c=id(600+i);await cmd(c,'create',{name:'Fictional Zed '+String(i).padStart(3,'0'),phone:'702-555-'+String(1000+i)});}
   let l=await list();
   assert.equal(l.counts.open,108);assert.equal(l.contacts.length,100);assert.equal(l.more,true);
   const last=l.contacts[99];
   const next=await list(null,'open',last.name,last.id);
   assert.equal(next.contacts.length,8);assert.equal(next.more,false);
   l=await list('zed 104');assert.deepEqual(l.contacts.map(c=>c.name),['Fictional Zed 104']);
   l=await list('5551104');assert.deepEqual(l.contacts.map(c=>c.name),['Fictional Zed 104'],'search by phone digits');
   await denied(()=>list(null,'everyone'),'22023');
  });

  await t.test('sharing: owner picks members, they see everything and may log, nobody passes it on',async()=>{
   await as(OWNER);
   const people=await one<{id:string;name:string}[]>("select public.contacts_people_r1('fictional person') v");
   assert.deepEqual(people.map(p=>p.id),[member(PARTNER),member(SECOND),member(STRANGER)],'only members with a sign-in, never yourself');
   assert.deepEqual(Object.keys(people[0]).sort(),['id','name']);parsePeople(people);
   await denied(()=>db.query("select public.contacts_people_r1('f')"),'22023');
   await cmd(A,'interact',{text:'Fictional owner note',visibility:'author'});
   await cmd(A,'share',{target:member(PARTNER)});
   await cmd(A,'share',{target:member(SECOND)});
   await denied(()=>cmd(A,'share',{target:member(PARTNER)}),'40001');
   await denied(()=>cmd(A,'share',{target:member(NOACCOUNT)}));
   await denied(()=>cmd(A,'share',{target:member(OWNER)}));
   assert.deepEqual((await record(A)).shares.map(s=>s.member),[member(PARTNER),member(SECOND)]);

   await as(PARTNER);
   let l=await list(null,'shared');
   assert.deepEqual(l.contacts.map(c=>[c.name,c.role,c.owner_name]),[['Fictional Andrea','shared','Fictional Person 1']]);
   const a=await record(A);
   assert.equal(a.phone,'702-555-0199');assert.deepEqual(a.notes.map(n=>n.text),['Fictional owner note']);
   assert.deepEqual(a.shares,[],'a shared member does not see the share list');
   versions.set(A,a.version);
   await cmd(A,'log',{kind:'text',outcome:'replied'});
   await cmd(A,'interact',{text:'Fictional partner note',visibility:'collaborators'});
   await cmd(A,'schedule',{target:member(PARTNER),due:soon(3),text:'Fictional study with partner',kind:'study'});
   for(const op of ['share','revoke'])await denied(()=>cmd(A,op,{target:member(STRANGER)}));
   for(const [op,data] of [['edit',{phone:'702-555-0000'}],['status',{lifecycle:'paused'}],['dnc',{}],['archive',{}]] as const)await denied(()=>cmd(A,op,data as Record<string,string>));
   await denied(()=>cmd(A,'schedule',{target:member(OWNER),due:soon(3),text:'x'}));
   assert.equal((await one<{id:string}[]>("select public.contacts_week_r1(((now()+interval '5 days') at time zone 'America/Los_Angeles')::date) v")).length,1,'My Week shows the partner their own next step');
   // Remove the owner's activity: only the author or the owner may.
   const ownerCall=(await record(A)).activities.find(x=>x.kind==='call')!;
   await denied(()=>cmd(A,'remove-log',{target:ownerCall.id}));

   await as(STRANGER);
   assert.equal((await list(null,'all')).contacts.length,0);
   await denied(()=>record(A));
   versions.set(A,(await (async()=>{await admin();return one<number>('select version::int v from contacts_private.records where id=$1',[A]);})()));
   await as(STRANGER);
   await denied(()=>cmd(A,'log',{kind:'church'}));

   await as(OWNER);
   const owned=await record(A);
   assert.equal(owned.notes.length,2);assert.equal(owned.activities[0].author_name,'Fictional Person 2');
   assert.equal(owned.next?.mine,false);
   versions.set(A,owned.version);
   await cmd(A,'revoke',{target:member(PARTNER)});
   const after=await record(A);
   assert.equal(after.follow_ups.find(f=>f.kind==='study')?.reason,'share_removed','their open next step is cancelled');
   assert.deepEqual(after.shares.map(s=>s.member),[member(SECOND)]);
   await as(PARTNER);
   await denied(()=>record(A));
   assert.equal((await list(null,'all')).contacts.length,0,'access ends at once');
   assert.equal((await one<unknown[]>("select public.contacts_week_r1(((now()+interval '5 days') at time zone 'America/Los_Angeles')::date) v")).length,0);
   // The old owner-only reads still refuse a shared member.
   await as(SECOND);
   await denied(()=>db.query('select public.contacts_detail_r3($1)',[A]));
   assert.equal((await one<{contacts:unknown[]}>('select public.contacts_workspace_r3(null) v')).contacts.length,0);
   // Do not contact stops logging for everyone.
   await as(OWNER);
   versions.set(A,(await record(A)).version);
   await cmd(A,'dnc');
   await as(SECOND);versions.set(A,(await record(A)).version);
   await denied(()=>cmd(A,'log',{kind:'church'}));
  });

  await t.test('Little reads and writes only the member’s own contacts',async()=>{
   const own=id(505), shared=id(506);
   const through="((now()+interval '5 days') at time zone 'America/Los_Angeles')::date";
   const week=()=>one<{contact_id:string}[]>(`select public.contacts_week_r1(${through}) v`);
   const agenda=()=>one<{id:string;title:string;href:string;delivery_enabled:boolean}[]>('select public.contacts_little_agenda_r1() v');
   const little=async(contact:string,op:string,data:Record<string,string>={},rid=id(++request),version=versions.get(contact)??0)=>{
    const receipt=await one<{id:string;version:number}>('select public.contacts_little_command_r1($1,$2,$3,$4,$5::jsonb) v',
     [contact,version,rid,op,JSON.stringify(data)]);
    versions.set(contact,receipt.version);
    return receipt;
   };

   await as(PARTNER);
   const createRequest=id(++request);
   const ownData={name:'Fictional Little contact',phone:'702-555-0111'};
   const created=await little(own,'create',ownData,createRequest);
   assert.deepEqual(await little(own,'create',ownData,createRequest,0),created);
   await denied(()=>little(own,'create',{...ownData,name:'Changed fictional request'},createRequest,0),'40001');
   assert.equal((await record(own)).role,'owner');
   assert.equal((await record(own)).version,created.version);
   await little(own,'interact',{text:'Fictional private note',visibility:'author'});
   await little(own,'schedule',{target:member(PARTNER),due:soon(3),text:'Fictional private plan',kind:'study'});
   const ownStep=(await record(own)).next!.id;
   await denied(()=>little(own,'share',{target:member(STRANGER)}),'22023');

   await as(OWNER);
   const sharedData={name:'Fictional shared study contact'};
   const sharedRequest=id(++request);
   await little(shared,'create',sharedData,sharedRequest);
   await cmd(shared,'share',{target:member(PARTNER)});
   await cmd(shared,'share',{target:member(SECOND)});

   await as(PARTNER);
   await denied(()=>little(shared,'create',sharedData,sharedRequest,0));
   await cmd(shared,'interact',{text:'Fictional collaborator note',visibility:'collaborators'});
   await cmd(shared,'schedule',{target:member(PARTNER),due:soon(2),text:'Fictional shared plan',kind:'study'});
   const sharedStep=(await record(shared)).next!.id;
   assert.deepEqual((await week()).map(row=>row.contact_id),[shared,own]);
   const appAgenda=await one<{id:string}[]>('select public.contacts_agenda_r3() v');
   assert.deepEqual(appAgenda.map(row=>row.id),[sharedStep,ownStep]);
   assert.deepEqual(await agenda(),[{id:ownStep,title:'Private Contacts activity',href:'/modules/contacts',delivery_enabled:false}]);
   await denied(()=>little(shared,'log',{kind:'church'}));
   await denied(()=>little(shared,'complete',{target:sharedStep}));
   await little(own,'complete',{target:ownStep});
   assert.deepEqual(await agenda(),[]);
   assert.deepEqual((await week()).map(row=>row.contact_id),[shared]);
   const ownPlanId=id(++request), ownMoveId=id(++request);
   await little(own,'schedule',{target:member(PARTNER),due:soon(3),text:'Fictional follow-up'},ownPlanId);
   await little(own,'reschedule',{target:ownPlanId,due:soon(4)},ownMoveId);
   assert.equal((await record(own)).next?.id,ownMoveId);
   await little(own,'cancel-followup',{target:ownMoveId});
   assert.equal((await record(own)).next,null);

   await as(STRANGER);
   assert.deepEqual(await agenda(),[]);
   await denied(()=>little(shared,'log',{kind:'church'}));

   await as(OWNER);
   for(const op of ['complete','reschedule','cancel-followup']){
    const data:Record<string,string>=op==='reschedule'?{target:sharedStep,due:soon(3)}:{target:sharedStep};
    await denied(()=>little(shared,op,data));
   }
   assert.equal((await record(shared)).next?.id,sharedStep);
   await little(shared,'log',{kind:'church'});
   const moved=await cmd(shared,'reschedule',{target:sharedStep,due:soon(3)});
   assert.equal((await record(shared)).version,moved.version,'regular Contacts can still move a collaborator’s step');
   await cmd(shared,'revoke',{target:member(PARTNER)});

   await as(PARTNER);
   assert.deepEqual(await agenda(),[]);
   assert.deepEqual(await week(),[]);
   await denied(()=>little(shared,'log',{kind:'church'}));
   await denied(()=>cmd(shared,'log',{kind:'church'}));

   await as(SECOND);
   assert.deepEqual(await agenda(),[]);
   await denied(()=>little(shared,'log',{kind:'church'}));
   await cmd(shared,'log',{kind:'church'});
   assert.equal((await record(shared)).activity_total,2);

   await admin();
   await db.exec('set role anon');
   await denied(()=>agenda());
   await denied(()=>little(id(507),'create',{name:'Fictional anonymous contact'}));
  });

  await t.test('Little confirms only an exact committed receipt on its own contact and step',async()=>{
   const contact=id(508), requestId=id(9980), planId=id(9981), completionId=id(9982);
   const lookup=(cid:string,version:number,rid:string,op:string,data:Record<string,string>)=>
    one<boolean>('select public.contacts_little_receipt_r1($1,$2,$3,$4,$5::jsonb) v',[cid,version,rid,op,JSON.stringify(data)]);
   const commit=(cid:string,version:number,rid:string,op:string,data:Record<string,string>)=>
    one<{id:string;version:number}>('select public.contacts_little_command_r1($1,$2,$3,$4,$5::jsonb) v',[cid,version,rid,op,JSON.stringify(data)]);
   const create={name:'Fictional receipt contact',phone:'702-555-0121'};
   const plan={text:'Fictional next step',target:member(OWNER),due:soon(2)};

   await as(OWNER);
   assert.equal(await lookup(contact,0,requestId,'create',create),false);
   const created=await commit(contact,0,requestId,'create',create);
   assert.equal(await lookup(contact,0,requestId,'create',create),true);
   assert.equal(await lookup(contact,created.version,requestId,'create',create),false);
   assert.equal(await lookup(contact,0,requestId,'interact',create),false);
   assert.equal(await lookup(contact,0,requestId,'create',{...create,phone:'702-555-0122'}),false);
   assert.equal(await lookup(contact,0,id(9983),'create',create),false);
   assert.equal(await lookup(A,0,requestId,'create',create),false);

   const planned=await commit(contact,created.version,planId,'schedule',plan);
   const step={target:planId};
   assert.equal(await lookup(contact,planned.version,completionId,'complete',step),false);
   const completed=await commit(contact,planned.version,completionId,'complete',step);
   assert.equal(await lookup(contact,planned.version,completionId,'complete',step),true,'settle after losing the completed response');
   assert.equal((await record(contact)).version,completed.version,'checking a receipt does not change the record');

   versions.set(contact,completed.version);
   await cmd(contact,'share',{target:member(PARTNER)});
   await as(PARTNER);
   assert.equal(await lookup(contact,0,requestId,'create',create),false);
   const collaboratorPlanId=id(9984);
   const collaboratorPlan={...plan,target:member(PARTNER)};
   const beforeCollaboratorPlan=versions.get(contact)!;
   await cmd(contact,'schedule',collaboratorPlan,collaboratorPlanId);
   await as(OWNER);
   assert.equal(await lookup(contact,beforeCollaboratorPlan,collaboratorPlanId,'schedule',collaboratorPlan),false,'the owner cannot look up a collaborator’s receipt');
   const collaboratorVersion=versions.get(contact)!;
   const completion={target:collaboratorPlanId};
   const regularRequest=id(9985);
   await cmd(contact,'complete',completion,regularRequest);
   assert.equal(await lookup(contact,collaboratorVersion,regularRequest,'complete',completion),false,'regular Contacts receipt is outside Little’s step scope');
   await cmd(contact,'revoke',{target:member(PARTNER)});
   await as(PARTNER);
   assert.equal(await lookup(contact,0,requestId,'create',create),false);
   await as(STRANGER);
   assert.equal(await lookup(contact,0,requestId,'create',create),false);

   await admin();
   const grants=await one<{anon:boolean;authenticated:boolean;service:boolean}[]>(`
    select jsonb_agg(jsonb_build_object(
     'anon',has_function_privilege('anon',p.oid,'execute'),
     'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
     'service',has_function_privilege('service_role',p.oid,'execute')
    )) v from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
     ('contacts_little_agenda_r1','contacts_little_command_r1','contacts_little_receipt_r1')
   `);
   assert.deepEqual(grants,Array(3).fill({anon:false,authenticated:true,service:false}));
   await db.exec('set role anon');
   await denied(()=>lookup(contact,0,requestId,'create',create));
  });

  await t.test('every change is audited once and receipts make retries safe',async()=>{
   await as(OWNER);
   const rid=id(9999);versions.set(C,(await record(C)).version);
   const first=await cmd(C,'log',{kind:'visit'},rid);
   versions.set(C,first.version-1);
   assert.equal((await cmd(C,'log',{kind:'visit'},rid)).version,first.version,'identical retry');
   await admin();
   assert.equal(await one<number>("select count(*)::int v from contacts_private.audit_events where operation='log' and contact_id=$1",[C]),1);
   assert.equal(await one<number>("select count(*)::int v from contacts_private.activities where contact_id=$1",[C]),1);
  });
 }finally{await db.close();}
});
