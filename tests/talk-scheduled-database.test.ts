import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk scheduled posts (migration 20261219081000_talk_scheduled) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';

const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
type Message={id:string;body:string|null;authorName:string|null;mine:boolean};
type Item={id:string;spaceId:string;spaceName:string;body:string;sendAt:string;notSent:string|null};
type Space={messages:Message[]};

test('Talk scheduled posts: create, wait, send as the writer, cancel, not sent, limits and access',async()=>{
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
 const denied=async(fn:()=>Promise<unknown>,code='42501',message?:string)=>{
  await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code&&(!message||(e as Error).message===message));checks++;};
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes('20261219081000_talk_scheduled.sql'),'migration present');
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
  const list=async(as:number)=>{actor=as;return (await call<{items:Item[]}>('select public.talk_scheduled_list() v')).items;};
  const iso=(ms:number)=>new Date(Date.now()+ms).toISOString();
  const schedule=(as:number,body:string,ms:number,spaceId=boardA)=>cmd(as,{op:'schedule.create',spaceId,body,sendAt:iso(ms)});
  const due=async()=>(await db.query<{n:number}>('select app_private.talk_send_scheduled() n')).rows[0].n;
  const bodies=async(as:number)=>(await space(as,boardA)).messages.map(m=>m.body);
  const boardB=(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind='group' and group_id='22222222-2222-4222-8222-000000000002'`)).rows[0].id;

  const a=await schedule(P.gina,'Fictional: choir practice tonight',3600e3);
  const b=await schedule(P.gina,'Fictional: bring chairs',600e3);
  eq((await list(P.gina)).map(i=>i.body),['Fictional: bring chairs','Fictional: choir practice tonight'],'the writer sees what waits, soonest first');
  eq((await list(P.gina))[0].spaceName,'Demo Group A');
  eq(await list(P.ava),[],'nobody else sees it');
  ok(!(await bodies(P.ava)).includes('Fictional: bring chairs'),'not in the space before its time');
  eq(await due(),0,'nothing due yet');

  // It comes due: sent as the writer, once.
  await db.exec(`update app_private.talk_scheduled set send_at=now()-interval '1 second' where id='${b.id}'`);
  eq(await due(),1);
  eq(await due(),0,'sent only once');
  const sent=(await space(P.ava,boardA)).messages.find(m=>m.body==='Fictional: bring chairs');
  eq([sent?.authorName,sent?.mine],['Gina Example',false],'it shows as Gina\'s message');
  eq((await list(P.gina)).map(i=>i.id),[a.id],'off the waiting list once sent');

  // Cancel.
  await cmd(P.gina,{op:'schedule.cancel',scheduleId:a.id});
  eq(await list(P.gina),[]);
  await denied(()=>cmd(P.gina,{op:'schedule.cancel',scheduleId:a.id}),'23514','TALK_SCHEDULE_GONE');
  const c=await schedule(P.gina,'Fictional: mine to cancel',600e3);
  await denied(()=>cmd(P.ava,{op:'schedule.cancel',scheduleId:c.id}),'23514','TALK_SCHEDULE_GONE');
  await denied(()=>cmd(P.gina,{op:'schedule.cancel',scheduleId:b.id}),'23514','TALK_SCHEDULE_GONE');

  // Checks.
  await denied(()=>schedule(P.gina,'Fictional: too soon',10e3),'23514','TALK_SCHEDULE_TIME');
  await denied(()=>schedule(P.gina,'Fictional: too far',31*86400e3),'23514','TALK_SCHEDULE_TIME');
  await denied(()=>schedule(P.gina,'   ',600e3),'23514','TALK_EMPTY');
  await denied(()=>cmd(P.gina,{op:'schedule.create',spaceId:boardA,body:'x',sendAt:'tomorrow'}),'22023');
  await denied(()=>cmd(P.gina,{op:'schedule.create',spaceId:boardA,body:'x',sendAt:iso(600e3),fileIds:[]}),'22023');
  await denied(()=>schedule(P.gina,'Fictional: not my group',600e3,boardB),'42501');
  for(let i=0;i<19;i++)await schedule(P.ben,'Fictional '+i,600e3+i*1000);
  await schedule(P.ben,'Fictional 19',700e3);
  await denied(()=>schedule(P.ben,'Fictional 20',800e3),'23514','TALK_LIMIT');

  // The writer loses access before it is due: not sent, shown as such, and can be removed.
  const d=await schedule(P.eira,'Fictional: after I move',600e3);
  await db.exec(`update app_private.talk_scheduled set send_at=now()-interval '1 second' where id='${d.id}'`);
  // (As if Eira had moved: the post now sits in Demo Group B's board, which she cannot read.)
  await db.exec(`update app_private.talk_scheduled set space_id=(select id from app_private.talk_spaces where kind='group' and group_id='22222222-2222-4222-8222-000000000002') where id='${d.id}'`);
  await due();
  eq((await db.query<{not_sent:string}>(`select not_sent from app_private.talk_scheduled where id='${d.id}'`)).rows[0].not_sent,'access');
  ok(!(await bodies(P.ava)).includes('Fictional: after I move'),'not posted');
  eq((await list(P.eira)).map(i=>[i.id,i.notSent]),[[d.id,'access']],'the writer sees it was not sent');
  await cmd(P.eira,{op:'schedule.cancel',scheduleId:d.id});
  eq(await list(P.eira),[]);

  // The writer's account is switched off before it is due: same space, but not sent.
  const e=await schedule(P.eira,'Fictional: account off',600e3);
  await db.exec(`update app_private.talk_scheduled set send_at=now()-interval '1 second' where id='${e.id}'`);
  await db.exec(`update app_private.account_links set enabled=false where member_id='44444444-4444-4444-8444-000000000105'`);
  await due();
  eq((await db.query<{not_sent:string}>(`select not_sent from app_private.talk_scheduled where id='${e.id}'`)).rows[0].not_sent,'access');
  ok(!(await bodies(P.ava)).includes('Fictional: account off'),'not posted for a switched-off account');
  await db.exec(`update app_private.account_links set enabled=true where member_id='44444444-4444-4444-8444-000000000105'`);

  // Clean up: sent rows after a day.
  await db.exec(`update app_private.talk_scheduled set sent_at=now()-interval '2 days' where id='${b.id}'`);
  await due();
  eq(Number((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_scheduled where id='${b.id}'`)).rows[0].n),0);

  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.talk_scheduled');}));
  await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select app_private.talk_send_scheduled()');}));
  console.log(`talk scheduled database checks: ${checks}`);
 }finally{await db.close();}
});
