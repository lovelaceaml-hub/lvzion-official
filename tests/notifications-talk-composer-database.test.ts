import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const member=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const group='22222222-2222-4222-8222-000000000001';

test('the gated Talk composer stages generic pushes and classifies only eligible plain messages',async()=>{
 const db=new PGlite();
 const one=async<T>(sql:string,args:unknown[]=[]) => (await db.query<{v:T}>(sql,args)).rows[0]?.v;
 const role=async<T>(actor:number,roleName:string,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  const suffix=String(actor).padStart(12,'0');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
   ['99999999-9999-4999-8999-'+suffix,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix})]);
  await tx.exec('set local role '+roleName);
  return (await tx.query<{v:T}>(sql,args)).rows[0]?.v;
 });
 const command=(actor:number,input:Record<string,unknown>)=>role<{id:string;ok:boolean}>(actor,'authenticated',
  'select public.talk_command($1) v',[JSON.stringify({requestId:randomUUID(),...input})]);
 const classification=(id:string)=>one<string>('select context v from app_private.talk_push_contexts where message_id=$1',[id]);
 const queued=(id:string)=>one<{member:string;body:string;detail:string|null;kind:string}[]>(`select coalesce(jsonb_agg(
  jsonb_build_object('member',member_id,'body',body,'detail',detail,'kind',kind)),'[]') v
  from app_private.push_outbox where reference='talk:'||$1`,[id]);
 const claim=()=>role<{id:string;attempt:number;body:string}[]>(0,'service_role','select public.push_claim_for_delivery(50,true) v');
 const payload=(row:{id:string;attempt:number})=>role<{body:string}|null>(0,'service_role',
  'select public.push_talk_payload($1,$2) v',[row.id,row.attempt]);
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const file of ['supabase/tests/bootstrap.sql',...migrations.map(file=>'supabase/migrations/'+file),'supabase/seed/fictional_members.sql']){
   await db.exec(await readFile(file,'utf8'));
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'composer-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,103)n;
   insert into auth.sessions(id,user_id,created_at)
   select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour'
   from generate_series(101,103)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'composer_'||n from generate_series(101,103)n;
  `);
  const space=await one<string>("select id v from app_private.talk_spaces where kind='group' and group_id=$1",[group]);
  const post=(body:string,options:Record<string,unknown>={})=>command(101,{op:'message.post',spaceId:space,body,fileIds:[],pinned:false,...options});
  for(const n of [101,102,103]){
   await role(n,'authenticated','select public.notification_command($1) v',[JSON.stringify({op:'subscribe',
    endpoint:'https://fcm.googleapis.com/fcm/send/fictional-composer-'+n,p256dh:'B'+'a'.repeat(86),auth:'c'.repeat(22),label:'Fictional device'})]);
  }
  await command(102,{op:'space.level',spaceId:space,level:'everything'});
  await role(102,'authenticated','select public.notification_command($1) v',[JSON.stringify({
   op:'save',expectedVersion:0,reminders:true,asks:true,changes:true,announcements:true,reviews:true,showDetails:true})]);
  await role(102,'authenticated','select public.talk_set_ordinary_text(true) v');

  await assert.rejects(role(101,'authenticated','update app_private.talk_push_producer_settings set enabled=true'),{code:'42501'});
  await assert.rejects(role(101,'authenticated','select * from app_private.talk_push_contexts'),{code:'42501'});
  await assert.rejects(role(101,'authenticated','select * from app_private.push_outbox'),{code:'42501'});
  await assert.rejects(role(101,'authenticated','select public.push_claim_for_delivery(50,true) v'),{code:'42501'});
  await assert.rejects(role(0,'service_role','select app_private.talk_classify_composer_push($1,$2) v',[member(101),randomUUID()]),{code:'42501'});

  const requestId=randomUUID();
  const off=await post('Fictional post while disabled',{requestId});
  assert.equal(await classification(off.id),undefined);
  assert.deepEqual(await queued(off.id),[]);
  await db.exec('update app_private.talk_push_producer_settings set enabled=true');
  assert.equal((await post('Fictional post while disabled',{requestId})).id,off.id);
  assert.deepEqual(await queued(off.id),[],'new enablement never stages an old receipt');
  await assert.rejects(command(103,{op:'message.post',spaceId:space,body:'Outside the room',fileIds:[],pinned:false}),{code:'42501'});
  await assert.rejects(post('Fictional post bearing untrusted metadata',{context:'ordinary'}),{code:'22023'});

  const liveRequest=randomUUID();
  const live=await post('Fictional ordinary body',{requestId:liveRequest});
  assert.equal(await classification(live.id),'ordinary');
  const generic=[{member:member(102),body:'You have an update in Talk.',detail:null,kind:'talk'}];
  assert.deepEqual(await queued(live.id),generic,'only the addressed board audience gets generic queue text');
  await post('Fictional ordinary body',{requestId:liveRequest});
  assert.deepEqual(await queued(live.id),generic,'an idempotent post cannot enqueue twice');

  const [claimed]=await claim();
  assert.equal(claimed.body,'You have an update in Talk.');
  assert.equal((await payload(claimed))?.body,'Fictional ordinary body');
  const reply=await post('Fictional plain reply',{parentId:live.id});
  assert.equal(await classification(reply.id),'ordinary');
  assert.deepEqual(await queued(reply.id),generic);
  assert.equal(await one<string>('select app_private.talk_push_ordinary_text($1) v',[reply.id]),'Fictional plain reply');

  const unknown=await post('Fictional reply under an unclassified root',{parentId:off.id});
  assert.equal(await classification(unknown.id),undefined);
  assert.deepEqual(await queued(unknown.id),generic);
  await command(101,{op:'message.edit',messageId:live.id,body:'Fictional replacement text'});
  assert.equal((await payload(claimed))?.body,'You have an update in Talk.','an edited revision cannot use the old classification');
  assert.equal(await one<string|null>('select app_private.talk_push_ordinary_text($1) v',[reply.id]),null,'a root edit also invalidates reply previews');

  const file=randomUUID();
  await db.query(`insert into app_private.talk_files(id,space_id,uploader_id,object_name,mime,size_bytes,file_name,kind)
   values($1,$2,$3,$4,'text/plain',10,'fictional.txt','file')`,[file,space,member(101),space+'/'+file]);
  const attachment=await post('Fictional post with an attachment',{fileIds:[file]});
  assert.equal(await classification(attachment.id),undefined);
  assert.deepEqual(await queued(attachment.id),generic);

  const poll=await command(101,{op:'poll.create',spaceId:space,question:'Fictional plan?',options:['First','Second'],multi:false,closesAt:null});
  assert.equal(await classification(poll.id),undefined);
  assert.deepEqual(await queued(poll.id),[],'the poll command is not the composer notification source');

  const unit=await one<string>("select id v from app_private.talk_spaces where kind='unit' and unit_id='33333333-3333-4333-8333-000000000001'");
  const forwarded=await command(101,{op:'message.forward',spaceId:unit,messageId:live.id,body:'Fictional note'});
  assert.equal(await classification(forwarded.id),undefined);
  assert.deepEqual(await queued(forwarded.id),[],'forwarding is outside this producer');

  await db.exec('update app_private.talk_group_leaders_settings set enabled=true');
  const leaderRoom=await one<string>("select id v from app_private.talk_spaces where kind='group_leaders' and group_id=$1",[group]);
  await db.query(`insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
   values($1,'group_leader',$2,now()-interval '1 day')`,[member(103),group]);
  await command(103,{op:'space.level',spaceId:leaderRoom,level:'everything'});
  const leaderPost=await post('Fictional leaders-only post',{spaceId:leaderRoom});
  assert.equal(await classification(leaderPost.id),undefined);
  assert.deepEqual(await queued(leaderPost.id),[{...generic[0],member:member(103)}]);

  const quietHours=async(enabled:boolean)=>{
   const times=await one<[string,string]>(`select jsonb_build_array(
    to_char((now() at time zone 'America/Los_Angeles')-interval '10 minutes','HH24:MI'),
    to_char((now() at time zone 'America/Los_Angeles')+interval '10 minutes','HH24:MI')) v`);
   await role(102,'authenticated','select public.talk_set_quiet_hours($1,$2,$3) v',
    [enabled,enabled?times[0]:null,enabled?times[1]:null]);
  };
  await quietHours(true);
  const quiet=await post('Fictional post during quiet hours');
  assert.deepEqual(await queued(quiet.id),[]);
  await quietHours(false);
  assert.deepEqual(await queued(quiet.id),[],'leaving quiet hours does not backfill phone alerts');
  await command(102,{op:'space.level',spaceId:space,level:'muted'});
  assert.equal(await payload(claimed),null,'a mute after claim suppresses submission');
  const muted=await post('Fictional muted post');
  assert.deepEqual(await queued(muted.id),[]);
  await command(102,{op:'space.level',spaceId:space,level:'everything'});
  const replyRow=await one<string>("select id v from app_private.push_outbox where reference='talk:'||$1",[reply.id]);
  const stale=(await claim()).find(item=>item.id===replyRow);
  assert.ok(stale,'a previously queued current message is still eligible after allowing alerts');
  await db.query('update app_private.account_links set enabled=false where member_id=$1',[member(102)]);
  assert.equal(await payload(stale),null,'revoking the account after claim suppresses submission');

  await db.exec('update app_private.talk_push_producer_settings set enabled=false');
  const rolledBack=await post('Fictional post after rollback');
  assert.equal(await classification(rolledBack.id),undefined);
  assert.deepEqual(await queued(rolledBack.id),[]);
 }finally{
  await db.close();
 }
});
