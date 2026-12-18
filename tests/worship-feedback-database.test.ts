import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional people (supabase/seed/fictional_members.sql). No hosted project.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const rid=(n:number)=>`bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12,'0')}`;
type Notes={owner:boolean;today:number;notes:{id:string;text:string;topic:string;viaLittle:boolean;status:string;mine:boolean;from:string|null}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};

test('Worship Duty feedback: members send, the owner reads and marks, nobody else sees it',async t=>{
 const db=new PGlite();
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,104) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,104) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,104) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.bootstrap_receipts(auth_user_id) values('${user(104)}');
  `);
  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const cmd=(c:Record<string,unknown>)=>one<{outcome:string;id?:string}>('select public.worship_feedback_command($1::jsonb) v',[JSON.stringify(c)]);
  const read=()=>one<Notes>('select public.worship_feedback_read() v');
  await admin();
  assert.equal(await one<boolean>(`select app_private.is_owner('${member(104)}') v`),true);

  await t.test('a member sends a note once per request, by hand or through Little',async()=>{
   await as(101);
   const first=await cmd({op:'send',text:'  The month grid is\ttoo small on my phone  ',topic:'schedule',requestId:rid(1)});
   assert.equal(first.outcome,'sent');
   assert.deepEqual(await cmd({op:'send',text:'Again',requestId:rid(1)}),{outcome:'already',id:first.id});
   await cmd({op:'send',text:'Little helped me find a song',topic:'little',via:'little',requestId:rid(2)});
   const mine=await read();
   assert.equal(mine.owner,false);assert.equal(mine.today,2);
   assert.deepEqual(mine.notes.map(n=>[n.text,n.topic,n.viaLittle,n.from]),[['Little helped me find a song','little',true,null],['The month grid is too small on my phone','schedule',false,null]]);
  });
  await t.test('bad notes are refused with plain words',async()=>{
   await as(101);
   await denied(()=>cmd({op:'send',text:'hi',requestId:rid(3)}),'22023');
   await denied(()=>cmd({op:'send',text:'x'.repeat(1001),requestId:rid(3)}),'22023');
   await denied(()=>cmd({op:'send',text:'A fine note',topic:'payroll',requestId:rid(3)}),'22023');
   await denied(()=>cmd({op:'send',text:'A fine note',via:'robot',requestId:rid(3)}),'22023');
   await denied(()=>cmd({op:'send',text:'A fine note',requestId:'not-a-uuid'}),'22023');
   await denied(()=>cmd({op:'send',text:'A fine note',requestId:rid(3),extra:true}),'22023');
  });
  await t.test('ten notes a day at most',async()=>{
   await as(102);
   for(let i=0;i<10;i++)await cmd({op:'send',text:`Fictional note number ${i}`,requestId:rid(100+i)});
   await denied(()=>cmd({op:'send',text:'One note too many',requestId:rid(200)}),'23514');
  });
  await t.test('only the owner reads everyone and marks notes',async()=>{
   await as(102);
   const theirs=await read();assert.equal(theirs.notes.length,10);assert.ok(theirs.notes.every(n=>n.mine));
   await denied(()=>cmd({op:'mark',id:theirs.notes[0].id,status:'done'}),'42501');
   await as(104);
   const all=await read();
   assert.equal(all.owner,true);assert.equal(all.notes.length,12);
   assert.ok(all.notes.every(n=>typeof n.from==='string'&&n.from.length>0));
   await cmd({op:'mark',id:all.notes[0].id,status:'done'});
   assert.equal((await read()).notes[0].status,'done');
   await denied(()=>cmd({op:'mark',id:all.notes[0].id,status:'archived'}),'22023');
   await admin();
   assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation='feedback.send'"),12);
   assert.equal(await one<number>("select count(*)::int v from app_private.worship_audit where operation like 'feedback.%' and after_data ? 'text'"),0);
  });
  await t.test('signed-out visitors and the private table stay closed',async()=>{
   await as(103);await denied(()=>db.query('select * from app_private.worship_feedback'),'42501');
   await db.exec('reset role');await db.exec('set role anon');
   await denied(()=>read(),'42501');
  });
 }finally{await db.close();}
});
