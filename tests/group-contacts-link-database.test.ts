import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
// Our Group students linked to the real Contacts module (og-p04, migration 20261219044000_group_contacts_former).
// Runs the owner-activated Contacts migrations themselves, not a stand-in. Disposable embedded PostgreSQL with
// fictional people only. No URL, password or hosted project is used.
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const pilot='20261014224708_contacts_private_owner_pilot_v1.sql';
const OWNER=1,PARTNER=2;
const member=(n:number)=>id(100+n),auth=(n:number)=>id(200+n),session=(n:number)=>id(300+n);
const GROUP=id(601),CATEGORY=id(602);
const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn,(e:unknown)=>{assert.equal((e as {code?:string}).code,code,String(e));return true;});};
type Hub={myContacts:{id:string;name:string}[];students:{id:string;name:string;version:number;contactLinked:boolean}[]};

test('Our Group students link only to the teacher\'s own Contacts records',async()=>{
 const db=new PGlite();
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!==pilot&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<pilot).map(p=>'supabase/migrations/'+p)])await db.exec(await readFile(p,'utf8'));
  for(const n of [OWNER,PARTNER]){
   await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[auth(n),'fake-link-'+n+'@example.invalid']);
   await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session(n),auth(n)]);
   await db.query("insert into public.members(id,display_name,status) values($1,$2,'intake')",[member(n),'Fictional Teacher '+n]);
   await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',[member(n),auth(n),'fake_link_'+n]);
  }
  await db.query('insert into app_private.bootstrap_receipts(auth_user_id) values($1)',[auth(OWNER)]);
  await db.query("insert into app_private.role_assignments(member_id,role_key,appointed_by) values($1,'member_administrator',$1)",[member(OWNER)]);
  await db.exec(await readFile('supabase/migrations/'+pilot,'utf8'));
  for(const p of all.filter(p=>p>pilot)){
   try{await db.exec(await readFile('supabase/migrations/'+p,'utf8'));}catch(e){throw Error(p+': '+(e as Error).message);}
  }
  await db.query("insert into public.age_categories(id,name) values($1,'Fictional Category')",[CATEGORY]);
  await db.query("insert into public.church_groups(id,age_category_id,name) values($1,$2,'Fictional Group')",[GROUP,CATEGORY]);
  for(const n of [OWNER,PARTNER])await db.query("insert into public.member_placements(member_id,group_id,started_at) values($1,$2,now()-interval '1 day')",[member(n),GROUP]);
  await db.query("update public.members set status='active' where id=any($1::uuid[])",[[member(OWNER),member(PARTNER)]]);

  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[auth(n),JSON.stringify({sub:auth(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const versions=new Map<string,number>();
  const contact=async(c:string,op:string,data:Record<string,string>={})=>{
   const r=await one<{id:string;version:number}>('select public.contacts_command_r3($1,$2,$3,$4,$5::jsonb) v',[c,versions.get(c)??0,randomUUID(),op,JSON.stringify(data)]);
   versions.set(c,r.version);return r;
  };
  const hub=()=>one<Hub>('select public.group_hub_workspace(null) v');
  const student=(extra:Record<string,unknown>)=>one<{ok:boolean;id:string;version:number}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({op:'student.save',requestId:randomUUID(),studentId:null,expectedVersion:null,contactId:null,name:'Fictional Student',stage:'studying',lessons:1,nextStep:null,nextOn:null,note:null,...extra})]);
  const A=id(501),B=id(502),C=id(503),D=id(504);

  // The link is a real foreign key into Contacts, and the lookups are plain SQL now.
  await admin();
  const fk=await db.query<{d:string}>("select pg_get_constraintdef(oid) d from pg_constraint where conname='gg_students_contact_fk'");
  assert.match(fk.rows[0]?.d??'',/REFERENCES contacts_private\.records\(id\) ON DELETE SET NULL/);
  const lang=await db.query<{l:string}>("select l.lanname l from pg_proc p join pg_language l on l.oid=p.prolang where p.proname in ('gg_my_contacts','gg_owns_contact')");
  assert.deepEqual(lang.rows.map(r=>r.l),['sql','sql']);
  await as(OWNER);
  await denied(()=>db.query('select app_private.gg_owns_contact($1,$2)',[member(OWNER),A]));

  await as(OWNER);
  await contact(A,'create',{name:'Fictional Ann'});
  await contact(C,'create',{name:'Fictional Cleo'});
  await contact(D,'create',{name:'Fictional Dana'});
  await contact(C,'status',{lifecycle:'closed'});
  await contact(C,'archive');
  await contact(D,'share',{target:member(PARTNER)});
  await as(PARTNER);
  await contact(B,'create',{name:'Fictional Bea'});

  await as(OWNER);
  assert.deepEqual((await hub()).myContacts.map(c=>c.name),['Fictional Ann','Fictional Dana'],'own open records only');
  await denied(()=>student({contactId:B}));
  await denied(()=>student({contactId:C}),'42501');
  const s1=await student({contactId:A});assert.ok(s1.ok);
  assert.equal((await hub()).students.find(s=>s.id===s1.id)?.contactLinked,true);

  await as(PARTNER);
  assert.deepEqual((await hub()).myContacts.map(c=>c.name),['Fictional Bea'],'a shared record is never offered for linking');
  await denied(()=>student({contactId:D}));
  assert.equal((await hub()).students.find(s=>s.id===s1.id)?.contactLinked,false,'the link shows only to the teacher');

  // Contacts records are archived, never deleted (their history holds them), so ON DELETE SET NULL is a safety net only.
 }finally{await db.close();}
});
