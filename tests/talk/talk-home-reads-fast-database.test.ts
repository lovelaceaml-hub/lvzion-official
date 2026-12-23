import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Migration 20261225020000_talk_home_reads_fast must change speed only. This builds a busy fictional church
// on every earlier migration, records what each member is shown, applies the migration and reads again:
// every answer has to be identical. Never connects to Supabase or any hosted service.
const target='20261225020000_talk_home_reads_fast.sql';
const pad=(n:number)=>String(n).padStart(12,'0');
const mid=(n:number)=>'44444444-4444-4444-8444-'+pad(n);
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002',unitB1='33333333-3333-4333-8333-000000000003';
// Seed: A1 Ava (unit leader), Eira (pastoral staff), Gina; A2 Ben, Isla; B1 Cara (group B leader), Devin (technical), Hugo.
// Added here: Isla leads group A, 110 is a confirmed signup without a placement, 111 is placed with no login use.
const P={ava:101,ben:102,cara:103,devin:104,eira:105,finn:106,gina:107,hugo:108,isla:109,newcomer:110,quiet:111};
const everyone=Object.values(P);

test('Home reads are the same before and after the faster version, for every kind of member',async()=>{
 const db=new PGlite();
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+pad(actor),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+pad(actor)})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 /** One read as one member: the answer, or the refusal code. Both must survive the migration unchanged. */
 const read=async(as:number,sql:string,params:unknown[]=[])=>{actor=as;try{return{answer:await call<unknown>(sql,params)};}catch(e){return{refused:(e as {code?:string}).code??String(e)};}};
 const snapshot=async()=>{
  const out:Record<string,unknown>={};
  for(const n of everyone){
   out[n+' unread']=await read(n,'select public.talk_unread() v');
   out[n+' activity']=await read(n,'select public.talk_activity() v');
   out[n+' inbox']=await read(n,'select public.talk_inbox(null) v');
   out[n+' inbox A']=await read(n,'select public.talk_inbox($1::uuid) v',[groupA]);
   out[n+' workspace']=await read(n,'select public.member_workspace() v');
  }
  // The rule itself, for every member and every space, straight from the private function.
  out.spaces=(await db.query(`select m.id member,array_agg(s.id order by s.id) spaces from public.members m
   left join lateral app_private.talk_my_spaces(m.id) s on true group by m.id order by m.id`)).rows;
  return out;
 };
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  assert.ok(all.includes(target),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<target).map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into public.members(id,display_name,status) values('${mid(P.newcomer)}','Jo Example','intake'),('${mid(P.quiet)}','Kit Example','active');
   insert into public.member_placements(id,member_id,group_id,unit_id,started_at) values(gen_random_uuid(),'${mid(P.quiet)}','${groupB}',null,now()-interval '5 days');
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'home-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,111)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,111)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'home_'||n from generate_series(101,111)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values('${mid(P.hugo)}','member_administrator',now()-interval '1 day');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());`);
  // Things the member list shows to people who manage: an invitation, a pending transfer and audit lines.
  await db.exec(`
   insert into app_private.invitations(member_id,expected_email,token_digest,expires_at,created_by)
    values('${mid(P.gina)}','gina-invite@example.invalid',repeat('a',64),now()+interval '2 days','${mid(P.isla)}');
   insert into app_private.transfer_requests(member_id,source_placement_id,destination_group_id,destination_unit_id,requested_by,reason)
    select '${mid(P.gina)}',p.id,'${groupB}','${unitB1}','${mid(P.isla)}','Fictional move for the test'
    from public.member_placements p where p.member_id='${mid(P.gina)}' and p.ended_at is null;
   insert into app_private.audit_events(actor_member_id,operation,target_member_id,reason)
    values('${mid(P.isla)}','fictional.note','${mid(P.gina)}','Fictional reason');`);

  const boardA=await sid('group',groupA),boardB=await sid('group',groupB),chatA1=await sid('unit',unitA1),chatA2=await sid('unit',unitA2),chatB1=await sid('unit',unitB1);
  // Group A board: a mention, replies (one from the mentioned member), a removed message, a reaction and a mute.
  const ask=await post(P.gina,boardA,'@Ben Example can you bring chairs?',{mentions:[mid(P.ben)]});
  const reply=await post(P.ben,boardA,'Fictional yes, six chairs',{parentId:ask.id});
  await post(P.isla,boardA,'Fictional thank you both',{parentId:ask.id});
  const gone=await post(P.eira,boardA,'Fictional removed line');
  await cmd(P.eira,{op:'message.remove',messageId:gone.id});
  await cmd(P.ava,{op:'react',messageId:ask.id,emoji:'🙏',on:true});
  await cmd(P.isla,{op:'react',messageId:reply.id,emoji:'❤️',on:true});
  await cmd(P.ava,{op:'thread.mute',messageId:ask.id,muted:true});
  // Unit A1: only Ava writes, so for Ava this space holds nothing from anyone else. Unit A2: read by Ben, not by Isla.
  await post(P.ava,chatA1,'Fictional A1 note from its leader');
  const a2=await post(P.isla,chatA2,'Fictional A2 note');
  await post(P.ben,chatA2,'Fictional A2 answer',{parentId:a2.id});
  await cmd(P.ben,{op:'read',spaceId:chatA2,at:new Date().toISOString()});
  // Group B: a board post, and unit B1 stays empty. Hugo has read the board; Cara and Kit have not.
  await post(P.cara,boardB,'Fictional group B announcement');
  await cmd(P.hugo,{op:'read',spaceId:boardB,at:new Date().toISOString()});
  assert.equal((await db.query<{n:number}>(`select count(*)::int n from app_private.talk_messages where space_id=$1`,[chatB1])).rows[0].n,0);

  const before=await snapshot();
  await db.exec(await readFile('supabase/migrations/'+target,'utf8'));
  const after=await snapshot();
  for(const key of Object.keys(before))assert.deepEqual(after[key],before[key],key);

  // The comparison means something only if the data reached every branch.
  const answer=(key:string)=>(before[key] as {answer?:Record<string,unknown>;refused?:string});
  assert.deepEqual(answer(P.ben+' unread').answer,{spaces:1,forYou:1},'Ben has a mention waiting');
  assert.ok(((answer(P.gina+' activity').answer?.items as unknown[])??[]).length>0,'Gina sees activity on her thread');
  assert.deepEqual(answer(P.ava+' unread').answer?.spaces,1,'Ava has the board, not her own unit note');
  assert.deepEqual(answer(P.newcomer+' unread').answer,{spaces:0,forYou:0},'an unplaced signup has nothing in Talk');
  for(const list of ['transfers','audit']){
   assert.ok(((answer(P.isla+' workspace').answer?.[list] as unknown[])??[]).length>=1,'a group leader sees '+list);
   assert.deepEqual(answer(P.ben+' workspace').answer?.[list],[],'an ordinary member sees no '+list);
  }
  assert.ok(((answer(P.cara+' workspace').answer?.transfers as unknown[])??[]).length>=1,'the leader of the receiving group sees the transfer');
  assert.ok(((answer(P.isla+' workspace').answer?.managedMembers as unknown[])??[]).length>=5,'a group leader sees her members');
  assert.ok(((answer(P.hugo+' workspace').answer?.managedMembers as unknown[])??[]).length>=9,'a member administrator sees everyone');
  assert.deepEqual(answer(P.ben+' workspace').answer?.managedMembers,[],'an ordinary member manages nobody');
  assert.deepEqual((answer(P.ben+' workspace').answer?.onboarding as {linkedMemberIds:unknown[]}).linkedMemberIds,[],'and sees no login list');
  assert.ok((answer(P.isla+' workspace').answer?.onboarding as {linkedMemberIds:unknown[]}).linkedMemberIds.length>=5,'a leader sees who has a login');

  // Both new helpers stay private.
  const open=await db.query<{n:number}>(`select count(*)::int n from information_schema.routine_privileges
   where specific_schema='app_private' and routine_name in ('talk_my_space','talk_my_active_spaces') and grantee in ('PUBLIC','anon','authenticated','service_role')`);
  assert.equal(open.rows[0].n,0);
  // Applying it twice must stop, not overwrite: the expected text is gone after the first run.
  await assert.rejects(db.exec(await readFile('supabase/migrations/'+target,'utf8')));
 }finally{await db.close();}
});
