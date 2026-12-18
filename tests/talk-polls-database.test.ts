import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk polls (migration 20261219051000_talk_polls) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';

const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Poll={options:{text:string;count:number;mine:boolean}[];multi:boolean;closesAt:string|null;closed:boolean;voters:number;canClose:boolean};
type Message={id:string;body:string|null;poll:Poll|null};
type Space={messages:Message[]};

test('Talk polls: create, vote, change, close, names, removal and access',async()=>{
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
  ok(all.includes('20261219051000_talk_polls.sql'),'migration present');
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
  const poll=async(as:number,id:string)=>(await space(as,boardA)).messages.find(m=>m.id===id)!.poll!;
  const create=(as:number,question:string,options:unknown,extra:Record<string,unknown>={})=>cmd(as,{op:'poll.create',spaceId:boardA,question,options,multi:false,...extra});
  const vote=(as:number,messageId:string,choices:unknown)=>cmd(as,{op:'poll.vote',messageId,choices});
  const voters=(as:number,id:string)=>{actor=as;return call<{options:{text:string;people:{name:string}[]}[]}>('select public.talk_poll_voters($1::uuid) v',[id]);};
  const counts=(p:Poll)=>p.options.map(o=>o.count);

  const q=await create(P.gina,'Fictional: which day suits?',['Saturday','Sunday','Monday']);
  let p=await poll(P.ava,q.id);
  eq([p.options.map(o=>o.text),counts(p),p.multi,p.closed,p.voters,p.canClose],[['Saturday','Sunday','Monday'],[0,0,0],false,false,0,false],'a new poll reads with no votes');
  eq((await space(P.ava,boardA)).messages.find(m=>m.id===q.id)?.body,'Fictional: which day suits?','the question is the message text');
  ok((await poll(P.gina,q.id)).canClose,'the writer can close it');
  ok((await poll(P.isla,q.id)).canClose,'a leader can close it');
  eq((await space(P.ava,boardA)).messages.find(m=>m.id!==q.id)?.poll ?? null,null,'other messages have no poll');

  await vote(P.ava,q.id,[0]);
  await vote(P.ben,q.id,[1]);
  await vote(P.eira,q.id,[0]);
  p=await poll(P.ava,q.id);
  eq([counts(p),p.voters,p.options.map(o=>o.mine)],[[2,1,0],3,[true,false,false]],'counts and the reader\'s own choice');
  // Changing a vote moves it; the same choices again change nothing; an empty list clears it.
  await vote(P.ava,q.id,[2]);
  await vote(P.ava,q.id,[2]);
  eq(counts(await poll(P.ben,q.id)),[1,1,1]);
  await vote(P.eira,q.id,[]);
  p=await poll(P.ben,q.id);
  eq([counts(p),p.voters],[[0,1,1],2],'a cleared vote is gone');
  // One choice only unless the writer allowed several.
  await denied(()=>vote(P.ava,q.id,[0,1]),'22023');
  await denied(()=>vote(P.ava,q.id,[3]),'22023');
  await denied(()=>vote(P.ava,q.id,['0']),'22023');
  await denied(()=>vote(P.ava,q.id,[-1]),'22023');
  await denied(()=>vote(P.cara,q.id,[0]),'42501');
  // Names on tap, for anyone who can read the space.
  const v=await voters(P.eira,q.id);
  eq(v.options.map(o=>o.people.map(x=>x.name)),[[],['Ben Example'],['Ava Example']],'who chose what');
  await denied(()=>voters(P.cara,q.id));

  // Several choices.
  const m=await create(P.ben,'Fictional: what can you bring?',['Chairs','Snacks','Cups','Plates'],{multi:true});
  await vote(P.ava,m.id,[0,1,1]);
  await vote(P.isla,m.id,[1,3]);
  p=await poll(P.ava,m.id);
  eq([counts(p),p.voters,p.options.map(o=>o.mine)],[[1,2,0,1],2,[true,true,false,false]],'several choices count once each');

  // Bad polls.
  await denied(()=>create(P.ava,'Fictional?',['Only one']),'23514','TALK_POLL');
  await denied(()=>create(P.ava,'Fictional?',['A','B','C','D','E','F','G']),'23514','TALK_POLL');
  await denied(()=>create(P.ava,'Fictional?',['Same','same']),'23514','TALK_POLL');
  await denied(()=>create(P.ava,'Fictional?',['A','  ']),'23514','TALK_POLL');
  await denied(()=>create(P.ava,'   ',['A','B']),'23514','TALK_POLL');
  await denied(()=>create(P.ava,'Fictional?',['A','x'.repeat(81)]),'22023');
  await denied(()=>create(P.ava,'Fictional?',['A','B'],{closesAt:new Date(Date.now()+60e3).toISOString()}),'23514','TALK_POLL_TIME');
  await denied(()=>create(P.ava,'Fictional?',['A','B'],{closesAt:new Date(Date.now()+31*86400e3).toISOString()}),'23514','TALK_POLL_TIME');
  await denied(()=>create(P.cara,'Fictional?',['A','B']),'42501');

  // Closing: by time, or early by the writer or a leader; nobody else.
  const t=await create(P.ava,'Fictional: lunch after?',['Yes','No'],{closesAt:new Date(Date.now()+3600e3).toISOString()});
  ok((await poll(P.ben,t.id)).closesAt,'the closing time shows');
  await vote(P.ben,t.id,[0]);
  await db.exec(`update app_private.talk_polls set closes_at=now()-interval '1 minute' where message_id='${t.id}'`);
  p=await poll(P.ben,t.id);
  eq([p.closed,p.canClose,counts(p)],[true,false,[1,0]],'a poll past its time is closed and keeps its votes');
  await denied(()=>vote(P.ben,t.id,[1]),'23514','TALK_POLL_CLOSED');
  await denied(()=>cmd(P.ben,{op:'poll.close',messageId:q.id}),'42501');
  await cmd(P.isla,{op:'poll.close',messageId:q.id});
  eq((await poll(P.gina,q.id)).closed,true,'a leader closed it early');
  await denied(()=>vote(P.ava,q.id,[0]),'23514','TALK_POLL_CLOSED');
  const plain=await post(P.ava,boardA,'Fictional: not a poll');
  await denied(()=>cmd(P.ava,{op:'poll.close',messageId:plain.id}),'22023');
  await denied(()=>vote(P.ava,plain.id,[0]),'22023');

  // Votes are not kept in the retry log; creating is.
  ok(!(await db.query(`select 1 from app_private.talk_receipts r where r.result->>'id'='${m.id}' and r.actor_id='99999999-9999-4999-8999-000000000101'`)).rows.length,'votes leave no receipt');

  // Removing the message removes the poll and its votes.
  await cmd(P.ben,{op:'message.remove',messageId:m.id});
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_poll_votes where message_id='${m.id}'`)).rows[0].n),0,'votes gone with the message');
  eq((await space(P.ava,boardA)).messages.find(x=>x.id===m.id)?.poll ?? null,null);

  // Votes signal the space without text.
  const sig=(await db.query<{payload:unknown}>(`select payload from realtime.messages where topic='talk:${boardA}' order by inserted_at desc limit 1`)).rows;
  ok(sig.length&&!JSON.stringify(sig[0].payload).includes('Fictional'),'signals carry no text');

  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.talk_poll_votes');}));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select app_private.talk_cmd_poll(null,'{}'::jsonb)`);}));
  console.log(`talk polls database checks: ${checks}`);
 }finally{await db.close();}
});
