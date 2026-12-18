import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

type ActivityItem={
 id:string;kind:'mention'|'reply'|'reaction';spaceId:string;spaceName:string;
 messageId:string;threadId:string|null;actorName:string;occurredAt:string;href:string;
};
type Activity={items:ActivityItem[];hasMore:boolean};
const memberId=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const denied={code:'42501'};

test('Talk Activity is a bounded, read-only feed for the current member',async()=>{
 const db=new PGlite();
 const call=async<T>(actor:number,sql:string,params:unknown[]=[])=>db.transaction(async tx=>{
  const suffix=String(actor).padStart(12,'0');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[
   '99999999-9999-4999-8999-'+suffix,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix}),
  ]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{result:T}>(sql,params)).rows[0].result;
 });
 const activity=(actor:number)=>call<Activity>(actor,'select public.talk_activity() result');
 const command=(actor:number,input:Record<string,unknown>)=>call<{id:string}>(actor,
  'select public.talk_command($1::jsonb) result',[JSON.stringify({requestId:randomUUID(),...input})]);
 const post=async(actor:number,spaceId:string,extra:Record<string,unknown>={})=>
  (await command(actor,{op:'message.post',spaceId,body:'Fictional source text',fileIds:[],pinned:false,...extra})).id;
 const react=(actor:number,messageId:string,emoji:string,on=true)=>command(actor,{op:'react',messageId,emoji,on});
 const remove=(actor:number,messageId:string)=>command(actor,{op:'message.remove',messageId});
 const timeOf=async(id:string)=>(await db.query<{at:string}>(`
  select to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') at
  from app_private.talk_messages where id=$1`,[id])).rows[0].at;
 const readState=async()=>(await db.query(`
  select
   (select jsonb_agg(to_jsonb(r) order by member_id,space_id) from app_private.talk_reads r) board,
   (select jsonb_agg(to_jsonb(r) order by member_id,message_id) from app_private.talk_thread_reads r) threads,
   (select count(*)::int from app_private.push_outbox) push`)).rows[0];
 const receiver=107,peer=105,otherUnit=102,outsider=103;
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(file=>'supabase/migrations/'+file),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(error){throw new Error(path,{cause:error});}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'activity-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at)
   select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
    ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
    ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'activity_'||n from generate_series(101,109)n;
  `);
  const board=(await db.query<{id:string}>(`select id from app_private.talk_spaces
   where group_id='22222222-2222-4222-8222-000000000001' and kind='group'`)).rows[0].id;
  const unit=(await db.query<{id:string}>(`select id from app_private.talk_spaces
   where unit_id='33333333-3333-4333-8333-000000000001' and kind='unit'`)).rows[0].id;
  assert.deepEqual(await activity(receiver),{items:[],hasMore:false});
  const parent=await post(receiver,unit);
  const boardParent=await post(receiver,board);
  const ordinary=await post(peer,unit);
  const beforeReactions=await readState();
  await react(peer,parent,'👍');
  await react(peer,parent,'❤️');
  await react(receiver,parent,'🙌');
  assert.deepEqual(await readState(),beforeReactions,'reaction commands do not mark reads or push');
  const replyId=await post(peer,unit,{parentId:parent});
  const mentionReply=await post(peer,unit,{parentId:parent,mentions:[memberId(receiver)]});
  const mentionPost=await post(peer,unit,{mentions:[memberId(receiver)]});
  const boardReply=await post(otherUnit,board,{parentId:boardParent});
  const beforeFeed=await readState();
  const feed=await activity(receiver);
  assert.deepEqual(feed.items.map(i=>[i.kind,i.messageId]),[
   ['reply',boardReply],['mention',mentionPost],['mention',mentionReply],['reply',replyId],['reaction',parent],
  ]);
  assert.equal(feed.items[1].href,`/talk/${unit}#m-${mentionPost}`);
  assert.equal(feed.items[2].href,`/talk/${unit}#thread-${parent}`);
  assert.equal(feed.items[2].threadId,parent);
  assert.equal(feed.items[4].actorName,'Eira Example');
  assert.ok(!JSON.stringify(feed).includes('Fictional source text'));
  assert.ok(!feed.items.some(i=>i.messageId===ordinary));
  assert.deepEqual(await activity(receiver),feed,'repeat reads preserve identity and order');
  assert.deepEqual(await readState(),beforeFeed,'Activity does not change any cursor or push state');
  assert.deepEqual(await activity(outsider),{items:[],hasMore:false});
  assert.deepEqual(await activity(otherUnit),{items:[],hasMore:false});
  assert.deepEqual(await activity(peer),{items:[],hasMore:false},'no self activity or someone else’s reactions');
  await assert.rejects(call(receiver,'select public.talk_activity($1) result',[memberId(peer)]),{code:'42883'});
  await assert.rejects(db.transaction(async tx=>{
   await tx.exec('set local role anon');await tx.query('select public.talk_activity()');
  }),denied);

  await command(receiver,{op:'read',spaceId:unit,at:await timeOf(mentionPost)});
  const ids=async()=>(await activity(receiver)).items.map(i=>i.messageId);
  assert.deepEqual(await ids(),[boardReply,mentionReply,replyId,parent],'board cursor clears only the top-level mention');
  await command(receiver,{op:'thread.mute',messageId:parent,muted:true});
  assert.deepEqual(await ids(),[boardReply,mentionReply],'explicit mentions retain their existing thread-mute exception');
  await command(receiver,{op:'thread.mute',messageId:parent,muted:false});
  await command(receiver,{op:'thread.read',messageId:parent,at:await timeOf(mentionReply)});
  assert.deepEqual(await ids(),[boardReply,parent],'thread cursor clears both unread replies');
  await command(receiver,{op:'space.level',spaceId:unit,level:'muted'});
  assert.deepEqual(await ids(),[boardReply],'space mute also suppresses direct mentions and reactions');
  const mutedMention=await post(peer,unit,{mentions:[memberId(receiver)]});
  assert.deepEqual(await ids(),[boardReply]);
  await command(receiver,{op:'space.level',spaceId:unit,level:'everything'});
  assert.deepEqual(await ids(),[mutedMention,boardReply,parent]);
  await react(peer,parent,'❤️',false);
  assert.equal((await activity(receiver)).items.find(i=>i.kind==='reaction')?.id,feed.items[4].id);
  await react(peer,parent,'👍',false);
  assert.deepEqual(await ids(),[mutedMention,boardReply]);

  const removedReply=await post(peer,unit,{parentId:parent});
  assert.ok((await ids()).includes(removedReply));
  await remove(peer,removedReply);
  assert.ok(!(await ids()).includes(removedReply));
  const survivingReply=await post(peer,unit,{parentId:parent});
  await react(peer,parent,'👍');
  assert.ok((await ids()).includes(survivingReply));
  await remove(receiver,parent);
  assert.deepEqual(await ids(),[mutedMention,boardReply],'removed parents suppress surviving reply and reaction links');
  const otherParent=await post(peer,unit);
  const myReply=await post(receiver,unit,{parentId:otherParent});
  await react(peer,myReply,'👍');
  const replyReaction=(await activity(receiver)).items.find(item=>item.messageId===myReply);
  assert.equal(replyReaction?.kind,'reaction');
  assert.equal(replyReaction?.href,`/talk/${unit}#thread-${otherParent}`);
  await remove(receiver,myReply);
  assert.ok(!(await ids()).includes(myReply),'a removed reaction target drops its link');
  await db.query('update public.member_placements set unit_id=null where member_id=$1 and ended_at is null',[memberId(receiver)]);
  assert.deepEqual(await ids(),[boardReply],'a refreshed feed drops revoked unit activity but keeps the accessible board');
  await assert.rejects(call(receiver,'select public.talk_space($1,null) result',[unit]),denied);

  await db.query(`
   insert into app_private.talk_messages(id,space_id,author_id,kind,body,created_at,parent_id)
   select md5('activity fixture '||n)::uuid,$1,$2,'message','Fictional reply',now(),$3
   from generate_series(1,53)n`,[board,memberId(otherUnit),boardParent]);
  const limited=await activity(receiver);
  assert.equal(limited.items.length,50);
  assert.equal(limited.hasMore,true);
  assert.equal(new Set(limited.items.map(i=>i.id)).size,50);
  assert.deepEqual(limited.items.map(i=>i.id),limited.items.map(i=>i.id).sort(),'equal timestamps have a stable tie-break');
  assert.ok(limited.items.every(i=>i.spaceId===board&&i.threadId===boardParent));
  await db.query('update app_private.account_links set enabled=false where member_id=$1',[memberId(receiver)]);
  await assert.rejects(activity(receiver),denied);
 }finally{await db.close();}
});
