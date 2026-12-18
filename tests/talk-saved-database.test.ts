import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk saved items (migration 20261219050000_talk_saved) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';

const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Message={id:string;saved:boolean;remindAt:string|null};
type Saved={items:{spaceId:string;spaceName:string;due:boolean;remindAt:string|null;message:Message}[];due:number};
type Space={messages:Message[]};

test('Talk saved items: own list, reminders, due first, limits, removal and access',async()=>{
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
  ok(all.includes('20261219050000_talk_saved.sql'),'migration present');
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
  const list=(as:number)=>{actor=as;return call<Saved>('select public.talk_saved_list() v');};
  const save=(as:number,messageId:string,saved:boolean,remindAt?:string|null)=>cmd(as,{op:'message.save',messageId,saved,...(remindAt===undefined?{}:{remindAt})});
  const iso=(ms:number)=>new Date(Date.now()+ms).toISOString();
  const ids=async(as:number)=>(await list(as)).items.map(i=>i.message.id);

  const a=await post(P.gina,boardA,'Fictional: bring chairs Saturday');
  const b=await post(P.isla,boardA,'Fictional: choir at 6');
  const c=await post(P.ben,boardA,'Fictional: snacks list');
  eq(await ids(P.eira),[],'nothing saved yet');
  await save(P.eira,a.id,true);
  await save(P.eira,b.id,true,iso(2*3600e3));
  await save(P.eira,c.id,true);
  let mine=(await space(P.eira,boardA)).messages.find(m=>m.id===b.id)!;
  eq([mine.saved,!!mine.remindAt],[true,true],'the message shows it is saved, with its reminder');
  eq((await space(P.ben,boardA)).messages.find(m=>m.id===b.id)?.saved,false,'nobody else sees what Eira saved');
  eq(await ids(P.ben),[]);
  eq(await ids(P.eira),[b.id,c.id,a.id],'reminders first, then newest saved');

  // A reminder comes due.
  await db.exec(`update app_private.talk_saved set remind_at=now()-interval '1 minute' where message_id='${a.id}'`);
  let l=await list(P.eira);
  eq([l.due,l.items[0].message.id,l.items[0].due],[1,a.id,true],'a due reminder comes first');
  // Clearing the reminder keeps it saved.
  await save(P.eira,a.id,true,null);
  l=await list(P.eira);
  eq([l.due,l.items.find(i=>i.message.id===a.id)?.remindAt],[0,null]);
  // Unsaving.
  await save(P.eira,c.id,false);
  eq(await ids(P.eira),[b.id,a.id]);

  // Checks.
  await denied(()=>save(P.eira,a.id,true,iso(-3600e3)),'23514','TALK_REMIND');
  await denied(()=>save(P.eira,a.id,true,iso(400*86400e3)),'23514','TALK_REMIND');
  await denied(()=>save(P.eira,a.id,true,'tomorrow'),'22023');
  await denied(()=>cmd(P.eira,{op:'message.save',messageId:a.id}),'22023');
  await denied(()=>save(P.cara,a.id,true),'42501');

  // Forwarding still works through the new command list.
  const unit=(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind='unit' and unit_id='33333333-3333-4333-8333-000000000001'`)).rows[0].id;
  ok((await cmd(P.eira,{op:'message.forward',messageId:a.id,spaceId:unit})).ok,'forward still works');

  // Removed messages and lost access drop off the list, and can still be taken off it.
  await cmd(P.isla,{op:'message.remove',messageId:b.id});
  eq(await ids(P.eira),[a.id]);
  ok((await save(P.eira,b.id,false)).ok,'a removed message can still be unsaved');
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_saved where message_id='${b.id}'`)).rows[0].n),0);
  await db.exec(`delete from app_private.account_links where member_id='${mid(P.eira)}'`);
  await denied(()=>list(P.eira));

  // At most 200 saved.
  for(let i=0;i<200;i++)await db.exec(`insert into app_private.talk_messages(space_id,author_id,kind,body) values('${boardA}','${mid(P.ben)}','message','Fictional ${i}')`);
  await db.exec(`insert into app_private.talk_saved(member_id,message_id) select '${mid(P.gina)}',id from app_private.talk_messages where body like 'Fictional %' and author_id='${mid(P.ben)}' and body~'^Fictional [0-9]+$' limit 200`);
  await denied(()=>save(P.gina,c.id,true),'23514','TALK_LIMIT');
  // Saved rows the page no longer shows never count toward the 200.
  await db.exec(`update app_private.talk_messages set deleted_at=now(),body=null where id=(select message_id from app_private.talk_saved where member_id='${mid(P.gina)}' limit 1)`);
  ok((await save(P.gina,c.id,true)).ok,'a removed saved message frees its place');
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_saved where member_id='${mid(P.gina)}'`)).rows[0].n),200);

  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.talk_saved');}));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select app_private.talk_cmd_save(null,'{}'::jsonb)`);}));
  console.log(`talk saved database checks: ${checks}`);
 }finally{await db.close();}
});
