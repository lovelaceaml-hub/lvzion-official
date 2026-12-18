import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk Slice 2 (migration 20261218200100_talk_replies_mentions) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
// The seed has Ava leading unit A1; here Isla also leads group A.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002';
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};

type Message={id:string;body:string|null;parentId:string|null;removed:boolean;canEdit:boolean;canReply:boolean;canClose:boolean;canPin:boolean;
 repliesClosed:boolean;replyCount:number;lastReplyAt:string|null;replyNew:number;muted:boolean;forMe:boolean;
 mentions:{id:string;name:string}[];mentionLeaders:boolean;mentionAll:boolean};
type Space={messages:Message[];pinned:Message[];people:{id:string;name:string;leader:boolean}[]|null};
type Thread={message:Message;replies:Message[];readAt:string|null;following:boolean};
type Inbox={spaces:{id:string;name:string;unread:number;forYou:number}[]};

test('Talk replies and mentions: one level, following, for you counts, closing, edit window, pin limit, retention',async()=>{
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
 const inbox=(as:number)=>{actor=as;return call<Inbox>('select public.talk_inbox(null) v');};
 const space=(as:number,id:string)=>{actor=as;return call<Space>('select public.talk_space($1::uuid,null) v',[id]);};
 const thread=(as:number,id:string)=>{actor=as;return call<Thread>('select public.talk_thread($1::uuid) v',[id]);};
 const unread=(as:number)=>{actor=as;return call<{spaces:number;forYou:number}>('select public.talk_unread() v');};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string|null,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const denied=async(fn:()=>Promise<unknown>,code='42501',message?:string)=>{
  await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code&&(!message||(e as Error).message===message));checks++;};
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 const forYou=async(as:number,name:string)=>(await inbox(as)).spaces.find(s=>s.name===name)?.forYou;
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes('20261218200100_talk_replies_mentions.sql'),'migration present');
  for(const path of ['supabase/tests/bootstrap.sql',...all.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const boardA=await sid('group',groupA),chatA1=await sid('unit',unitA1),chatA2=await sid('unit',unitA2);

  // The people who can be named are the people who can read the space.
  const board=await space(P.gina,boardA);
  const names=board.people!.map(p=>p.name);
  ok(names.includes('Ben Example'),'group members are listed');
  ok(!board.people!.some(p=>p.id===mid(P.cara)),'someone from another group is not');
  eq(board.people!.find(p=>p.id===mid(P.isla))?.leader,true,'leaders are marked');
  const chat=await space(P.gina,chatA1);
  ok(!chat.people!.some(p=>p.id===mid(P.ben)),'a unit chat lists only its own people');

  // A question with a mention; replies one level deep.
  const ask=await post(P.gina,boardA,'@Ben Example can you bring chairs?',{mentions:[mid(P.ben)]});
  await denied(()=>post(P.gina,boardA,'Fictional',{mentions:[mid(P.cara)]}),'23514','TALK_MENTION');
  await denied(()=>post(P.gina,boardA,'@everyone hello',{mentionAll:true}),'42501');
  eq((await unread(P.ben)).forYou,1,'Ben is named');
  eq(await forYou(P.ben,'Demo Group A'),1);
  eq(await forYou(P.eira,'Demo Group A'),0,'Eira is not');
  const asked=(await space(P.ben,boardA)).messages.find(m=>m.id===ask.id)!;
  eq([asked.forMe,asked.mentions.map(m=>m.id),asked.canReply,asked.canClose],[true,[mid(P.ben)],true,false]);

  const r1=await post(P.ben,boardA,'Fictional yes, six chairs',{parentId:ask.id});
  await denied(()=>post(P.eira,boardA,'Reply to a reply',{parentId:r1.id}),'22023');
  await denied(()=>post(P.ben,chatA2,'Wrong space',{parentId:ask.id}));
  await denied(()=>post(P.isla,boardA,'Pinned reply',{parentId:ask.id,pinned:true}),'22023');
  let view=await space(P.gina,boardA);
  ok(!view.messages.some(m=>m.id===r1.id),'replies stay under their message');
  const parent=view.messages.find(m=>m.id===ask.id)!;
  eq([parent.replyCount,parent.replyNew],[1,1],'the asker follows and has one new reply');
  eq(await forYou(P.gina,'Demo Group A'),1,'a reply in your thread is for you');
  eq((await inbox(P.gina)).spaces.find(s=>s.name==='Demo Group A')?.unread,0,'replies do not make the whole space unread');
  eq(await forYou(P.ben,'Demo Group A'),0,'replying means Ben has read the thread');

  // Reading the thread clears it; muting stops the counting.
  let t=await thread(P.gina,ask.id);
  eq([t.following,t.replies.map(r=>r.id),t.readAt],[true,[r1.id],null]);
  ok((await cmd(P.gina,{op:'thread.read',messageId:ask.id,at:t.replies.at(-1)!.lastReplyAt??new Date().toISOString()})).ok);
  eq(await forYou(P.gina,'Demo Group A'),0);
  await post(P.eira,boardA,'Fictional I can help too',{parentId:ask.id});
  eq(await forYou(P.gina,'Demo Group A'),1);
  eq(await forYou(P.ben,'Demo Group A'),1,'Ben replied, so he follows too');
  eq(await forYou(P.isla,'Demo Group A'),0,'Isla is not in the thread');
  ok((await cmd(P.ben,{op:'thread.mute',messageId:ask.id,muted:true})).ok);
  eq(await forYou(P.ben,'Demo Group A'),0,'muted');
  t=await thread(P.ben,ask.id);eq([t.following,t.message.muted],[false,true]);
  await cmd(P.ben,{op:'thread.mute',messageId:ask.id,muted:false});
  eq(await forYou(P.ben,'Demo Group A'),1,'unmuted');
  await denied(()=>thread(P.cara,ask.id));
  await denied(()=>cmd(P.cara,{op:'thread.read',messageId:ask.id,at:new Date().toISOString()}));

  // @leaders names the space's leaders; @everyone is for leaders and reaches every reader.
  const toLeaders=await post(P.ben,boardA,'Fictional question for @leaders',{mentionLeaders:true});
  eq(await forYou(P.isla,'Demo Group A'),1,'the group leader is named');
  eq(await forYou(P.eira,'Demo Group A'),0,'members are not');
  await post(P.ben,boardA,'Fictional more detail',{parentId:toLeaders.id});
  eq(await forYou(P.isla,'Demo Group A'),2,'a leader named by @leaders follows the thread');
  eq(await forYou(P.eira,'Demo Group A'),0);
  await cmd(P.isla,{op:'thread.read',messageId:toLeaders.id,at:new Date().toISOString()});
  eq(await forYou(P.isla,'Demo Group A'),0);
  const everyone=await post(P.isla,boardA,'@everyone Example rehearsal moved',{mentionAll:true});
  eq(await forYou(P.eira,'Demo Group A'),1,'everyone is named');
  eq(await forYou(P.isla,'Demo Group A'),0,'posting reads the space, and your own message is not for you');
  ok(toLeaders.ok&&everyone.ok);
  await cmd(P.eira,{op:'read',spaceId:boardA,at:new Date().toISOString()});
  eq(await forYou(P.eira,'Demo Group A'),0,'reading the space clears its mentions');

  // A leader closes replies; members can no longer answer, leaders still can.
  await denied(()=>cmd(P.gina,{op:'thread.close',messageId:ask.id,closed:true}));
  ok((await cmd(P.isla,{op:'thread.close',messageId:ask.id,closed:true})).ok);
  await denied(()=>post(P.eira,boardA,'Too late',{parentId:ask.id}),'23514','TALK_CLOSED');
  ok((await post(P.isla,boardA,'Fictional thanks all, sorted',{parentId:ask.id})).ok,'a leader still can');
  view=await space(P.eira,boardA);
  eq([view.messages.find(m=>m.id===ask.id)?.repliesClosed,view.messages.find(m=>m.id===ask.id)?.canReply],[true,false]);

  // Removing a message with replies leaves a removed line; its replies stay readable.
  ok((await cmd(P.gina,{op:'message.remove',messageId:ask.id})).ok);
  view=await space(P.eira,boardA);
  const gone=view.messages.find(m=>m.id===ask.id)!;
  eq([gone.removed,gone.body,gone.mentions,gone.canReply,gone.replyCount],[true,null,[],false,3]);
  eq((await thread(P.eira,ask.id)).replies.length,3);
  await denied(()=>post(P.eira,boardA,'On a removed message',{parentId:ask.id}));
  ok((await cmd(P.eira,{op:'thread.mute',messageId:ask.id,muted:true})).ok,'a removed message with replies can still be muted');
  eq((await thread(P.eira,ask.id)).message.muted,true);
  await cmd(P.eira,{op:'thread.mute',messageId:ask.id,muted:false});
  await denied(()=>cmd(P.cara,{op:'thread.mute',messageId:ask.id,muted:true}));
  const lone=await post(P.eira,boardA,'Fictional lone message');
  await cmd(P.eira,{op:'message.remove',messageId:lone.id});
  ok(!(await space(P.eira,boardA)).messages.some(m=>m.id===lone.id),'a removed message without replies disappears');

  // A long thread sends its newest 500 replies and says how many earlier ones are left out.
  const long=await post(P.ben,chatA2,'Fictional long thread');
  await db.exec(`insert into app_private.talk_messages(space_id,author_id,kind,body,parent_id,created_at)
   select '${chatA2}','${mid(P.isla)}','message','Fictional reply '||n,'${long.id}',clock_timestamp()-interval '1 hour'+n*interval '1 second' from generate_series(1,502)n`);
  const big=await thread(P.ben,long.id) as Thread&{earlier:number};
  eq([big.replies.length,big.earlier,big.replies.at(-1)?.body,big.replies[0].body],[500,2,'Fictional reply 502','Fictional reply 3']);

  // Edits: 24 hours; taking a name out of the text drops the mention.
  const named=await post(P.gina,chatA1,'@Eira Example and @Ava Example see you',{mentions:[mid(P.eira),mid(P.ava)]});
  await cmd(P.gina,{op:'message.edit',messageId:named.id,body:'@Eira Example see you'});
  eq((await space(P.gina,chatA1)).messages.find(m=>m.id===named.id)?.mentions.map(m=>m.id),[mid(P.eira)]);
  await db.exec(`update app_private.talk_messages set created_at=clock_timestamp()-interval '25 hours' where id='${named.id}'`);
  await denied(()=>cmd(P.gina,{op:'message.edit',messageId:named.id,body:'Later'}),'23514','TALK_EDIT_LATE');
  eq((await space(P.gina,chatA1)).messages.find(m=>m.id===named.id)?.canEdit,false);

  // At most five pins in a space.
  for(let i=0;i<5;i++)await post(P.ava,chatA1,'Fictional pin '+i,{pinned:true});
  await denied(()=>post(P.ava,chatA1,'Sixth pin',{pinned:true}),'23514','TALK_PIN_LIMIT');
  const extra=await post(P.ava,chatA1,'Fictional not pinned');
  await denied(()=>cmd(P.ava,{op:'message.pin',messageId:extra.id,pinned:true}),'23514','TALK_PIN_LIMIT');

  // Retention: replies go after 90 days; the removed message goes once its replies are gone.
  await db.exec(`update app_private.talk_messages set created_at=clock_timestamp()-interval '91 days' where id='${ask.id}' or parent_id='${ask.id}'`);
  const report=(await db.query<{v:{removedMessages:number}}>('select app_private.talk_maintenance() v')).rows[0].v;
  ok(report.removedMessages>=3,'old replies cleared');
  await db.query('select app_private.talk_maintenance()');
  const left=await db.query<{n:number}>(`select count(*)::int n from app_private.talk_messages where id='${ask.id}' or parent_id='${ask.id}'`);
  eq(left.rows[0].n,0,'the thread is gone after 90 days');
  const mentionRows=await db.query<{n:number}>(`select count(*)::int n from app_private.talk_mentions n join app_private.talk_messages m on m.id=n.message_id where m.deleted_at is not null`);
  eq(mentionRows.rows[0].n,0,'no mentions kept on removed messages');

  // Nothing new is open to the browser directly.
  for(const t of ['talk_mentions','talk_thread_reads','talk_thread_mutes'])
   await denied(()=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query(`select * from app_private.${t}`);}));
  console.log(`talk replies database checks: ${checks}`);
 }finally{await db.close();}
});
