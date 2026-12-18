import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// What Little reads to summarise Talk (migration 20261219091000_talk_little) on the real migrations with the fictional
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
  eq(l.space?.messages.map(m=>[m.who,m.text]),[['Ben Example','Fictional: picnic on Sunday?'],['Eira Example','Fictional: @Ava Example can you bring chairs?'],['Gina Example','Fictional: which time?']]);
  eq(l.space?.messages[1].namesYou,true,'what names the member');
  eq([l.space?.messages[1].replies,l.space?.messages[1].latestReplies?.map(r=>[r.who,r.text])],[1,[['Ben Example','Fictional: I can help carry them']]]);
  eq(l.space?.messages[2].poll,{choices:[{text:'Noon',votes:0},{text:'2 PM',votes:0}],closed:false});
  ok(!JSON.stringify(l).includes('44444444-4444-4444-8444'),'no member ids');
  ok(!JSON.stringify(l).includes(board),'no space ids');
  eq(l.spaces.find(s=>s.name==='Demo Group A')?.forYou,2,'named, and a reply under what named them');

  // Reading through Little marks nothing read.
  eq((await little(P.ava)).spaces.find(s=>s.name==='Demo Group A')?.new,3);
  // By name: the unit chat, with "chat" or without, and part of a name.
  eq((await little(P.ava,'Demo Unit A1 chat')).space?.name,'Demo Unit A1');
  eq((await little(P.ava,'unit a1')).space?.messages.map(m=>m.text),['Fictional: unit note']);
  // Once read, only what came after; nothing new shows the last messages.
  await cmd(P.ava,{op:'read',spaceId:board,at:new Date().toISOString()});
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
  // Signed out or without an account link: refused.
  await db.exec(`update app_private.account_links set enabled=false where member_id='44444444-4444-4444-8444-000000000101'`);
  await denied(()=>little(P.ava));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role anon');await tx.query('select public.talk_little(null)');}));
  console.log(`talk little database checks: ${checks}`);
 }finally{await db.close();}
});
