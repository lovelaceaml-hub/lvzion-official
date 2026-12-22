import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const group='22222222-2222-4222-8222-000000000001';
const unit='33333333-3333-4333-8333-000000000001';
const memberId=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const [author,reader,moderator,owner,unitLeader]=[101,102,103,105,108];
const denied={code:'42501'};
type Detail={id:string;reporter:{id:string;name:string};text?:string;reason?:string;canRemove?:boolean;outcome:string|null};

test('Talk reports follow live permissions and retain only closed review metadata',async()=>{
 const db=new PGlite();
 const rpc=async<T>(actor:number,sql:string,args:unknown[]=[])=>db.transaction(async tx=>{
  const suffix=String(actor).padStart(12,'0');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",
   ['99999999-9999-4999-8999-'+suffix,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{result:T}>(sql,args)).rows[0].result;
 });
 const submit=(a:number,message:string,reason='Fictional reason')=>
  rpc<{id:string}>(a,'select public.talk_report_submit($1,$2) result',[message,reason]);
 const queue=(a:number)=>rpc<{openCount:number;cases:Record<string,unknown>[]}>(a,'select public.talk_report_queue() result');
 const get=(a:number,id:string)=>rpc<Detail>(a,'select public.talk_report_get($1) result',[id]);
 const resolve=(a:number,id:string,outcome:string,confirm=false)=>
  rpc<{id:string;outcome:string}>(a,'select public.talk_report_resolve($1,$2,$3) result',[id,outcome,confirm]);
 const command=(a:number,input:Record<string,unknown>)=>rpc<{id:string}>(a,'select public.talk_command($1::jsonb) result',
  [JSON.stringify({requestId:randomUUID(),...input})]);
 const post=async(a:number,spaceId:string,body:string,extra={})=>
  (await command(a,{op:'message.post',spaceId,body,pinned:false,fileIds:[],...extra})).id;
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(file=>'supabase/migrations/'+file),'supabase/seed/fictional_members.sql']){
   await db.exec(await readFile(path,'utf8'));
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'report-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at)
   select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour'
   from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'tr_'||n
   from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values
    ('${memberId(moderator)}','group_leader','${group}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at) values
    ('${memberId(unitLeader)}','unit_leader','${unit}',now()-interval '1 day');
   insert into app_private.role_assignments(member_id,role_key,appointed_at) values
    ('${memberId(owner)}','member_administrator',now()-interval '1 day');
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000105')
    on conflict(singleton) do update set auth_user_id=excluded.auth_user_id;
   update app_private.talk_group_leaders_settings set enabled=true;
  `);
  const rooms=(await db.query<{id:string;kind:string}>('select id,kind from app_private.talk_spaces where group_id=$1',[group])).rows;
  const board=rooms.find(x=>x.kind==='group')!.id;
  const privateRoom=rooms.find(x=>x.kind==='group_leaders')!.id;
  const privatePost=await post(moderator,privateRoom,'Reported fictional text');
  const unrelated=await post(moderator,privateRoom,'Unrelated fictional text');
  const attachment=randomUUID();
  await db.query(`insert into app_private.talk_files(id,space_id,message_id,uploader_id,object_name,file_name,mime,size_bytes,kind)
   values($1,$2,$3,$4,$5,'fictional.txt','text/plain',5,'file')`,
   [attachment,privateRoom,privatePost,memberId(moderator),privateRoom+'/'+attachment]);
  await post(unitLeader,privateRoom,'Private reply text',{parentId:privatePost});
  await command(unitLeader,{op:'space.level',spaceId:privateRoom,level:'muted'});
  await assert.rejects(submit(reader,privatePost),denied);
  await assert.rejects(submit(owner,privatePost),denied);

  const [first,retry]=await Promise.all([submit(unitLeader,privatePost),submit(unitLeader,privatePost,'Changed retry')]);
  assert.deepEqual(first,retry,'duplicates return the first case');
  const caseId=first.id;
  assert.equal((await queue(moderator)).openCount,0,'the reported moderator cannot review');
  await assert.rejects(get(moderator,caseId),denied);
  await assert.rejects(resolve(moderator,caseId,'removed',true),denied);
  await assert.rejects(get(unitLeader,caseId),denied);
  await assert.rejects(rpc(reader,'select id result from app_private.talk_reports'),denied);
  await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role anon');await tx.exec('select public.talk_report_queue()');}),denied);
  const ownerQueue=await queue(owner);
  assert.equal(ownerQueue.openCount,1);
  assert.deepEqual(Object.keys(ownerQueue.cases[0]).sort(),['closedAt','createdAt','id','outcome']);
  const detail=await get(owner,caseId);
  assert.equal(detail.reporter.id,memberId(unitLeader));
  assert.equal(detail.text,'Reported fictional text');
  assert.equal(detail.reason,'Fictional reason');
  assert.equal(detail.canRemove,true);
  assert.deepEqual(Object.keys(detail).sort(),['canRemove','closedAt','createdAt','id','outcome','reason','reporter','text']);
  await assert.rejects(rpc(owner,'select public.talk_space($1,null::timestamptz) result',[privateRoom]),denied);
  await assert.rejects(rpc(owner,'select public.talk_thread($1) result',[privatePost]),denied);
  await assert.rejects(rpc(owner,'select public.talk_file_open($1) result',[attachment]),denied);
  await assert.rejects(command(owner,{op:'message.remove',messageId:unrelated}),denied);
  await assert.rejects(resolve(owner,caseId,'removed'),{code:'22023'});
  assert.match(JSON.stringify(await rpc(unitLeader,'select public.talk_space($1,null::timestamptz) result',[privateRoom])),/Reported fictional text/);

  const removal=await resolve(owner,caseId,'removed',true);
  assert.deepEqual(await resolve(owner,caseId,'removed',true),removal);
  await assert.rejects(resolve(owner,caseId,'dismissed'),{code:'40001'});
  assert.equal((await queue(owner)).openCount,0);
  const closed=await get(owner,caseId);
  assert.equal(closed.outcome,'removed');
  assert.equal(closed.reporter.id,memberId(unitLeader));
  assert.deepEqual(Object.keys(closed).sort(),['closedAt','createdAt','id','outcome','reporter']);
  const content=JSON.stringify(await rpc(unitLeader,'select public.talk_space($1,null::timestamptz) result',[privateRoom]));
  assert.doesNotMatch(content,/Reported fictional text/);
  assert.match(content,/Unrelated fictional text/);
  assert.equal((await db.query('select 1 from app_private.talk_file_trash where object_name=$1',[privateRoom+'/'+attachment])).rows.length,1);
  await assert.rejects(rpc(unitLeader,'select public.talk_file_open($1) result',[attachment]),denied);
  await assert.rejects(get(moderator,caseId),denied);

  const moderatorCase=(await submit(reader,await post(author,board,'A visible board post'))).id;
  assert.equal((await get(moderator,moderatorCase)).canRemove,true);
  assert.equal((await resolve(moderator,moderatorCase,'dismissed')).outcome,'dismissed');
  const removable=(await submit(reader,await post(author,board,'Board moderation test'))).id;
  assert.equal((await resolve(moderator,removable,'removed',true)).outcome,'removed');
  const revokedCase=(await submit(reader,await post(author,board,'Another board post'))).id;
  await db.query("update app_private.role_assignments set ended_at=now() where member_id=$1 and role_key='group_leader'",[memberId(moderator)]);
  assert.equal((await queue(moderator)).openCount,0);
  await assert.rejects(get(moderator,revokedCase),denied);
  await assert.rejects(resolve(moderator,revokedCase,'removed',true),denied);

  // The owner can report and moderate elsewhere but is excluded from their own reported post.
  await db.query("insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values($1,'group_leader',$2,now()-interval '1 day')",
   [memberId(owner),group]);
  const ownerPost=await post(owner,board,'Owner fictional post');
  const ownerCase=(await submit(reader,ownerPost)).id;
  await assert.rejects(get(owner,ownerCase),denied);
  await assert.rejects(resolve(owner,ownerCase,'removed',true),denied);

  const expiring=await post(author,board,'Old fictional post');
  const expiryCase=(await submit(reader,expiring)).id;
  await db.query("update app_private.talk_messages set created_at=now()-interval '91 days' where id=$1",[expiring]);
  await db.query("update app_private.talk_reports set closed_at=now()-interval '91 days' where id=$1",[caseId]);
  await assert.rejects(get(owner,caseId),denied);
  await db.exec('set role service_role; select public.talk_maintenance(); reset role;');
  assert.equal((await get(owner,expiryCase)).outcome,'expired');
  assert.equal((await get(owner,expiryCase)).reason,undefined);
  assert.equal((await db.query('select 1 from app_private.talk_reports where id=$1',[caseId])).rows.length,0);
  assert.equal((await db.query('select 1 from app_private.talk_reports where id=$1',[ownerCase])).rows.length,1);
  await db.query('update app_private.account_links set technical_enabled=false where member_id=$1',[memberId(owner)]);
  await assert.rejects(queue(owner),denied);
  await assert.rejects(get(owner,expiryCase),denied);
 }finally{await db.close();}
});
