import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// What Little reads to summarise Talk on the real migrations with the fictional
// seed only. Never connects to Supabase, any hosted service or a model.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const groupA='22222222-2222-4222-8222-000000000001';
const P={ava:101,ben:102,cara:103,eira:105,gina:107};
type LMsg={who:string;mine?:boolean;at:string;text?:string;namesYou?:boolean;files?:number;poll?:{choices:{text:string;votes:number}[];closed:boolean};replies?:number;latestReplies?:{who:string;text:string}[]};
type Little={spaces:{name:string;kind:string;new:number;forYou:number}[];space:{name:string;kind:string;readUpTo:string|null;newOnly:boolean;messages:LMsg[];pinned:{who:string;text:string}[]}|null};

test('Talk for Little: the member\'s spaces, what is new in one, plain text, nothing marked read',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const little=(as:number,q:string|null=null)=>{actor=as;return call<Little>('select public.talk_little($1) v',[q]);};
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes('20261219091000_talk_little.sql'),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;`);
  const board=(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind='group' and group_id=$1`,[groupA])).rows[0].id;
  const unitA1=(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind='unit' and unit_id='33333333-3333-4333-8333-000000000001'`)).rows[0].id;

  // Nothing yet: Ava's spaces, no messages.
  let l=await little(P.ava);
  eq(l.spaces.map(s=>s.name).sort(),['Demo Group A','Demo Unit A1']);
  eq(l.space?.messages,[]);

  // Ben writes on the board; Eira names Ava; a poll; a reply.
  await post(P.ben,board,'Fictional: picnic on Sunday?');
  const q=await post(P.eira,board,'Fictional: @Ava Example can you bring chairs?',{mentions:['44444444-4444-4444-8444-000000000101']});
  await cmd(P.gina,{op:'poll.create',spaceId:board,question:'Fictional: which time?',options:['Noon','2 PM'],multi:false});
  await post(P.ben,board,'Fictional: I can help carry them',{parentId:q.id});
  await post(P.gina,unitA1,'Fictional: unit note');
  l=await little(P.ava);
  eq(l.space?.name,'Demo Group A','the space with the most new');
  eq(l.space?.newOnly,true);
  eq(l.space?.messages.map(m=>[m.who,m.text]).sort(),[['Ben Example','Fictional: picnic on Sunday?'],['Eira Example','Fictional: @Ava Example can you bring chairs?'],['Gina Example','Fictional: which time?']]);
  const named=l.space?.messages.find(m=>m.who==='Eira Example');
  eq(named?.namesYou,true,'what names the member');
  eq([named?.replies,named?.latestReplies?.map(r=>[r.who,r.text])],[1,[['Ben Example','Fictional: I can help carry them']]]);
  eq(l.space?.messages.find(m=>m.who==='Gina Example')?.poll,{choices:[{text:'Noon',votes:0},{text:'2 PM',votes:0}],closed:false});
  ok(!JSON.stringify(l).includes('44444444-4444-4444-8444'),'no member ids');
  ok(!JSON.stringify(l).includes(board),'no space ids');
  eq(l.spaces.find(s=>s.name==='Demo Group A')?.forYou,2,'named, and a reply under what named them');

  // Reading through Little marks nothing read.
  eq((await little(P.ava)).spaces.find(s=>s.name==='Demo Group A')?.new,3);
  // By name: the unit chat, with "chat" or without, and part of a name.
  eq((await little(P.ava,'Demo Unit A1 chat')).space?.name,'Demo Unit A1');
  eq((await little(P.ava,'unit a1')).space?.messages.map(m=>m.text),['Fictional: unit note']);
  // After the board and its followed thread are read, nothing new shows the last messages.
  await cmd(P.ava,{op:'read',spaceId:board,at:new Date().toISOString()});
  await cmd(P.ava,{op:'thread.read',messageId:q.id,at:new Date().toISOString()});
  l=await little(P.ava,'Demo Group A');
  eq([l.space?.newOnly,l.space?.messages.length],[false,3],'nothing new: the last messages');
  await post(P.ben,board,'Fictional: see you there');
  l=await little(P.ava,'Demo Group A');
  eq([l.space?.newOnly,l.space?.messages.map(m=>m.text)],[true,['Fictional: see you there']]);

  // Only what the member can read: Cara (group B) never gets group A, even by name.
  l=await little(P.cara,'Demo Group A');
  ok(l.space?.name!=='Demo Group A'&&!l.spaces.some(s=>s.name==='Demo Group A'));
  ok(!JSON.stringify(l).includes('picnic'));
  await denied(()=>little(P.ava,'x'.repeat(81)),'22023');
  // Removed messages are not read out.
  const gone=await post(P.ben,board,'Fictional: wrong board');
  await cmd(P.ben,{op:'message.remove',messageId:gone.id});
  ok(!JSON.stringify(await little(P.ava,'Demo Group A')).includes('wrong board'));
  // Fixed fixture times isolate the exact space and thread cursor boundaries.
  const base=Date.parse('2026-12-17T12:00:00Z');
  const at=(offset:number)=>new Date(base+offset*1000).toISOString();
  const demoId=(n:number)=>'eeeeeeee-eeee-4eee-8eee-'+String(n).padStart(12,'0');
  const ava='44444444-4444-4444-8444-000000000101';
  const insert=async(n:number,offset:number,body:string|null,parent:number|null=null,
    {pinned=false,removed=false}={})=>db.query(`
     insert into app_private.talk_messages(id,space_id,author_id,kind,body,created_at,parent_id,pinned,deleted_at)
     values($1,$2,'44444444-4444-4444-8444-000000000107','message',$3,$4,$5,$6,$7)`,
    [demoId(n),unitA1,body,at(offset),parent===null?null:demoId(parent),pinned,removed?at(90):null]);
  await insert(1,1,'Old pinned parent',null,{pinned:true});
  await insert(2,2,'Other old parent');
  await insert(3,3,'Fictional: parent to remove');
  await insert(4,4,'Old reply',1);
  await insert(5,10,'At the space cursor',2);
  await insert(6,15,'At the thread cursor',1);
  await insert(7,16,'New reply, first tie',1);
  await insert(8,16,'New reply, second tie',1);
  await insert(9,17,null,1,{removed:true});
  await insert(10,18,'Reply under removed parent',3);
  await cmd(P.gina,{op:'message.remove',messageId:demoId(3)});
  await insert(11,16,'New reply in second thread',2);
  // Put the first unit message on the same deterministic timeline.
  await db.query(`update app_private.talk_messages set created_at=$2 where space_id=$1 and body='Fictional: unit note'`,[unitA1,at(0)]);
  await cmd(P.ava,{op:'read',spaceId:unitA1,at:at(10)});
  await cmd(P.ava,{op:'thread.read',messageId:demoId(1),at:at(15)});

  const replies=await little(P.ava,'Demo Unit A1');
  eq(replies.space?.newOnly,true,'reply-only activity uses new-only mode');
  eq(Date.parse(replies.space?.readUpTo??''),base+10000);
  eq(replies.space?.messages.map(m=>Object.keys(m).sort()),[
   ['at','latestReplies','replies','who'],['at','latestReplies','replies','who'],
  ],'old parents supply author and time only');
  eq(replies.space?.messages.map(m=>m.latestReplies?.map(r=>r.text)),[
   ['New reply, first tie','New reply, second tie'],['New reply in second thread'],
  ],'ties are stable and each new reply occurs once');
  eq(replies.space?.messages.map(m=>m.replies),[2,1]);
  ok(!JSON.stringify(replies).includes('Reply under removed parent'),'a removed parent contributes no thread or reply');
  eq(replies.space?.pinned,[],'old pins do not reintroduce read text');
  eq(await little(P.ava,'Demo Unit A1'),replies,'summary is repeatable without changing read state');
  eq((await db.query(`
   select r.read_at as space_at,t.read_at as thread_at from app_private.talk_reads r
   join app_private.talk_thread_reads t using(member_id)
   where r.member_id=$1 and r.space_id=$2 and t.message_id=$3`,[ava,unitA1,demoId(1)])).rows,
   [{space_at:new Date(at(10)),thread_at:new Date(at(15))}]);

  await insert(20,20,'New parent');
  for(let n=21;n<=27;n++)await insert(n,n,'New reply '+n,20);
  l=await little(P.ava,'Demo Unit A1');
  const newParent=l.space?.messages.at(-1);
  eq([newParent?.text,newParent?.replies,newParent?.latestReplies?.map(r=>r.text)],
   ['New parent',7,[23,24,25,26,27].map(n=>'New reply '+n)],'new parent appears once with the five newest replies');
  await db.query(`
   insert into app_private.talk_messages(space_id,author_id,kind,body,created_at)
   select $1,'44444444-4444-4444-8444-000000000107','message','Limit fixture '||n,$2::timestamptz+n*interval '1 second'
   from generate_series(1,101)n`,[unitA1,at(30)]);
  // A much newer reply brings an old parent back into the high-activity window.
  await insert(30,140,'Latest reply under old parent',1);
  l=await little(P.ava,'Demo Unit A1');
  eq(l.space?.messages.length,100);
  eq(l.space?.messages[0].text,'Limit fixture 3');
  eq(l.space?.messages.at(-1)?.latestReplies?.at(-1)?.text,'Latest reply under old parent');

  await cmd(P.ava,{op:'read',spaceId:unitA1,at:at(140)});
  l=await little(P.ava,'Demo Unit A1');
  eq(l.space?.newOnly,false);
  eq(l.space?.messages.map(m=>m.text),Array.from({length:30},(_,i)=>'Limit fixture '+(72+i)));
  eq(l.space?.pinned.map(p=>p.text),['Old pinned parent'],'the recent-history fallback still includes pins');

  // Reading the board does not advance a followed thread's cursor or its For you replies.
  await insert(40,150,'Fictional: my already-read parent');
  await db.query('update app_private.talk_messages set author_id=$1 where id=$2',[ava,demoId(40)]);
  await insert(41,151,'Fictional: untracked parent');
  await insert(42,154,'Fictional: read in thread',40);
  await insert(43,155,'Fictional: exactly at thread cursor',40);
  await insert(44,156,'Fictional: first unread tracked reply',40);
  await insert(45,157,'Fictional: second unread tracked reply',40);
  await insert(46,156,'Fictional: unrelated old reply',41);
  await insert(47,158,'Fictional: reply naming everyone',41);
  await db.query('update app_private.talk_messages set mention_all=true where id=$1',[demoId(47)]);
  await cmd(P.ava,{op:'thread.read',messageId:demoId(40),at:at(155)});
  await cmd(P.ava,{op:'read',spaceId:unitA1,at:at(159)});
  await insert(48,160,'Fictional: new top-level post');

  const tracked=await little(P.ava,'Demo Unit A1');
  eq(tracked.spaces.find(s=>s.name==='Demo Unit A1')?.forYou,3,'Talk still counts two tracked replies and one mention');
  eq(tracked.space?.messages.map(m=>[m.text,m.latestReplies?.map(r=>r.text)]),[
   [undefined,['Fictional: first unread tracked reply','Fictional: second unread tracked reply']],
   [undefined,['Fictional: reply naming everyone']],
   ['Fictional: new top-level post',undefined],
  ],'board read keeps tracked replies and mentions without including unrelated or already-read replies');
  eq(Date.parse(tracked.space?.readUpTo??''),base+159000);
  eq(await little(P.ava,'Demo Unit A1'),tracked,'repeat keeps pending tracked replies without duplicating them');
  await cmd(P.ava,{op:'thread.read',messageId:demoId(40),at:at(157)});
  await cmd(P.ava,{op:'thread.read',messageId:demoId(41),at:at(158)});
  l=await little(P.ava,'Demo Unit A1');
  eq(l.spaces.find(s=>s.name==='Demo Unit A1')?.forYou,0);
  eq(l.space?.messages.map(m=>m.text),['Fictional: new top-level post'],'thread reads clear replies while leaving the board unread');
  eq(Date.parse(l.space?.readUpTo??''),base+159000);

  // Ben loses his unit placement while his account and group access remain valid.
  const unitA2=(await db.query<{id:string}>(`select id from app_private.talk_spaces
   where kind='unit' and unit_id='33333333-3333-4333-8333-000000000002'`)).rows[0].id;
  await post(P.ben,unitA2,'Fictional: unit A2 parent');
  const a2parent=(await post(P.ben,unitA2,'Fictional: A2 thread')).id;
  await post(109,unitA2,'Fictional: A2 private reply',{parentId:a2parent});
  ok(JSON.stringify(await little(P.ben,'Demo Unit A2')).includes('A2 private reply'));
  await db.exec(`update public.member_placements set ended_at=now()
   where member_id='44444444-4444-4444-8444-000000000102' and ended_at is null;
   insert into public.member_placements(member_id,group_id,started_at)
   values('44444444-4444-4444-8444-000000000102','${groupA}',now());`);
  l=await little(P.ben,'Demo Unit A2');
  eq(l.spaces.map(s=>s.name),['Demo Group A']);
  ok(!JSON.stringify(l).includes('A2 private reply'));

  // Signed out or without an account link: refused.
  await db.exec(`update app_private.account_links set enabled=false where member_id='44444444-4444-4444-8444-000000000101'`);
  await denied(()=>little(P.ava));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role anon');await tx.query('select public.talk_little(null)');}));
  console.log(`talk little database checks: ${checks}`);
 }finally{await db.close();}
});
