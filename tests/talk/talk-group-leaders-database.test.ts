import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

const groupA='22222222-2222-4222-8222-000000000001';
const groupB='22222222-2222-4222-8222-000000000002';
const unitA1='33333333-3333-4333-8333-000000000001';
const memberId=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};
const denied={code:'42501'};

test('Private Talk rooms follow current group and unit appointments',async()=>{
 const db=new PGlite();
 const rpc=async<T>(actor:number,name:string,args:unknown[]=[],topic?:string)=>db.transaction(async tx=>{
  const suffix=String(actor).padStart(12,'0');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",
   ['99999999-9999-4999-8999-'+suffix,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix})]);
  if(topic)await tx.query("select set_config('realtime.topic',$1,true)",[topic]);
  await tx.exec('set local role authenticated');
  const result=await tx.query<{result:T}>(name,args);
  return result.rows[0].result;
 });
 const inbox=async(actor:number,group:string|null=null)=>(await rpc<{spaces:{id:string;kind:string;unread:number;forYou:number}[]}>(
  actor,'select public.talk_inbox($1::uuid) result',[group])).spaces;
 const detail=(actor:number,id:string)=>rpc<{
  space:{kind:string;leader:boolean;who:string};people:{id:string}[];messages:{id:string;body:string}[];
 }>(actor,'select public.talk_space($1::uuid,null::timestamptz) result',[id]);
 const settings=async(actor:number)=>(await rpc<{spaces:{spaceId:string;level:string}[]}>(actor,'select public.talk_preferences() result')).spaces;
 const count=(actor:number)=>rpc<{spaces:number;forYou:number}>(actor,'select public.talk_unread() result');
 const activity=async(actor:number)=>(await rpc<{items:{spaceId:string;messageId:string;kind:string;href:string}[]}>(
  actor,'select public.talk_activity() result')).items;
 const listen=(actor:number,id:string)=>rpc<boolean>(actor,'select public.talk_can_listen($1) result',['talk:'+id]);
 const file=(actor:number,id:string)=>rpc<{name:string}>(actor,'select public.talk_file_open($1::uuid) result',[id]);
 const command=(actor:number,input:Record<string,unknown>)=>rpc<{ok:boolean;id:string}>(actor,
  'select public.talk_command($1::jsonb) result',[JSON.stringify({requestId:randomUUID(),...input})]);
 const post=(actor:number,spaceId:string,body:string,extra={})=>command(actor,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(file=>'supabase/migrations/'+file),'supabase/seed/fictional_members.sql']){
   await db.exec(await readFile(path,'utf8'));
  }
  const rooms=await db.query<{kind:string;group_id:string;id:string}>(`
   select kind,group_id,id from app_private.talk_spaces where kind in ('group','group_leaders')`);
  const room=(group:string,kind:string)=>rooms.rows.find(x=>x.group_id===group&&x.kind===kind)!.id;
  const roomA=room(groupA,'group_leaders'),roomB=room(groupB,'group_leaders'),boardA=room(groupA,'group');
  const newGroup=randomUUID();
  await db.query('insert into public.church_groups(id,age_category_id,name) select $1,age_category_id,$2 from public.church_groups where id=$3',
   [newGroup,'New fictional group',groupA]);
  const newRooms=await db.query<{kind:string}>('select kind from app_private.talk_spaces where group_id=$1 order by kind',[newGroup]);
  assert.deepEqual(newRooms.rows.map(x=>x.kind),['group','group_leaders']);
  assert.notEqual(roomA,boardA,'the ordinary board is a separate space');
  assert.equal(rooms.rows.filter(x=>x.kind==='group_leaders').length,rooms.rows.filter(x=>x.kind==='group').length);
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'leader-talk-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at)
   select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour'
   from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'lt_'||n
   from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
   values('${memberId(P.isla)}','group_leader','${groupA}',now()-interval '1 day'),
    ('${memberId(P.cara)}','group_leader','${groupA}',now()-interval '1 day'),
    ('${memberId(P.ben)}','group_leader','${groupA}',now()+interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at)
   values('${memberId(P.hugo)}','unit_leader','${unitA1}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,appointed_at)
   values('${memberId(P.eira)}','member_administrator',now()-interval '1 day');
   insert into app_private.bootstrap_receipts(auth_user_id)
   values('99999999-9999-4999-8999-000000000105') on conflict(singleton)
   do update set auth_user_id=excluded.auth_user_id;
  `);
  assert.equal((await inbox(P.isla)).some(x=>x.id===roomA),false,'the deployment starts off');
  assert.equal(await listen(P.hugo,roomA),false);
  await assert.rejects(detail(P.isla,roomA),denied);
  await assert.rejects(post(P.isla,roomA,'Room is off'),denied);
  await assert.rejects(rpc(P.isla,'update app_private.talk_group_leaders_settings set enabled=true returning enabled result'),denied);

  await db.exec('update app_private.talk_group_leaders_settings set enabled=true');
  assert.deepEqual((await inbox(P.hugo)).filter(x=>x.kind==='group_leaders').map(x=>x.id),[roomA],
   'a unit appointment works across personal placements and does not open the leader room of that placement');
  assert.equal((await inbox(P.cara)).some(x=>x.id===roomA),true,'an outside group leader gets their named room');
  assert.equal((await inbox(P.isla,groupA)).some(x=>x.id===roomA),false,'the ordinary Our Group Talk list stays separate');
  assert.equal((await db.query<{owner:boolean}>('select app_private.is_owner($1) owner',[memberId(P.eira)])).rows[0].owner,true);
  for(const actor of [P.ben,P.eira,P.gina]){
   assert.equal((await inbox(actor)).some(x=>x.id===roomA),false);
   assert.equal(await listen(actor,roomA),false);
   await assert.rejects(detail(actor,roomA),denied);
   await assert.rejects(post(actor,roomA,'Ordinary member'),denied);
  }
  assert.equal(await listen(P.hugo,roomB),false);
  const view=await detail(P.hugo,roomA);
  assert.equal(view.space.kind,'group_leaders');
  assert.equal(view.space.leader,false,'unit membership does not grant room-wide moderation');
  assert.equal((await detail(P.cara,roomA)).space.leader,true);
  assert.ok(view.people.some(x=>x.id===memberId(P.ava)));
  assert.ok(!view.people.some(x=>x.id===memberId(P.gina)));
  assert.equal(await listen(P.hugo,roomA),true);
  const signals=(actor:number)=>rpc<number>(actor,"select count(*)::int result from realtime.messages where topic=$1",['talk:'+roomA],'talk:'+roomA);

  const preference={op:'space.level',spaceId:roomA,level:'muted',requestId:randomUUID()};
  assert.equal((await settings(P.hugo)).find(s=>s.spaceId===roomA)?.level,'for_me');
  await command(P.hugo,preference);
  assert.equal((await settings(P.hugo)).find(s=>s.spaceId===roomA)?.level,'muted');
  assert.equal((await settings(P.ava)).find(s=>s.spaceId===roomA)?.level,'for_me');
  await assert.rejects(command(P.gina,preference),denied);

  const upload={op:'file.start',spaceId:roomA,name:'Fictional.txt',mime:'text/plain',size:10,requestId:randomUUID()};
  const uploaded=await command(P.hugo,upload);
  const body='Fictional leader room text';
  const message=await post(P.hugo,roomA,body,{fileIds:[uploaded.id],mentions:[memberId(P.ava)]});
  assert.equal((await detail(P.ava,roomA)).messages[0]?.body,body);
  assert.equal((await inbox(P.ava)).find(x=>x.id===roomA)?.forYou,1);
  assert.equal((await count(P.ava)).spaces,1);
  assert.equal((await count(P.gina)).spaces,0);
  const activityForAva=(await activity(P.ava)).find(item=>item.spaceId===roomA);
  assert.equal(activityForAva?.kind,'mention');
  assert.equal(activityForAva?.messageId,message.id);
  assert.equal(activityForAva?.href,`/talk/${roomA}#m-${message.id}`);
  assert.ok(!JSON.stringify(await activity(P.ava)).includes(body));
  assert.ok(!(await activity(P.gina)).some(item=>item.spaceId===roomA));
  await command(P.ava,{op:'space.level',spaceId:roomA,level:'muted'});
  assert.ok(!(await activity(P.ava)).some(item=>item.spaceId===roomA),'muting hides Activity for that member');
  assert.equal((await settings(P.hugo)).find(s=>s.spaceId===roomA)?.level,'muted');
  await command(P.ava,{op:'space.level',spaceId:roomA,level:'for_me'});
  assert.ok((await activity(P.ava)).some(item=>item.messageId===message.id),'unmuting restores unread Activity');
  const addressHugo=await post(P.ava,roomA,'Fictional mention',{mentions:[memberId(P.hugo)]});
  assert.ok(!(await activity(P.hugo)).some(item=>item.spaceId===roomA));
  await command(P.hugo,{op:'space.level',spaceId:roomA,level:'for_me'});
  assert.ok((await activity(P.hugo)).some(item=>item.messageId===addressHugo.id));
  assert.ok(await signals(P.ava)>0);
  assert.equal(await signals(P.gina),0);
  const seen=(actor:number)=>rpc<{of:number}>(actor,'select public.talk_seen($1::uuid) result',[message.id]);
  assert.equal((await seen(P.hugo)).of,3);
  await assert.rejects(seen(P.isla),denied,'only the writer may read Seen by');
  assert.equal((await file(P.ava,uploaded.id)).name,'Fictional.txt');
  await assert.rejects(file(P.gina,uploaded.id),denied);
  await assert.rejects(command(P.gina,upload),denied);
  await assert.rejects(command(P.hugo,{op:'message.pin',messageId:message.id,pinned:true}),denied);
  await command(P.isla,{op:'message.pin',messageId:message.id,pinned:true});
  const group=await rpc<{posts:{id:string}[]}>(P.isla,'select public.group_goals_workspace(null::uuid) result');
  assert.ok(!group.posts.some(p=>p.id===message.id),'leader pins stay out of Our Group Overview');
  await assert.rejects(command(P.isla,{op:'message.forward',messageId:message.id,spaceId:boardA}),denied);
  const boardPost=await post(P.isla,boardA,'Fictional group board content');
  await assert.rejects(command(P.isla,{op:'message.forward',messageId:boardPost.id,spaceId:roomA}),denied);
  const little=await rpc<unknown>(P.isla,'select public.talk_little(null) result');
  assert.ok(!JSON.stringify(little).includes(body));
  assert.ok(!JSON.stringify(little).includes('group_leaders'));
  await db.query('update public.member_placements set group_id=$1,unit_id=null where member_id=$2 and ended_at is null',
   [groupB,memberId(P.isla)]);
  assert.equal((await inbox(P.isla)).some(x=>x.id===roomA),true,'a personal move leaves the current appointment effective');

  const draft=await command(P.hugo,{op:'schedule.create',spaceId:roomA,body:'Fictional scheduled text',
   sendAt:new Date(Date.now()+3600000).toISOString()});
  const scheduled=(actor:number)=>rpc<{items:{id:string}[]}>(actor,'select public.talk_scheduled_list() result');
  assert.equal((await scheduled(P.hugo)).items[0]?.id,draft.id);
  await db.query("update app_private.role_assignments set ended_at=clock_timestamp() where member_id=$1 and role_key='unit_leader' and unit_id=$2",
   [memberId(P.hugo),unitA1]);
  assert.equal((await inbox(P.hugo)).some(x=>x.id===roomA),false);
  assert.equal((await settings(P.hugo)).some(x=>x.spaceId===roomA),false);
  assert.ok(!(await activity(P.hugo)).some(item=>item.spaceId===roomA),'revocation removes old Activity links');
  assert.equal(await listen(P.hugo,roomA),false);
  assert.equal(await signals(P.hugo),0);
  assert.equal((await scheduled(P.hugo)).items.length,0);
  await db.query("update app_private.talk_scheduled set send_at=clock_timestamp()-interval '1 minute' where id=$1",[draft.id]);
  assert.equal((await db.query<{n:number}>('select app_private.talk_send_scheduled() n')).rows[0].n,0);
  assert.equal((await db.query<{reason:string}>('select not_sent reason from app_private.talk_scheduled where id=$1',[draft.id])).rows[0].reason,'access');
  await assert.rejects(seen(P.hugo),denied);
  assert.equal((await detail(P.ava,roomA)).people.some(x=>x.id===memberId(P.hugo)),false);
  await assert.rejects(detail(P.hugo,roomA),denied);
  await assert.rejects(file(P.hugo,uploaded.id),denied);
  await assert.rejects(command(P.hugo,upload),denied,'an upload receipt cannot give someone a fresh signed link after revocation');
  await assert.rejects(command(P.hugo,preference),denied,'a room-setting receipt checks current access');
  await assert.rejects(post(P.hugo,roomA,'Lost appointment'),denied);
  await assert.rejects(command(P.hugo,{op:'message.remove',messageId:message.id}),denied);
  await assert.rejects(rpc(P.hugo,'select public.talk_thread($1::uuid) result',[message.id]),denied);

  await db.query('update app_private.account_links set enabled=false where member_id=$1',[memberId(P.cara)]);
  assert.equal(await listen(P.cara,roomA),false);
  await assert.rejects(detail(P.cara,roomA),denied);
  await db.query('update public.church_units set is_active=false where id=$1',[unitA1]);
  assert.equal(await listen(P.ava,roomA),false);
  assert.equal(await listen(P.isla,roomA),true);

  await db.exec('update app_private.talk_group_leaders_settings set enabled=false');
  await assert.rejects(detail(P.isla,roomA),denied);
  assert.equal((await detail(P.isla,boardA)).messages[0]?.id,boardPost.id);
 }finally{
  await db.close();
 }
});
