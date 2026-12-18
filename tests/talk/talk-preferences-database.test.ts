import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import type {TalkPreferences} from '../../lib/talk/contract.ts';
import type {TalkQuietHours} from '../../lib/talk/settings.ts';

const groupA='22222222-2222-4222-8222-000000000001';
const unitA1='33333333-3333-4333-8333-000000000001';
const memberId=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');

test('Talk levels default to For me and are private to members with current space access',async()=>{
 const db=new PGlite();
 const call=async<T>(actor:number,sql:string,params:unknown[]=[])=>db.transaction(async tx=>{
  const suffix=String(actor).padStart(12,'0');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[
   '99999999-9999-4999-8999-'+suffix,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+suffix}),
  ]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{result:T}>(sql,params)).rows[0].result;
 });
 const list=async(actor:number)=>(await call<TalkPreferences>(actor,'select public.talk_preferences() result')).spaces;
 const level=async(actor:number,spaceId:string)=>(await list(actor)).find(space=>space.spaceId===spaceId)?.level;
 const command=(actor:number,input:Record<string,unknown>)=>call<{ok:boolean;id:string}>(
  actor,'select public.talk_command($1::jsonb) result',[JSON.stringify({requestId:randomUUID(),...input})],
 );
 const denied={code:'42501'};
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(file=>file.endsWith('.sql')&&!skip.test(file)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(file=>'supabase/migrations/'+file),'supabase/seed/fictional_members.sql']){
   await db.exec(await readFile(path,'utf8'));
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at)
   select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour'
   from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'talk_'||n
   from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at)
   values('${memberId(109)}','group_leader','${groupA}',now()-interval '1 day');
  `);
  const board=(await db.query<{id:string}>("select id from app_private.talk_spaces where group_id=$1 and kind='group'",[groupA])).rows[0].id;
  const unit=(await db.query<{id:string}>('select id from app_private.talk_spaces where unit_id=$1',[unitA1])).rows[0].id;
  const change={op:'space.level',spaceId:unit,level:'muted',requestId:randomUUID()};

  assert.equal(await level(107,unit),'for_me');
  assert.deepEqual(await command(107,change),{ok:true,id:unit});
  assert.equal(await level(107,unit),'muted');
  assert.equal(await level(107,board),'for_me');
  assert.equal(await level(109,unit),'for_me','a leader reads only their own preference');
  assert.equal(await level(103,unit),undefined,'a member in another group cannot list it');
  await assert.rejects(command(102,change),denied,'a sibling unit member cannot change it');
  await assert.rejects(command(103,change),denied);
  await assert.rejects(command(107,{...change,requestId:randomUUID(),spaceId:randomUUID()}),denied);
  await assert.rejects(command(107,{...change,requestId:randomUUID(),memberId:memberId(105)}),{code:'22023'});
  await assert.rejects(command(107,{...change,requestId:randomUUID(),level:null}),{code:'22023'});
  await assert.rejects(command(107,{...change,requestId:randomUUID(),level:'all'}),{code:'22023'});

  await command(107,{...change,requestId:randomUUID(),level:'everything'});
  assert.deepEqual(await command(107,change),{ok:true,id:unit},'a retried request returns its receipt');
  assert.equal(await level(107,unit),'everything','a delayed retry does not undo a newer change');
  await command(107,{...change,requestId:randomUUID(),level:'for_me'});
  assert.equal(await level(107,unit),'for_me');

  await command(107,{...change,requestId:randomUUID()});
  await db.query('update public.member_placements set unit_id=null where member_id=$1 and ended_at is null',[memberId(107)]);
  assert.equal(await level(107,unit),undefined);
  assert.equal(await level(107,board),'for_me');
  await assert.rejects(command(107,{...change,requestId:randomUUID()}),denied);

  await assert.rejects(call(105,'select * from app_private.talk_space_preferences'),denied);
  await assert.rejects(call(105,"select app_private.talk_cmd_space_level(null,'{}') result"),denied);
  await assert.rejects(db.transaction(async tx=>{
   await tx.exec('set local role anon');
   await tx.query('select public.talk_preferences()');
  }),denied);
  const alerts=(actor:number)=>call<{ordinaryText:boolean;quietHours:TalkQuietHours;showDetails:boolean}>(actor,'select public.talk_alert_preferences() result');
  const setQuiet=(actor:number,enabled:boolean,start:string|null,end:string|null)=>call<TalkQuietHours>(actor,
   'select public.talk_set_quiet_hours($1,$2,$3) result',[enabled,start,end]);
  const optIn=(actor:number,enabled:boolean|null)=>call(actor,'select public.talk_set_ordinary_text($1) result',[enabled]);
  const enableDetails=(actor:number)=>call(actor,'select public.talk_enable_shared_details() result');
  const shared=(actor:number)=>call<{settings:{showDetails:boolean;version:number;[key:string]:number|boolean}}>(
   actor,'select public.notification_settings() result');
  const defaults={ordinaryText:false,showDetails:false,quietHours:{enabled:false,start:null,end:null}};
  assert.deepEqual(await alerts(107),defaults);
  await assert.rejects(optIn(107,true),{code:'23514',message:'TALK_SHOW_DETAILS_REQUIRED'});
  const sharedBefore=await shared(107);
  assert.deepEqual(await enableDetails(107),{showDetails:true});
  assert.equal((await alerts(107)).ordinaryText,false,'shared details are separate from the Talk opt-in');
  assert.deepEqual((await shared(107)).settings,{...sharedBefore.settings,showDetails:true,version:sharedBefore.settings.version+1});
  await enableDetails(107);
  assert.equal((await shared(107)).settings.version,sharedBefore.settings.version+1,'repeating enable does not save again');
  assert.deepEqual(await optIn(107,true),{ordinaryText:true});
  assert.deepEqual(await setQuiet(107,true,'21:00','07:00'),{enabled:true,start:'21:00',end:'07:00'});
  assert.deepEqual(await alerts(107),{ordinaryText:true,showDetails:true,quietHours:{enabled:true,start:'21:00',end:'07:00'}});
  assert.deepEqual(await alerts(109),defaults,'a group leader has no view of another member’s alert settings');
  assert.deepEqual(await optIn(107,false),{ordinaryText:false});
  for(const [start,end] of [[null,'07:00'],['24:00','07:00'],['21:00','21:00']]){
   await assert.rejects(setQuiet(107,true,start,end),{code:'22023'});
  }
  await assert.rejects(optIn(107,null),{code:'22023'});
  assert.deepEqual(await alerts(107),{ordinaryText:false,showDetails:true,quietHours:{enabled:true,start:'21:00',end:'07:00'}});
  await setQuiet(107,false,'21:00','07:00');
  assert.deepEqual(await alerts(107),{ordinaryText:false,showDetails:true,quietHours:{enabled:false,start:'21:00',end:'07:00'}});
  await db.query('update app_private.member_notification_settings set show_details=false,reminders=false where member_id=$1',[memberId(107)]);
  assert.equal((await alerts(107)).showDetails,false);
  await assert.rejects(optIn(107,true),{code:'23514',message:'TALK_SHOW_DETAILS_REQUIRED'});
  assert.deepEqual(await optIn(107,false),{ordinaryText:false},'members can opt out with Show details off');
  const choices=(await shared(107)).settings;
  await enableDetails(107);
  assert.deepEqual((await shared(107)).settings,{...choices,showDetails:true,version:choices.version+1});
  assert.equal((await alerts(107)).ordinaryText,false);
  assert.equal(Number((await db.query<{count:number}>('select count(*)::int count from app_private.push_outbox where member_id=$1',[memberId(107)])).rows[0].count),0);
  assert.equal(await level(109,board),'for_me','alert choices do not change space levels');
  await assert.rejects(call(109,'select * from app_private.talk_alert_preferences'),denied);
  await assert.rejects(db.transaction(async tx=>{
   await tx.exec('set local role anon');
   await tx.query('select public.talk_set_ordinary_text(true)');
  }),denied);
  await db.query('delete from app_private.account_links where member_id=$1',[memberId(107)]);
  await assert.rejects(list(107),denied);
  await assert.rejects(alerts(107),denied);
  await assert.rejects(optIn(107,true),denied);
  await assert.rejects(enableDetails(107),denied);
 }finally{
  await db.close();
 }
});
