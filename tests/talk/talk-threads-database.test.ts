import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk threads inbox (migration 20261219032000_talk_threads_inbox) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';
const unitA1='33333333-3333-4333-8333-000000000001';
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Thread={spaceId:string;spaceKind:string;spaceName:string;message:{id:string;replyNew:number;replyCount:number;lastReplyAt:string}};
type Threads={threads:Thread[];newThreads:number};

test('Talk threads inbox: followed threads across spaces, newest reply first, new counts, mute',async()=>{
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
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string|null,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const denied=async(fn:()=>Promise<unknown>,code='42501',message?:string)=>{
  await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code&&(!message||(e as Error).message===message));checks++;};
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes('20261219032000_talk_threads_inbox.sql'),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const boardA=await sid('group',groupA),chatA1=await sid('unit',unitA1);
  const threads=(as:number)=>{actor=as;return call<Threads>('select public.talk_threads() v');};
  const ids=async(as:number)=>(await threads(as)).threads.map(t=>t.message.id);

  // Gina asks on the board; Ben answers.
  const ask=await post(P.gina,boardA,'Fictional: who has the keys?');
  const quiet=await post(P.gina,boardA,'Fictional: no replies here');
  eq(await ids(P.gina),[],'a message without replies is not a thread yet');
  await post(P.ben,boardA,'Fictional: I do',{parentId:ask.id});
  let g=await threads(P.gina);
  eq([g.threads.map(t=>t.message.id),g.threads[0].message.replyNew,g.newThreads,g.threads[0].spaceKind],[[ask.id],1,1,'group'],'Gina follows her own question');
  ok(g.threads[0].spaceName,'the thread names its space');
  const b=await threads(P.ben);
  eq([b.threads.map(t=>t.message.id),b.newThreads],[[ask.id],0],'Ben follows what he answered; his own reply is not new');
  eq(await ids(P.eira),[],'Eira does not follow it');
  eq(await ids(P.cara),[],'another group sees nothing');

  // Ava names Eira in the unit chat; Gina answers there later, so it comes first.
  const named=await post(P.ava,chatA1,'@Eira Example fictional question',{mentions:[mid(P.eira)]});
  await post(P.gina,chatA1,'Fictional answer',{parentId:named.id});
  eq(await ids(P.eira),[named.id],'named by name, Eira follows');
  eq(await ids(P.gina),[named.id,ask.id],'newest reply first, across spaces');
  eq(await ids(P.ben),[ask.id],'Ben cannot read unit A1');

  // Reading a thread clears its new count but keeps it on the list.
  actor=P.gina;
  const at=(await db.query<{t:string}>(`select to_char(max(created_at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') t from app_private.talk_messages where parent_id=$1`,[ask.id])).rows[0].t;
  await cmd(P.gina,{op:'thread.read',messageId:ask.id,at});
  g=await threads(P.gina);
  eq([g.threads.length,g.newThreads,g.threads.find(t=>t.message.id===ask.id)?.message.replyNew],[2,0,0]);

  // Stop telling me about this takes it off the list; tell me again brings it back.
  await cmd(P.gina,{op:'thread.mute',messageId:ask.id,muted:true});
  eq(await ids(P.gina),[named.id]);
  await cmd(P.gina,{op:'thread.mute',messageId:ask.id,muted:false});
  eq(await ids(P.gina),[named.id,ask.id]);

  // A removed reply does not count; a thread whose replies are all removed leaves the list.
  const only=await post(P.eira,boardA,'Fictional: chairs?');
  const r=await post(P.isla,boardA,'Fictional: six',{parentId:only.id});
  eq((await ids(P.eira))[0],only.id);
  await cmd(P.isla,{op:'message.remove',messageId:r.id});
  ok(!(await ids(P.eira)).includes(only.id));
  ok(!(await ids(P.gina)).includes(quiet.id));

  // At most 50, newest first.
  for(let i=0;i<52;i++){const t=await post(P.hugo,await sid('group','22222222-2222-4222-8222-000000000002'),'Fictional '+i);await post(P.cara,await sid('group','22222222-2222-4222-8222-000000000002'),'Fictional reply '+i,{parentId:t.id});}
  const h=await threads(P.hugo);
  eq([h.threads.length,h.newThreads],[50,52],'the list stops at 50; the count covers all');

  // Not open to anyone signed out.
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role anon');await tx.query('select public.talk_threads()');}));
  console.log(`talk threads database checks: ${checks}`);
 }finally{await db.close();}
});
