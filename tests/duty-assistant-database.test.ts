import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Disposable embedded PostgreSQL with fictional members only. No hosted project is used.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
const service='dddddddd-dddd-4ddd-8ddd-000000000001';
type Json=Record<string,unknown>;
test('Little Assistant: ownership, Yes/No gating, daily limit and archive',async t=>{
 const db=new PGlite();
 try{
  for(const path of ['supabase/tests/bootstrap.sql','supabase/migrations/20261014020617_member_system_foundation.sql','supabase/migrations/20261014043055_member_command_hardening.sql','supabase/migrations/20261014045521_member_onboarding.sql','supabase/migrations/20261014074214_module_runtime_foundation.sql','supabase/migrations/20261024160000_worship_duty_review.sql','supabase/migrations/20261211120000_duty_assistant.sql','supabase/migrations/20261216120000_assistant_release_cap.sql','supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,103) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,103) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,103) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.module_access_grants(member_id,module_id,permission,granted_at,reason) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'${moduleId}','viewer',now()-interval '1 day','Disposable fictional test grant' from generate_series(101,102) n;
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values('${service}','Sabbath Day','Morning',now()+interval '7 days',now()+interval '7 days 2 hours','published');
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000002' where department_key='Worship';
   insert into public.department_memberships(member_id,department_id,started_at) select m.id,d.id,now()-interval '1 day' from public.members m cross join public.departments d on conflict do nothing;
   insert into app_private.worship_qualifications(member_id,duty_id) select '${member(101)}',id from app_private.worship_duties;
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${service}','usher_1','${member(101)}');
  `);
  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(n),JSON.stringify({sub:user(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const rpc=async(sql:string,args:unknown[]=[])=>(await db.query<{r:Json}>(`select ${sql} r`,args)).rows[0].r;
  const deny=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:unknown)=>{assert.equal((e as {code?:string}).code,code,String(e));return true;});};
  const requests=async()=>{await admin();return Number((await db.query<{n:string}>('select count(*) n from app_private.worship_requests')).rows[0].n);};
  const version=async()=>{await admin();return (await db.query<{version:number}>(`select version from app_private.worship_services where id='${service}'`)).rows[0].version;};
  let chatA='';
  await t.test('tables have RLS and no direct API access',async()=>{
   await admin();const rows=(await db.query<{name:string;rls:boolean}>("select c.relname name,c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relkind='r' and c.relname like 'assistant_%'")).rows;
   assert.equal(rows.length,4);assert.ok(rows.every(r=>r.rls));
   await as(101);for(const r of rows)await deny(()=>db.query(`select * from app_private.${r.name}`),'42501');
  });
  await t.test('only signed-in members may use Little Assistant; Worship access is not required',async()=>{
   await as(103);const r=await rpc('public.assistant_begin(null,$1)',['When is the next prayer meeting?']);assert.equal(r.remaining,29);
   await as(103);assert.equal(((await rpc('public.assistant_chat_list()')).recent as unknown[]).length,1);
   await admin();await db.exec('set role anon');await deny(()=>rpc('public.assistant_begin(null,$1)',['hello']),'42501');
  });
  await t.test('begin creates a chat, counts the question and returns remaining',async()=>{
   await as(101);const r=await rpc('public.assistant_begin(null,$1)',['Can I be taken off usher?']);chatA=String(r.chatId);
   assert.equal(r.remaining,29);assert.equal((r.history as unknown[]).length,1);
  });
  const proposal=async(command:Json)=>JSON.stringify({summary:'Ask your leader',changes:[],command:{area:'worship-duty',command}});
  await t.test("a member cannot read or write another member's chat or proposal",async()=>{
   await as(101);const p=await rpc('public.assistant_reply($1,$2,$3)',[chatA,'Confirm?',await proposal({op:'request',serviceId:service,dutyId:'usher_1',expectedVersion:await version()})]);
   await as(102);
   await deny(()=>rpc('public.assistant_chat_detail($1)',[chatA]),'LVZ04');
   await deny(()=>rpc('public.assistant_begin($1,$2)',[chatA,'hi']),'LVZ04');
   await deny(()=>rpc('public.assistant_reply($1,$2,null)',[chatA,'x']),'LVZ04');
   await deny(()=>rpc('public.assistant_answer($1,$2)',[p.proposalId,'yes']),'LVZ04');
   await deny(()=>rpc('public.assistant_settle($1,null)',[p.proposalId]),'LVZ09');
   assert.deepEqual((await rpc('public.assistant_chat_list()')).recent,[]);
   assert.equal(await requests(),0);
  });
  await t.test('a proposal must name its app area',async()=>{
   await as(101);await deny(()=>rpc('public.assistant_reply($1,$2,$3)',[chatA,'x',JSON.stringify({summary:'x',changes:[],command:{op:'withdraw'}})]),'22023');
  });
  await t.test('nothing runs before Yes; No hands back nothing; Yes is claimed once and settled',async()=>{
   const command={op:'request',serviceId:service,dutyId:'usher_1',expectedVersion:await version()};
   await as(101);await rpc('public.assistant_begin($1,$2)',[chatA,'Please ask']);
   await as(101);const declined=await rpc('public.assistant_reply($1,$2,$3)',[chatA,'Confirm?',await proposal(command)]);
   assert.equal(await requests(),0,'a pending proposal saves nothing');
   await as(101);await deny(()=>rpc('public.assistant_settle($1,null)',[declined.proposalId]),'LVZ09');
   await as(101);const no=await rpc('public.assistant_answer($1,$2)',[declined.proposalId,'no']);
   assert.equal(no.status,'declined');assert.equal(await requests(),0);
   await as(101);await deny(()=>rpc('public.assistant_answer($1,$2)',[declined.proposalId,'yes']),'LVZ09');
   await as(101);const pending=await rpc('public.assistant_reply($1,$2,$3)',[chatA,'Confirm?',await proposal(command)]);
   await as(101);const yes=await rpc('public.assistant_answer($1,$2)',[pending.proposalId,'yes']);
   assert.equal(yes.status,'running');assert.deepEqual((yes.command as Json).command,command);
   await as(101);await deny(()=>rpc('public.assistant_answer($1,$2)',[pending.proposalId,'yes']),'LVZ09');
   // The server runs the module's own command with the member's session, then settles.
   await as(101);await rpc('public.worship_command($1::jsonb)',[JSON.stringify(command)]);
   await as(101);assert.equal((await rpc('public.assistant_settle($1,null)',[pending.proposalId])).status,'accepted');
   assert.equal(await requests(),1);
   await as(101);await deny(()=>rpc('public.assistant_settle($1,null)',[pending.proposalId]),'LVZ09');
   await as(101);const detail=await rpc('public.assistant_chat_detail($1)',[chatA]);
   const statuses=(detail.messages as {proposal?:{status:string}}[]).flatMap(m=>m.proposal?[m.proposal.status]:[]);
   assert.ok(statuses.includes('accepted')&&statuses.includes('declined'));
  });
  await t.test("Yes on a change the member may not make is refused by the module's rules and saves nothing",async()=>{
   await as(102);const r=await rpc('public.assistant_begin(null,$1)',['Take Usher 1 off for me']);
   const command={op:'assign',serviceId:service,dutyId:'usher_1',memberId:null,expectedVersion:await version()};
   await as(102);const p=await rpc('public.assistant_reply($1,$2,$3)',[r.chatId,'Confirm?',await proposal(command)]);
   const before=await version();
   await as(102);assert.equal((await rpc('public.assistant_answer($1,$2)',[p.proposalId,'yes'])).status,'running');
   await as(102);await deny(()=>rpc('public.worship_command($1::jsonb)',[JSON.stringify(command)]),'42501');
   await as(102);assert.equal((await rpc('public.assistant_settle($1,$2)',[p.proposalId,'42501'])).status,'failed');
   assert.equal(await version(),before);
  });
  await t.test('a new question expires the earlier pending proposal',async()=>{
   await as(102);const r=await rpc('public.assistant_begin(null,$1)',['first']);
   await as(102);const p=await rpc('public.assistant_reply($1,$2,$3)',[r.chatId,'Confirm?',JSON.stringify({summary:'x',changes:[],command:{area:'worship-duty',command:{op:'withdraw',requestId:service}}})]);
   await as(102);await rpc('public.assistant_begin($1,$2)',[r.chatId,'second']);
   await as(102);await deny(()=>rpc('public.assistant_answer($1,$2)',[p.proposalId,'yes']),'LVZ09');
  });
  await t.test('30 questions a day: the 31st is refused and the count resets the next day',async()=>{
   await admin();await db.query(`delete from app_private.assistant_daily_usage where member_id=$1`,[member(102)]);
   let last:Json={};for(let i=0;i<30;i++){await as(102);last=await rpc('public.assistant_begin(null,$1)',['q'+i]);}
   assert.equal(last.remaining,0);
   await as(102);await deny(()=>rpc('public.assistant_begin(null,$1)',['q31']),'LVZ29');
   await as(102);assert.equal((await rpc('public.assistant_chat_list()')).remaining,0);
   // Another member's count is independent.
   await as(101);assert.ok(Number((await rpc('public.assistant_chat_list()')).remaining)>0);
   // Next Los Angeles day: yesterday's row no longer counts.
   await admin();await db.query(`update app_private.assistant_daily_usage set day=day-1 where member_id=$1`,[member(102)]);
   await as(102);const next=await rpc('public.assistant_begin(null,$1)',['new day']);assert.equal(next.remaining,29);
   // A released question (AI unavailable) is given back.
   await as(102);const released=await rpc('public.assistant_release($1)',[next.chatId]);assert.equal(released.remaining,30);
   // Give-backs are capped at 3 a day, so calling release directly cannot reset the limit.
   for(let i=0;i<5;i++){await as(102);await rpc('public.assistant_begin($1,$2)',[next.chatId,'r'+i]);}
   let after:Json={};for(let i=0;i<5;i++){await as(102);after=await rpc('public.assistant_release($1)',[next.chatId]);}
   assert.equal(after.remaining,27);
  });
  await t.test('chats older than 3 days move to the archive and stay readable',async()=>{
   await as(101);const old=await rpc('public.assistant_begin(null,$1)',['old chat']);
   await admin();await db.query(`update app_private.assistant_chats set updated_at=now()-interval '4 days' where id=$1`,[old.chatId]);
   await db.query(`update app_private.assistant_chats set updated_at=now()-interval '2 days 23 hours' where id=$1`,[chatA]);
   await as(101);const list=await rpc('public.assistant_chat_list()');
   const ids=(x:unknown)=>(x as {id:string}[]).map(c=>c.id);
   assert.deepEqual(ids(list.recent),[chatA]);assert.deepEqual(ids(list.archived),[old.chatId]);
   await as(101);const detail=await rpc('public.assistant_chat_detail($1)',[old.chatId]);
   assert.equal(detail.archived,true);assert.equal((detail.messages as unknown[]).length,1);
   // Continuing an archived chat makes it recent again.
   await as(101);await rpc('public.assistant_begin($1,$2)',[old.chatId,'back again']);
   await as(101);const after=await rpc('public.assistant_chat_list()');
   assert.ok(ids(after.recent).includes(String(old.chatId)));assert.equal(ids(after.archived).length,0);
  });
  await t.test('confirmed commands are tied to the outstanding question and can be claimed only once',async()=>{
   await admin();await db.exec(await readFile('supabase/migrations/20261220120000_assistant_confirm_binding.sql','utf8'));
   await db.exec(await readFile('supabase/migrations/20261223230000_assistant_refund_lock_order.sql','utf8'));
   await db.query('delete from app_private.assistant_daily_usage where member_id=$1',[member(102)]);
   const begin=async(chat:unknown=null)=>{await as(102);return rpc('public.assistant_begin_v2($1,$2)',[chat,'Which room?']);};
   const server=async()=>{await admin();await db.exec('set role service_role');};
   const payload=JSON.stringify({summary:'Reserve Room A',changes:[{label:'Room A from 10 to 11'}],
    command:{area:'study-rooms',command:{action:'reserve'},validated:{rpc:'study_room_command',args:{p_command:{action:'reserve'}}}}});
   const reply=(q:Json)=>rpc('public.assistant_reply_v2($1,$2,$3,$4,$5)',[member(102),q.chatId,q.questionId,'Review this change',payload]);
   const answer=(proposal:unknown,decision:string,actor=member(102))=>rpc('public.assistant_answer_v2($1,$2,$3)',[actor,proposal,decision]);
   const release=(q:Json,actor=member(102))=>rpc('public.assistant_release_v2($1,$2,$3)',[actor,q.chatId,q.questionId]);

   const first=await begin();
   await deny(()=>reply(first),'42501');
   await deny(()=>rpc('public.assistant_reply($1,$2,$3)',[first.chatId,'Review',payload]),'42501');
   await deny(()=>release(first),'42501');
   const newer=await begin(first.chatId);
   await server();
   await deny(()=>reply(first),'LVZ09');
   await deny(()=>reply({...newer,chatId:member(102)}),'LVZ04');
   const declined=await reply(newer);
   await deny(()=>reply(newer),'LVZ09');
   await deny(()=>answer(declined.proposalId,'yes',member(101)),'LVZ04');
   assert.equal((await answer(declined.proposalId,'no')).status,'declined');
   await deny(()=>answer(declined.proposalId,'yes'),'LVZ09');

   const stale=await begin(first.chatId);
   await server();
   const staleReply=await reply(stale);
   const latest=await begin(first.chatId);
   await server();
   await deny(()=>answer(staleReply.proposalId,'yes'),'LVZ09');
   const {proposalId}=await reply(latest);
   const attempts=await Promise.all([answer(proposalId,'yes'),answer(proposalId,'yes')]);
   assert.equal(attempts.filter(result=>result.claimed===true).length,1);
   assert.deepEqual(attempts[0].command,JSON.parse(payload).command);
   await deny(()=>answer(proposalId,'no'),'LVZ09');
   await rpc('public.assistant_settle_v2($1,$2,null)',[member(102),proposalId]);
   const replay=await answer(proposalId,'yes');
   assert.equal(replay.status,'accepted');assert.equal(replay.claimed,false);
   await deny(()=>rpc('public.assistant_settle_v2($1,$2,null)',[member(102),proposalId]),'LVZ09');

   assert.equal((await release(latest)).refunded,false);
   for(let index=0;index<4;index++){
    const question=await begin(first.chatId);
    await server();
    await deny(()=>release(question,member(101)),'LVZ04');
    assert.equal((await release(question)).refunded,index<3);
    assert.equal((await release(question)).refunded,false);
    await deny(()=>reply(question),'LVZ09');
   }
   const before=await begin(first.chatId);
   let remaining=Number(before.remaining);
   while(remaining>0)remaining=Number((await begin(first.chatId)).remaining);
   await deny(()=>begin(first.chatId),'LVZ29');
  });
  await t.test('reservations and refunds keep the original member, question, chat and day',async()=>{
   await admin();
   await db.query('delete from app_private.assistant_daily_usage where member_id=$1',[member(102)]);
   await as(102);
   const yesterday=await rpc('public.assistant_begin_v2(null,$1)',['Earlier question']);
   await as(101);
   await deny(()=>rpc('public.assistant_begin_v2($1,$2)',[yesterday.chatId,'Another member']), 'LVZ04');
   await admin();
   await db.query('update app_private.assistant_daily_usage set day=day-1 where member_id=$1',[member(102)]);
   await db.query('update app_private.assistant_messages set question_day=question_day-1 where id=$1',[yesterday.questionId]);
   await as(102);
   const today=await rpc('public.assistant_begin_v2($1,$2)',[yesterday.chatId,'New question']);
   assert.notEqual(today.questionId,yesterday.questionId);
   assert.equal(today.remaining,29);
   const wrongChat=await rpc('public.assistant_begin_v2(null,$1)',['Separate chat']);
   assert.equal(wrongChat.remaining,28);
   await admin();await db.exec('set role service_role');
   const refund=(actor:string,chat:unknown,question:unknown)=>rpc('public.assistant_release_v2($1,$2,$3)',[actor,chat,question]);
   await deny(()=>refund(member(101),yesterday.chatId,yesterday.questionId),'LVZ04');
   assert.deepEqual(await refund(member(102),wrongChat.chatId,yesterday.questionId),{refunded:false,remaining:28});
   assert.deepEqual(await refund(member(102),yesterday.chatId,yesterday.questionId),{refunded:true,remaining:28});
   assert.deepEqual(await refund(member(102),yesterday.chatId,yesterday.questionId),{refunded:false,remaining:28});
   assert.deepEqual(await refund(member(102),today.chatId,today.questionId),{refunded:true,remaining:29});
   await admin();
   const rows=(await db.query('select questions,released from app_private.assistant_daily_usage where member_id=$1 order by day',[member(102)])).rows;
   assert.deepEqual(rows,[{questions:0,released:1},{questions:1,released:1}]);
  });
 }finally{await db.close();}
});
