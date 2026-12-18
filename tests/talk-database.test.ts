import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Talk (migration 20261218150000_talk_engine) on the real migrations with the fictional seed only.
// Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava, Eira, Gina) and A2 (Ben, Isla); Demo Group B has unit B1 (Cara, Devin, Hugo).
// The seed has Ava leading unit A1; here Isla also leads group A.
const target='20261218150000_talk_engine.sql';
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const unitA1='33333333-3333-4333-8333-000000000001',unitA2='33333333-3333-4333-8333-000000000002';
const P={ava:101,ben:102,cara:103,eira:105,gina:107,hugo:108,isla:109};

type Message={id:string;kind:string;body:string|null;pinned:boolean;mine:boolean;canEdit:boolean;canRemove:boolean;canPin:boolean;
 files:{id:string;name:string;kind:string}[];reactions:{emoji:string;count:number;mine:boolean}[]};
type Space={space:{id:string;kind:string;name:string;leader:boolean;who:string};readAt:string|null;messages:Message[];pinned:Message[];more:boolean};
type Inbox={spaces:{id:string;kind:string;name:string;groupId:string;unitId:string|null;unread:number;leader:boolean}[]};

test('Talk database: spaces, privacy, messages, emoji, unread, files, live signal, retention and the board carry over',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],topic?:string):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('realtime.topic',$3,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')}),topic??'']);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const inbox=(as:number,group:string|null=null)=>{actor=as;return call<Inbox>('select public.talk_inbox($1::uuid) v',[group]);};
 const space=(as:number,id:string,before:string|null=null)=>{actor=as;return call<Space>('select public.talk_space($1::uuid,$2::timestamptz) v',[id,before]);};
 const unread=(as:number)=>{actor=as;return call<{spaces:number}>('select public.talk_unread() v');};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string;object?:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const post=(as:number,spaceId:string,body:string|null,extra:Record<string,unknown>={})=>cmd(as,{op:'message.post',spaceId,body,fileIds:[],pinned:false,...extra});
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code);checks++;};
 const sid=async(kind:'group'|'unit',id:string)=>(await db.query<{id:string}>(`select id from app_private.talk_spaces where kind=$1 and ${kind}_id=$2`,[kind,id])).rows[0].id;
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes(target),'migration present');
  const before=all.filter(p=>p<target),after=all.filter(p=>p>=target);
  // The seed and accounts go in first so the old board can hold posts to carry across.
  for(const path of ['supabase/tests/bootstrap.sql',...before.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  // The old board: a pinned announcement with Heart and Amen, a unit A2 message, and a removed post.
  actor=P.isla;
  const legacy=(input:Record<string,unknown>)=>call<{id:string}>('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);
  const oldNote=await legacy({op:'post.create',groupId:groupA,unitId:null,body:'Fictional old announcement',pinned:true});
  actor=P.ben;const oldChat=await legacy({op:'post.create',groupId:groupA,unitId:unitA2,body:'Fictional old A2 note',pinned:false});
  actor=P.gina;const oldGone=await legacy({op:'post.create',groupId:groupA,unitId:null,body:'Fictional removed text',pinned:false});
  await legacy({op:'post.delete',postId:oldGone.id});
  await legacy({op:'react',targetType:'post',targetId:oldNote.id,kind:'heart',on:true});
  actor=P.eira;await legacy({op:'react',targetType:'post',targetId:oldNote.id,kind:'amen',on:true});

  for(const p of after)try{await db.exec(await readFile('supabase/migrations/'+p,'utf8'));}catch(e){throw Error(p+': '+(e as Error).message);}

  // Spaces follow the organization: one per group and one per unit, and new ones appear by themselves.
  const counts=await db.query<{kind:string;n:number}>(`select kind,count(*)::int n from app_private.talk_spaces where kind in ('group','unit') group by kind order by kind`);
  eq(counts.rows.map(r=>[r.kind,r.n]),[['group',2],['unit',3]]);
  await db.exec(`insert into public.church_units(id,group_id,name) values('33333333-3333-4333-8333-000000000099','${groupB}','Demo Unit B2')`);
  ok(await sid('unit','33333333-3333-4333-8333-000000000099'),'a new unit gets its space');
  const boardA=await sid('group',groupA),chatA1=await sid('unit',unitA1),chatA2=await sid('unit',unitA2);

  // The old board is carried across with the same ids, then gone from the old tables.
  const moved=await space(P.gina,boardA);
  const carried=moved.messages.find(m=>m.id===oldNote.id);
  eq(carried?.body,'Fictional old announcement');eq(carried?.pinned,true);
  eq(carried?.reactions.map(r=>[r.emoji,r.count]),[['❤️',1],['🙏',1]]);
  ok(!moved.messages.some(m=>m.id===oldGone.id),'a removed post stays removed');
  const leftovers=await db.query<{n:number}>("select (select count(*) from app_private.gg_posts)+(select count(*) from app_private.gg_reactions where target_type='post') n");
  eq(Number(leftovers.rows[0].n),0,'no second copy of the board text');
  const removedText=await db.query<{n:number}>("select count(*)::int n from app_private.talk_messages where body like '%removed text%'");
  eq(removedText.rows[0].n,0,'removed text is not carried');
  eq((await space(P.ben,chatA2)).messages.map(m=>m.id),[oldChat.id]);
  // Our Group's Overview still lists the pinned announcement, now read from Talk.
  actor=P.gina;
  const ws=await call<{posts:{id:string;pinned:boolean;unitId:string|null}[]}>('select public.group_goals_workspace(null) v');
  eq(ws.posts.map(p=>[p.id,p.pinned,p.unitId]),[[oldNote.id,true,null]]);

  // Who sees which space.
  eq((await inbox(P.gina)).spaces.map(s=>s.name),['Demo Group A','Demo Unit A1']);
  eq((await inbox(P.isla)).spaces.map(s=>[s.name,s.leader]),[['Demo Group A',true],['Demo Unit A1',true],['Demo Unit A2',true]],'the group leader reads every unit chat');
  eq((await inbox(P.cara)).spaces.map(s=>s.name),['Demo Group B','Demo Unit B1','Demo Unit B2'],'Cara leads group B, so the new unit chat too');
  eq((await inbox(P.isla,groupB)).spaces,[],'filtering to a group you are not in shows nothing');
  await denied(()=>space(P.gina,chatA2));
  await denied(()=>space(P.cara,boardA));
  await denied(()=>post(P.cara,boardA,'Fictional outsider'));
  await denied(()=>post(P.gina,chatA2,'Fictional wrong unit'));
  ok((await space(P.isla,chatA2)).space.who.includes('group leader'),'each space says who can read it');

  // Posting, pinning, editing and removing.
  await denied(()=>post(P.gina,boardA,'   '),'23514');
  await denied(()=>post(P.gina,boardA,'Fictional pin?',{pinned:true}));
  const hello=await post(P.gina,boardA,'Fictional hello\nSecond line');ok(hello.ok);
  const note=await post(P.isla,boardA,'Fictional announcement',{pinned:true});
  const unitNote=await post(P.ava,chatA1,'Fictional unit note',{pinned:true});ok(unitNote.ok,'a unit leader pins in their unit chat');
  let view=await space(P.gina,boardA);
  const mine=view.messages.find(m=>m.id===hello.id)!;
  eq([mine.mine,mine.canEdit,mine.canRemove,mine.canPin],[true,true,true,false]);
  const theirs=view.messages.find(m=>m.id===note.id)!;
  eq([theirs.canEdit,theirs.canRemove],[false,false]);
  eq(view.pinned.map(m=>m.id),[note.id,oldNote.id],'newest pin first');
  eq(view.messages.at(-1)?.id,note.id,'oldest first, newest at the bottom');
  await denied(()=>cmd(P.ben,{op:'message.edit',messageId:hello.id,body:'Not mine'}));
  ok((await cmd(P.gina,{op:'message.edit',messageId:hello.id,body:'Fictional hello, edited'})).ok);
  await denied(()=>cmd(P.ava,{op:'message.pin',messageId:hello.id,pinned:true}),'42501');
  ok((await cmd(P.isla,{op:'message.pin',messageId:hello.id,pinned:true})).ok);
  await denied(()=>cmd(P.ben,{op:'message.remove',messageId:hello.id}));
  ok((await cmd(P.isla,{op:'message.remove',messageId:hello.id})).ok,'a group leader removes a message');
  const cleared=await db.query<{body:string|null;pinned:boolean}>('select body,pinned from app_private.talk_messages where id=$1',[hello.id]);
  eq(cleared.rows[0],{body:null,pinned:false},'a removed message keeps no text');
  await denied(()=>cmd(P.gina,{op:'message.edit',messageId:hello.id,body:'Back?'}));

  // Any emoji, never letters; your own reactions are marked.
  ok((await cmd(P.ben,{op:'react',messageId:note.id,emoji:'🎉',on:true})).ok);
  ok((await cmd(P.eira,{op:'react',messageId:note.id,emoji:'🎉',on:true})).ok);
  ok((await cmd(P.eira,{op:'react',messageId:note.id,emoji:'👍🏽',on:true})).ok,'skin tones are fine');
  ok((await cmd(P.eira,{op:'react',messageId:note.id,emoji:'👨‍👩‍👧',on:true})).ok,'joined emoji are fine');
  await denied(()=>cmd(P.eira,{op:'react',messageId:note.id,emoji:'lol',on:true}),'22023');
  await denied(()=>cmd(P.eira,{op:'react',messageId:note.id,emoji:'🎉'.repeat(17),on:true}),'22023');
  await denied(()=>cmd(P.cara,{op:'react',messageId:note.id,emoji:'🎉',on:true}));
  view=await space(P.eira,boardA);
  eq(view.messages.find(m=>m.id===note.id)?.reactions,[{emoji:'🎉',count:2,mine:true},{emoji:'👍🏽',count:1,mine:true},{emoji:'👨‍👩‍👧',count:1,mine:true}]);
  await cmd(P.eira,{op:'react',messageId:note.id,emoji:'👨‍👩‍👧',on:false});
  eq((await space(P.ben,boardA)).messages.find(m=>m.id===note.id)?.reactions.map(r=>[r.emoji,r.count,r.mine]),[['🎉',2,true],['👍🏽',1,false]]);

  // Unread: counts messages from others since your read position; posting or reading clears it.
  await post(P.isla,chatA2,'Fictional A2 question');
  eq((await inbox(P.ben)).spaces.map(s=>[s.name,s.unread]),[['Demo Group A',2],['Demo Unit A2',1]],'your own messages never count');
  eq((await unread(P.ben)).spaces,2);
  const firstRead=await space(P.ben,boardA);eq(firstRead.readAt,null,'opening alone does not mark it read');
  ok((await cmd(P.ben,{op:'read',spaceId:boardA,at:new Date().toISOString()})).ok);
  eq((await unread(P.ben)).spaces,1);
  await post(P.ben,chatA2,'Fictional reply');
  eq((await unread(P.ben)).spaces,0,'writing in a space means you have read it');
  await denied(()=>cmd(P.ben,{op:'read',spaceId:chatA1,at:new Date().toISOString()}));
  await denied(()=>cmd(P.ben,{op:'read',spaceId:boardA,at:'yesterday'}),'22023');
  const future=new Date(Date.now()+864e5).toISOString();
  await cmd(P.gina,{op:'read',spaceId:boardA,at:future});
  const capped=await db.query<{ok:boolean}>('select read_at<=clock_timestamp() ok from app_private.talk_reads where member_id=$1 and space_id=$2',[mid(P.gina),boardA]);
  ok(capped.rows[0].ok,'a read position never runs ahead of now');

  // Pictures and files: start an upload, send it, open it; nobody else can see an unsent one.
  const upload=await cmd(P.gina,{op:'file.start',spaceId:boardA,name:'Fictional photo.jpg',mime:'image/jpeg',size:120000});
  eq(upload.object,boardA+'/'+upload.id);
  await denied(()=>cmd(P.gina,{op:'file.start',spaceId:boardA,name:'run.exe',mime:'application/x-msdownload',size:10}),'23514');
  await denied(()=>cmd(P.gina,{op:'file.start',spaceId:boardA,name:'big.pdf',mime:'application/pdf',size:15728641}),'22023');
  await denied(()=>cmd(P.gina,{op:'file.start',spaceId:boardA,name:'../x.pdf',mime:'application/pdf',size:10}),'22023');
  await denied(()=>cmd(P.gina,{op:'file.start',spaceId:chatA2,name:'a.pdf',mime:'application/pdf',size:10}));
  actor=P.ben;await denied(()=>call('select public.talk_file_open($1::uuid) v',[upload.id]));
  actor=P.gina;eq((await call<{object:string}>('select public.talk_file_open($1::uuid) v',[upload.id])).object,upload.object);
  await denied(()=>post(P.ben,boardA,null,{fileIds:[upload.id]}),'23514');
  await denied(()=>post(P.gina,chatA1,null,{fileIds:[upload.id]}),'23514');
  const photo=await post(P.gina,boardA,null,{fileIds:[upload.id]});ok(photo.ok,'a picture alone is a message');
  view=await space(P.ben,boardA);
  eq(view.messages.find(m=>m.id===photo.id)?.files.map(f=>[f.name,f.kind]),[['Fictional photo.jpg','image']]);
  actor=P.ben;eq((await call<{name:string}>('select public.talk_file_open($1::uuid) v',[upload.id])).name,'Fictional photo.jpg');
  actor=P.cara;await denied(()=>call('select public.talk_file_open($1::uuid) v',[upload.id]));
  await denied(()=>post(P.gina,boardA,'Again',{fileIds:[upload.id]}),'23514');
  ok((await cmd(P.gina,{op:'message.remove',messageId:photo.id})).ok);
  actor=P.ben;await denied(()=>call('select public.talk_file_open($1::uuid) v',[upload.id]));
  const trash=await db.query<{object_name:string}>('select object_name from app_private.talk_file_trash');
  eq(trash.rows.map(r=>r.object_name),[upload.object],'the stored picture is queued for deletion');

  // Live updates: a text free signal on the space's private topic, readable only by its members.
  const signals=await db.query<{topic:string;payload:Record<string,unknown>;private:boolean;event:string}>('select topic,payload,private,event from realtime.messages order by inserted_at');
  ok(signals.rows.length>0,'saves send a signal');
  ok(signals.rows.every(r=>r.private&&/^talk:[0-9a-f-]{36}$/.test(r.topic)),'private topics only');
  // "changed" carries only the space; "seen" (Seen by, 20261219033000) adds only the time read up to.
  ok(signals.rows.every(r=>r.event==='changed'?JSON.stringify(r.payload)===JSON.stringify({space:r.topic.slice(5)})
   :r.event==='seen'&&r.payload.space===r.topic.slice(5)&&typeof r.payload.at==='string'&&Object.keys(r.payload).length===2),'the signal carries no text');
  const listen=(as:number,topic:string)=>{actor=as;return call<number>("select count(*)::int v from realtime.messages where extension='broadcast'",[],topic);};
  ok(await listen(P.gina,'talk:'+boardA)>0,'a member hears their space');
  eq(await listen(P.cara,'talk:'+boardA),0,'another group hears nothing');
  eq(await listen(P.gina,'talk:'+chatA2),0,'another unit hears nothing');
  eq(await listen(P.gina,'other-topic'),0,'other topics stay closed');
  actor=P.gina;await assert.rejects(call("select realtime.send('{}'::jsonb,'changed','talk:'||$1,true) v",[boardA]));checks++;

  // Retries replay; a reused id with different content is refused; the log keeps only a fingerprint.
  actor=P.gina;
  const requestId=randomUUID();
  const send=(body:string)=>call<{id:string}>('select public.talk_command($1::jsonb) v',[JSON.stringify({requestId,op:'message.post',spaceId:boardA,body,fileIds:[],pinned:false})]);
  const a1=await send('Fictional once');const a2=await send('Fictional once');eq(a1.id,a2.id);
  await denied(()=>send('Fictional changed'),'22023');
  const leak=await db.query<{n:number}>("select count(*)::int n from app_private.talk_receipts r where r::text like '%Fictional%'");
  eq(leak.rows[0].n,0,'the retry log keeps no typed text');
  const auditText=await db.query<{n:number}>("select count(*)::int n from app_private.talk_audit r where r::text like '%Fictional%'");
  eq(auditText.rows[0].n,0,'history keeps no typed text');

  // Moving out of a unit ends that unit chat at once.
  const old=await post(P.gina,chatA1,'Fictional A1 message');
  await db.exec(`update public.member_placements set unit_id=null where member_id='${mid(P.gina)}' and ended_at is null`);
  eq((await inbox(P.gina)).spaces.map(s=>s.name),['Demo Group A']);
  await denied(()=>cmd(P.gina,{op:'message.edit',messageId:old.id,body:'Still mine?'}));
  await denied(()=>cmd(P.gina,{op:'react',messageId:old.id,emoji:'🙏',on:true}));
  // Paging: older messages before a time.
  for(let i=0;i<62;i++)await post(P.ava,chatA1,'Fictional filler '+i);
  const page1=await space(P.ava,chatA1);eq(page1.messages.length,60);eq(page1.more,true);
  const page2=await space(P.ava,chatA1,(page1.messages[0] as unknown as {createdAt:string}).createdAt);
  ok(page2.messages.length>=3&&!page2.messages.some(m=>page1.messages.some(n=>n.id===m.id)),'older page has the rest');

  // Retention: ordinary messages older than 90 days are removed; pinned ones stay; old unsent uploads go too.
  await db.exec(`update app_private.talk_messages set created_at=now()-interval '91 days' where id in ('${note.id}','${old.id}','${unitNote.id}');
   update app_private.talk_messages set pinned=false where id='${unitNote.id}';`);
  const stale=await cmd(P.ben,{op:'file.start',spaceId:boardA,name:'never sent.pdf',mime:'application/pdf',size:10});
  await db.exec(`update app_private.talk_files set created_at=now()-interval '2 days' where id='${stale.id}'`);
  actor=P.gina;await denied(()=>call('select public.talk_maintenance() v'));
  const run=await db.transaction(async tx=>{await tx.exec('set local role service_role');return (await tx.query<{v:{removedMessages:number;abandonedUploads:number;trash:string[]}}>('select public.talk_maintenance() v')).rows[0].v;});
  eq([run.removedMessages,run.abandonedUploads],[2,1]);
  eq(run.trash.sort(),[upload.object,stale.object].sort());
  const kept=await db.query<{id:string}>("select id from app_private.talk_messages where deleted_at is null and created_at<now()-interval '90 days'");
  eq(kept.rows.map(r=>r.id),[note.id],'a pinned message stays while pinned');
  const cleared2=await db.transaction(async tx=>{await tx.exec('set local role service_role');return (await tx.query<{v:number}>('select public.talk_trash_cleared($1::text[]) v',[run.trash])).rows[0].v;});
  eq(cleared2,2);

  // Unassigned (intake) members open Talk and see no spaces; private tables stay closed.
  await db.exec(`insert into public.members(id,display_name,status) values('${mid(110)}','Jo Example','intake');
   insert into auth.users(id,email,email_confirmed_at) values('99999999-9999-4999-8999-000000000110','talk-110@example.invalid',now()-interval '1 day');
   insert into auth.sessions(id,user_id,created_at) values('aaaaaaaa-aaaa-4aaa-8aaa-000000000110','99999999-9999-4999-8999-000000000110',now()-interval '1 hour');
   insert into app_private.account_links(member_id,auth_user_id,username) values('${mid(110)}','99999999-9999-4999-8999-000000000110','talk_110');`);
  eq((await inbox(110)).spaces,[]);eq((await unread(110)).spaces,0);
  await denied(()=>post(110,boardA,'Hello'));
  actor=P.gina;await assert.rejects(call('select count(*) v from app_private.talk_messages'),(e:unknown)=>(e as {code?:string}).code==='42501');checks++;
  const rls=await db.query<{n:number}>("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relname like 'talk\\_%' and c.relkind='r' and c.relrowsecurity");
  ok(rls.rows[0].n>=9,'every Talk table has row security');
  const open=await db.query<{n:number}>("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relname like 'talk\\_%' and c.relkind='r' and not c.relrowsecurity");
  eq(open.rows[0].n,0,'no Talk table without row security');
  const anon=await db.query<{n:number}>("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app_private') and p.proname like 'talk\\_%' and has_function_privilege('anon',p.oid,'execute')");
  eq(anon.rows[0].n,0,'nothing for signed-out visitors');
  const bucket=await db.query<{public:boolean}>("select public from storage.buckets where id='talk-files'");
  eq(bucket.rows[0].public,false,'files live in a private bucket');
  void groupB;
  console.log(`Talk database assertions: ${checks}`);
 }finally{await db.close();}
});
