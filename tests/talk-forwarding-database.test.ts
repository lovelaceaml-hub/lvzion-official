import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk forwarding (migration 20261219031000_talk_forwarding) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002';
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Forward={removed:boolean;id?:string;spaceId?:string;spaceName?:string;authorName?:string;body?:string|null;files?:number;canOpen?:boolean}|null;
type Message={id:string;body:string|null;canEdit:boolean;removed:boolean;forward:Forward};
type Space={messages:Message[]};

test('Talk forwarding: cards follow the original, who may forward where, retries, retention',async()=>{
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
 const space=(as:number,id:string)=>{actor=as;return call<Space>('select public.talk_space($1::uuid,null) v',[id]);};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string|null,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const denied=async(fn:()=>Promise<unknown>,code='42501',message?:string)=>{
  await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code&&(!message||(e as Error).message===message));checks++;};
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes('20261219031000_talk_forwarding.sql'),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const boardA=await sid('group',groupA),chatA1=await sid('unit',unitA1),chatA2=await sid('unit',unitA2);
  const chatB1=(await db.query<{id:string}>(`select s.id from app_private.talk_spaces s join public.church_units u on u.id=s.unit_id where s.kind='unit' and u.name like '%B1%'`)).rows[0]?.id;
  const fwd=(as:number,messageId:string,spaceId:string,body?:string|null)=>cmd(as,{op:'message.forward',messageId,spaceId,...(body===undefined?{}:{body})});
  const card=async(as:number,spaceId:string,id:string)=>(await space(as,spaceId)).messages.find(m=>m.id===id);

  // Ava forwards a unit chat message to the group board with a note.
  const unreadOn=async(as:number,id:string)=>{actor=as;return (await call<{spaces:{id:string;unread:number}[]}>('select public.talk_inbox(null) v')).spaces.find(x=>x.id===id)?.unread;};
  await post(P.isla,boardA,'Fictional: unread on the board');
  eq(await unreadOn(P.ava,boardA),1);
  const orig=await post(P.ava,chatA1,'Fictional: rehearsal moved to 7 PM');
  const c1=await fwd(P.ava,orig.id,boardA,'For everyone');
  ok(c1.ok,'forwarded');
  eq(await unreadOn(P.ava,boardA),1,'forwarding leaves the board unread for Ava');
  let seen=await card(P.ben,boardA,c1.id);
  eq([seen?.body,seen?.forward?.removed,seen?.forward?.id,seen?.forward?.body,seen?.forward?.authorName,seen?.forward?.canOpen],
   ['For everyone',false,orig.id,'Fictional: rehearsal moved to 7 PM','Ava Example',false],'Ben sees the card but cannot open the unit chat');
  eq((await card(P.eira,boardA,c1.id))?.forward?.canOpen,true,'Eira can open the original');
  ok((await card(P.ben,boardA,c1.id))?.forward?.spaceName,'the card names where it came from');
  eq((await card(P.ava,chatA1,orig.id))?.forward,null,'the original is not a card');

  // Who may forward where.
  await denied(()=>fwd(P.ben,orig.id,boardA),'42501');
  await denied(()=>fwd(P.ava,orig.id,chatA2),'42501');
  if(chatB1) await denied(()=>fwd(P.ava,orig.id,chatB1),'42501');
  await denied(()=>fwd(P.ava,orig.id,chatA1),'22023');
  await denied(()=>cmd(P.ava,{op:'message.forward',messageId:orig.id,spaceId:boardA,body:'x',extra:true}),'22023');

  // Retrying the same request gives the same answer; changing it under the same id is refused.
  const requestId=randomUUID();
  actor=P.gina;
  const once=await call<{id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId,op:'message.forward',messageId:c1.id,spaceId:chatA1})]);
  const again=await call<{id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId,op:'message.forward',messageId:c1.id,spaceId:chatA1})]);
  eq(once.id,again.id,'retry returns the same card');
  await denied(()=>call('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId,op:'message.forward',messageId:c1.id,spaceId:chatA1,body:'changed'})]),'22023');
  // Gina forwarded a card that has a note, so her card points at Ava's card.
  eq((await card(P.gina,chatA1,once.id))?.forward?.id,c1.id);

  // A card with no note forwards the original it points to, and has nothing of its own to edit.
  const c2=await fwd(P.isla,c1.id,chatA2,null);
  const plain=await fwd(P.ben,c2.id,boardA);
  eq((await card(P.ben,boardA,plain.id))?.forward?.id,c1.id,'a plain card forwards what it points to');
  eq((await card(P.ben,boardA,plain.id))?.canEdit,false);
  eq((await card(P.ava,boardA,c1.id))?.canEdit,true,'a note can be edited');

  // The card follows the original.
  await cmd(P.ava,{op:'message.edit',messageId:orig.id,body:'Fictional: rehearsal moved to 8 PM'});
  eq((await card(P.ben,boardA,c1.id))?.forward?.body,'Fictional: rehearsal moved to 8 PM','an edit shows on the card');
  await cmd(P.ava,{op:'message.remove',messageId:orig.id});
  eq((await card(P.ben,boardA,c1.id))?.forward,{removed:true},'a removed original leaves no text on the card');
  await denied(()=>fwd(P.ava,orig.id,boardA),'42501');

  // Commands from earlier slices still work through the new entry point; unknown ones are refused.
  ok((await post(P.gina,boardA,'Fictional hello')).ok);
  await denied(()=>cmd(P.gina,{op:'message.nothing'}),'22023');

  // Removing a card leaves nothing of the original on it.
  await cmd(P.isla,{op:'message.remove',messageId:c1.id});
  const removedCard=(await space(P.ben,boardA)).messages.find(m=>m.id===c1.id);
  ok(!removedCard||removedCard.forward===null,'a removed card shows no original');
  eq((await card(P.ben,boardA,plain.id))?.forward,{removed:true},'cards pointing at a removed card say so');
  await denied(()=>fwd(P.isla,c2.id,boardA),'42501');

  // After 90 days the cards go like any message, and nothing points at a missing original.
  const orig2=await post(P.eira,chatA1,'Fictional: second note');
  const c3=await fwd(P.eira,orig2.id,boardA);
  await db.exec(`update app_private.talk_messages set created_at=now()-interval '91 days' where id in ('${orig2.id}')`);
  await db.query('select app_private.talk_maintenance()');
  eq((await card(P.ben,boardA,c3.id))?.forward,{removed:true},'the card outlives its original only as a removed line');
  await db.exec(`update app_private.talk_messages set created_at=now()-interval '91 days' where id='${c3.id}'`);
  await db.query('select app_private.talk_maintenance()');
  await db.query('select app_private.talk_maintenance()');
  const rows=await db.query<{n:number}>(`select count(*)::int n from app_private.talk_forwards where message_id='${c3.id}'`);
  eq(rows.rows[0].n,0,'the card and its link are gone after 90 days');

  // Nothing new is open to the browser directly.
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.talk_forwards');}));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select app_private.talk_command_base('{}'::jsonb)`);}));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select app_private.talk_command_more(null,'{}'::jsonb)`);}));
  console.log(`talk forwarding database checks: ${checks}`);
 }finally{await db.close();}
});
