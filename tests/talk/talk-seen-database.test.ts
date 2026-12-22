import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk Seen by (migration 20261219033000_talk_seen_by) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';

const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Message={id:string;seenBy?:number};
type Space={messages:Message[]};

test('Talk Seen by: only the writer sees it, counts read positions, names on request',async()=>{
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
  ok(all.includes('20261219033000_talk_seen_by.sql'),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const boardA=await sid('group',groupA);
  const space=(as:number,id:string)=>{actor=as;return call<Space>('select public.talk_space($1::uuid,null) v',[id]);};
  const seen=(as:number,id:string)=>{actor=as;return call<{people:{id:string;name:string}[];of:number}>('select public.talk_seen($1::uuid) v',[id]);};
  const at=async(id:string)=>(await db.query<{t:string}>(`select to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') t from app_private.talk_messages where id=$1`,[id])).rows[0].t;
  const seenBy=async(as:number,spaceId:string,id:string)=>(await space(as,spaceId)).messages.find(m=>m.id===id)?.seenBy;

  const msg=await post(P.gina,boardA,'Fictional: practice at 7');
  eq(await seenBy(P.gina,boardA,msg.id),0,'nobody has seen it yet');
  eq(await seenBy(P.ben,boardA,msg.id),undefined,'others never see a count');
  await cmd(P.ben,{op:'read',spaceId:boardA,at:await at(msg.id)});
  eq(await seenBy(P.gina,boardA,msg.id),1,'Ben read up to it');
  const sig=(await db.query<{payload:Record<string,unknown>;topic:string}>(`select payload,topic from realtime.messages where event='seen' order by inserted_at desc limit 1`)).rows[0];
  eq([sig?.topic,Object.keys(sig?.payload??{}).sort()],['talk:'+boardA,['at','space']],'a read sends a text free seen signal');
  const before=(await db.query<{n:number}>(`select count(*)::int n from realtime.messages where event='seen'`)).rows[0].n;
  await cmd(P.ben,{op:'read',spaceId:boardA,at:'2000-01-01T00:00:00Z'});
  eq((await db.query<{n:number}>(`select count(*)::int n from realtime.messages where event='seen'`)).rows[0].n,before,'a read that does not move on sends nothing');
  let who=await seen(P.gina,msg.id);
  eq(who.people.map(p=>p.name),['Ben Example']);
  ok(who.of>=4,'out of everyone else who can read the board');
  await denied(()=>seen(P.ben,msg.id));
  await denied(()=>seen(P.cara,msg.id));

  // Posting later counts as having read what came before.
  await post(P.eira,boardA,'Fictional: thanks');
  eq(await seenBy(P.gina,boardA,msg.id),2);
  eq((await seen(P.gina,msg.id)).people.map(p=>p.name),['Ben Example','Eira Example']);

  // A reply is seen through the thread's read position, not the space's.
  const reply=await post(P.ava,boardA,'Fictional: I will be there',{parentId:msg.id});
  await cmd(P.ben,{op:'read',spaceId:boardA,at:new Date().toISOString()});
  actor=P.ava;
  eq((await call<{replies:Message[]}>('select public.talk_thread($1::uuid) v',[msg.id])).replies.find(r=>r.id===reply.id)?.seenBy,0,'a space read does not see a reply');
  await cmd(P.gina,{op:'thread.read',messageId:msg.id,at:await at(reply.id)});
  actor=P.ava;
  eq((await call<{replies:Message[]}>('select public.talk_thread($1::uuid) v',[msg.id])).replies.find(r=>r.id===reply.id)?.seenBy,1,'Gina opened the thread');
  eq((await seen(P.ava,reply.id)).people.map(p=>p.name),['Gina Example']);

  // Someone who can no longer read the space is not counted.
  await db.exec(`update app_private.account_links set disabled_at=now() where member_id='${mid(P.ben)}'`).catch(()=>db.exec(`delete from app_private.account_links where member_id='${mid(P.ben)}'`));
  eq((await seen(P.gina,msg.id)).people.map(p=>p.name),['Ava Example','Eira Example'],'Ben lost access; Ava saw it by answering');

  // A removed message has nothing to show.
  await cmd(P.gina,{op:'message.remove',messageId:msg.id});
  await denied(()=>seen(P.gina,msg.id));
  console.log(`talk seen database checks: ${checks}`);
 }finally{await db.close();}
});
