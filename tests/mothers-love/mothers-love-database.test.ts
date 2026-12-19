import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Focused Mother's Love checks on the real migrations with the fictional seed only.
// Never connects to Supabase, the old Mother's Love site or any hosted service.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const hex=(s:string)=>createHash('sha256').update(s).digest('hex');
type Item={id:string;recipient:string;message:string;expressionIds:number[];hearts:number;liked:boolean;featured:boolean;firstPublishedAt:string};
type Feed={items:Item[];settings:{version:number;mode:string;collectionOpen:boolean;live:boolean};me?:{name:string;canReview:boolean;canManage:boolean;canDelete:boolean}};
type Admin=Item&{status:string;version:number;submittedName:string;number:number;fromMember:boolean;reason:string|null};
type Agg={recognitions:number;expressionTotal:number;expressionCounts:number[]};

test('Mother\'s Love database: kit, sending, hold, hearts, counting rules, review and access',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],role='authenticated'):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const rejects=async(fn:()=>Promise<unknown>,match:string|RegExp,msg?:string)=>{
  await assert.rejects(fn(),(e:unknown)=>{const err=e as {message?:string;code?:string};return typeof match==='string'?(err.message===match||err.code===match):match.test(err.message??'');},msg);checks++;
 };
 const sendPublic=(input:Record<string,unknown>)=>call<{ok:boolean;id:string;status:string;repeat:boolean}>('select public.ml_send_public($1::jsonb) v',[JSON.stringify(input)],'service_role');
 const sendMember=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string;status:string}>('select public.ml_send_member($1::jsonb) v',[JSON.stringify(input)]);};
 const feedPublic=(visitor:string|null=null,beforeAt:string|null=null,beforeId:string|null=null)=>call<Feed>('select public.ml_feed_public($1,$2,$3) v',[beforeAt,beforeId,visitor],'service_role');
 const feedMember=(as:number)=>{actor=as;return call<Feed>('select public.ml_feed_member(null,null) v');};
 const manage=<T>(as:number,input:Record<string,unknown>)=>{actor=as;return call<T>('select public.ml_manage($1::jsonb) v',[JSON.stringify(input)]);};
 const command=(as:number,input:Record<string,unknown>,requestId=randomUUID())=>{actor=as;return call<{ok:boolean;recognition?:Admin;settings?:Feed['settings'];deleted?:boolean}>('select public.ml_command($1::jsonb) v',[JSON.stringify({requestId,...input})]);};
 const heartPublic=(id:string,visitor:string,liked:boolean)=>call<{hearts:number;liked:boolean}>('select public.ml_heart_public($1,$2,$3) v',[id,visitor,liked],'service_role');
 const heartMember=(as:number,id:string,liked:boolean)=>{actor=as;return call<{hearts:number;liked:boolean}>('select public.ml_heart_member($1,$2) v',[id,liked]);};
 const all=async()=>(await manage<{all:Agg}>(105,{view:'insights'})).all;
 const detail=async(id:string)=>(await manage<{recognition:Admin&{history:{action:string;by:string}[];heartsBySource:Record<string,number>}}>(105,{view:'detail',id})).recognition;
 let n=0;
 const rec=(extra:Record<string,unknown>={})=>{n++;const body={submittedName:'Fictional Sender',recipient:'Fictional Recipient '+n,message:'Thank you for the fictional kindness number '+n+'.',expressionIds:[1,2],...extra};
  return {...body,requestKey:'test-key-'+n+'-'+randomUUID().slice(0,8),payloadHash:hex(JSON.stringify(body))};};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  eq(Number((await db.query<{n:number}>('select count(*) n from app_private.ml_recognitions')).rows[0].n),0,'nothing seeded');
  eq((await db.query<{s:string}>("select status s from app_private.app_modules where module_key='mothers-love'")).rows[0].s,'draft','starts as a draft');
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ml-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,107)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,107)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'ml_'||n from generate_series(101,107)n where n<>106;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
   insert into app_private.module_access_grants(member_id,module_id,permission,reason)
    values('${mid(107)}',(select id from app_private.app_modules where module_key='mothers-love'),'manager','Fictional Mother''s Love manager');`);

  // Shared kit: the word list holds bad language only, and the limiter stops at the maximum.
  const hold=async(t:string)=>(await db.query<{h:boolean}>('select app_private.public_text_needs_hold($1) h',[t])).rows[0].h;
  eq(await hold('kept my secret, in the hospital, fighting the good fight'),false,'ordinary words are not held');
  eq(await hold('what the SHIT'),true,'bad language is held');
  const key=hex('limit-test');
  for(let i=0;i<3;i++)eq(await call<boolean>("select public.public_rate_take('ml.test',$1,3) v",[key],'service_role'),true);
  eq(await call<boolean>("select public.public_rate_take('ml.test',$1,3) v",[key],'service_role'),false,'fourth hit in a minute is refused');
  await rejects(()=>call("select public.public_rate_take('ml.test',$1,3) v",[key],'anon'),/permission denied/);

  // A draft module: nothing can be sent or read, by visitors, members or reviewers.
  await rejects(()=>sendPublic(rec()),'ML_CLOSED');
  await rejects(()=>feedMember(101),'ML_DENIED');
  await rejects(()=>manage(105,{view:'overview'}),'ML_DENIED');
  eq((await feedPublic()).items,[]);
  eq((await feedPublic()).settings.live,false);
  // Browser roles never call the visitor functions directly.
  await rejects(()=>call('select public.ml_send_public($1::jsonb) v',[JSON.stringify(rec())],'anon'),/permission denied/);
  await rejects(()=>call('select public.ml_feed_public(null,null,null) v',[],'anon'),/permission denied/);
  actor=101;await rejects(()=>call('select public.ml_send_public($1::jsonb) v',[JSON.stringify(rec())]),/permission denied/);

  // The coordinator's named request approves the module; collection is still closed.
  await db.exec("update app_private.app_modules set status='approved',approved_at=now() where module_key='mothers-love'");
  await rejects(()=>sendPublic(rec()),'ML_CLOSED');
  // Reviewers: group leader (103), pastoral staff (105), manager grant (107), owner (104). Others are not.
  for(const r of [103,104,105,107])ok((await feedMember(r)).me?.canReview,'reviewer '+r);
  for(const r of [101,102])eq((await feedMember(r)).me?.canReview,false,'not a reviewer '+r);
  await rejects(()=>manage(101,{view:'overview'}),'ML_DENIED');
  eq((await feedMember(103)).me?.canManage,false);
  ok((await feedMember(107)).me?.canManage);
  eq((await feedMember(105)).me?.canDelete,false);
  ok((await feedMember(104)).me?.canDelete,'owner can delete');
  // Only a manager or the owner opens collection; a reviewer may change Quiet or Neutral.
  let settings=(await feedMember(103)).settings;
  await rejects(()=>command(103,{op:'settings',expectedVersion:settings.version,collectionOpen:true}),'ML_DENIED');
  settings=(await command(107,{op:'settings',expectedVersion:settings.version,collectionOpen:true})).settings!;
  eq(settings.collectionOpen,true);
  await rejects(()=>command(103,{op:'settings',expectedVersion:1,mode:'quiet'}),'ML_STALE');

  // Sending: published at once, or held for bad language; safe retry; changed retry refused.
  const a=rec();const first=await sendPublic(a);eq([first.status,first.repeat],['published',false]);
  eq((await sendPublic(a)).id,first.id,'the same send key returns the first recognition');
  eq((await sendPublic({...a,payloadHash:hex('other')})).id,first.id,'a caller-supplied hash is ignored; the database fingerprints the content');
  await rejects(()=>sendPublic({...a,message:'Changed fictional words.'}),'ML_RETRY_CONFLICT');
  const held=await sendPublic(rec({message:'You are a shit hot cook, thank you.',expressionIds:[3]}));eq(held.status,'held');
  await rejects(()=>sendPublic(rec({expressionIds:[]})),'ML_INVALID');
  await rejects(()=>sendPublic(rec({expressionIds:[10]})),'ML_INVALID');
  await rejects(()=>sendPublic(rec({recipient:'  '})),/ML_INVALID|check/);
  // A member is named automatically, whatever the browser sent.
  const mine=await sendMember(101,rec({submittedName:'Someone Else',expressionIds:[9]}));
  const mineDetail=await detail(mine.id);eq([mineDetail.submittedName,mineDetail.fromMember],['Ava Example',true]);
  eq((await all()).recognitions,2,'held counts 0');
  eq((await all()).expressionCounts,[1,1,0,0,0,0,0,0,1]);

  // Feed: published only, newest first, with hearts.
  let f=await feedPublic();eq(f.items.map(i=>i.id),[mine.id,first.id]);
  ok(f.items.every(i=>!('submittedName' in i)),'no sender names on the public feed');
  const visitor=hex('fictional browser');
  eq((await heartPublic(first.id,visitor,true)).hearts,1);
  eq((await heartPublic(first.id,visitor,true)).hearts,1,'once per browser');
  eq((await heartMember(102,first.id,true)).hearts,2,'a member hearts once per account');
  f=await feedPublic(visitor);eq(f.items.find(i=>i.id===first.id)?.liked,true);
  eq((await feedMember(102)).items.find(i=>i.id===first.id)?.liked,true);
  eq((await heartPublic(first.id,visitor,false)).hearts,1);
  await rejects(()=>heartPublic(held.id,visitor,true),'ML_NOT_FOUND');
  await rejects(()=>heartPublic(first.id,'not-a-hash',true),'ML_INVALID');
  eq((await all()).recognitions,2,'hearts never change totals');
  // Show older reaches the rest.
  eq((await feedPublic(null,(await detail(mine.id)).firstPublishedAt,mine.id)).items.map(i=>i.id),[first.id]);

  // Review: held inbox, publish adds once.
  const ov=await manage<{heldCount:number;held:Admin[]}>(103,{view:'overview'});eq(ov.heldCount,1);eq(ov.held[0].id,held.id);
  let r=(await command(103,{op:'publish',id:held.id,expectedVersion:1})).recognition!;eq(r.status,'published');
  eq((await all()).expressionCounts,[1,1,1,0,0,0,0,0,1]);
  await rejects(()=>command(105,{op:'publish',id:held.id,expectedVersion:1}),'ML_STALE','a second reviewer sees a clear refusal');
  // Hide keeps counts; restore brings it back without double counting.
  await rejects(()=>command(105,{op:'hide',id:held.id,expectedVersion:r.version}),'ML_REASON');
  r=(await command(105,{op:'hide',id:held.id,expectedVersion:r.version,reason:'privacy'})).recognition!;
  eq((await all()).recognitions,3);ok(!(await feedPublic()).items.some(i=>i.id===held.id));
  r=(await command(105,{op:'restore',id:held.id,expectedVersion:r.version,reason:'correction'})).recognition!;
  eq((await all()).recognitions,3);
  // Invalidate takes counts back once; again is refused; restore counts again.
  const req=randomUUID();
  r=(await command(105,{op:'invalidate',id:held.id,expectedVersion:r.version,reason:'spam'},req)).recognition!;
  // A cached retry also needs to acquire the actor/request lock before it can return.
  const retry=await call<{version:number;locked:boolean}>(`with receipt as materialized (
   select public.ml_command($1::jsonb) result
  ), lock_key as (
   select hashtextextended('ml-command:'||$2::text||':'||$3::text,0) k
  ) select jsonb_build_object('version',result->'recognition'->'version','locked',exists(
   select 1 from pg_locks,lock_key where locktype='advisory' and pid=pg_backend_pid() and granted
    and classid::bigint=(k >> 32 & 4294967295::bigint) and objid::bigint=(k & 4294967295::bigint) and objsubid=1
  )) v from receipt`,[JSON.stringify({op:'invalidate',id:held.id,expectedVersion:r.version-1,reason:'spam',requestId:req}),mid(105),req]);
  eq(retry,{version:r.version,locked:true},'retry returns the receipt while holding its transaction lock');
  eq((await all()).recognitions,2);eq((await all()).expressionCounts,[1,1,0,0,0,0,0,0,1]);
  await rejects(()=>command(105,{op:'invalidate',id:held.id,expectedVersion:r.version,reason:'spam'}),'ML_STATE');
  r=(await command(105,{op:'restore',id:held.id,expectedVersion:r.version,reason:'correction'})).recognition!;
  eq((await all()).recognitions,3);eq((await all()).expressionCounts,[1,1,1,0,0,0,0,0,1]);
  // Edit changes the counts of the first day; bad language cannot be edited into a published one.
  const fv=(await detail(first.id)).version;
  r=(await command(107,{op:'edit',id:first.id,expectedVersion:fv,reason:'correction',fields:{expressionIds:[4,5,6],message:'Edited fictional thanks.'}})).recognition!;
  eq((await all()).expressionCounts,[0,0,1,1,1,1,0,0,1]);eq((await all()).recognitions,3);
  await rejects(()=>command(107,{op:'edit',id:first.id,expectedVersion:r.version,reason:'correction',fields:{message:'what the fuck'}}),'ML_HOLD');
  // Feature only a published one.
  r=(await command(107,{op:'feature',id:first.id,expectedVersion:r.version})).recognition!;ok(r.featured);
  // Neutral clears the feed and stops hearts; normal brings it back.
  settings=(await feedMember(105)).settings;
  settings=(await command(105,{op:'settings',expectedVersion:settings.version,mode:'neutral'})).settings!;
  eq((await feedPublic()).items,[]);await rejects(()=>heartPublic(first.id,visitor,true),'ML_CLOSED');
  settings=(await command(105,{op:'settings',expectedVersion:settings.version,mode:'normal'})).settings!;
  eq((await feedPublic()).items.length,3);
  // Delete: owner only, with a reason; counts come off; history keeps no names or messages.
  const mv=(await command(107,{op:'feature',id:mine.id,expectedVersion:1})).recognition!.version;
  await rejects(()=>command(107,{op:'delete',id:mine.id,expectedVersion:mv,reason:'test'}),'ML_OWNER');
  ok((await command(104,{op:'delete',id:mine.id,expectedVersion:mv,reason:'test'})).deleted);
  eq((await db.query("select 1 from app_private.ml_receipts where result->'recognition'->>'id'=$1",[String(mine.id)])).rows.length,0,'receipts keep no copy of a deleted recognition');
  eq((await all()).expressionCounts,[0,0,1,1,1,1,0,0,0]);
  const hist=(await detail(held.id)).history;eq(hist.map(h=>h.action),['restore','invalidate','restore','hide','publish']);
  ok(hist.every(h=>h.by==='Cara Example'||h.by==='Eira Example'));
  const raw=JSON.stringify((await db.query('select * from app_private.ml_review_history')).rows);
  ok(!/fictional|kindness|Recipient|Sender/i.test(raw),'history holds no names or messages');
  // List: oldest first, numbered, searchable, 1-based pages.
  const list=await manage<{total:number;items:Admin[]}>(105,{view:'list',page:1});
  eq(list.items.map(i=>i.number),[1,2]);eq(list.total,2);
  eq((await manage<{total:number}>(105,{view:'list',search:'shit hot'})).total,1);
  eq((await manage<{total:number}>(105,{view:'list',expression:4})).total,1);
  await rejects(()=>manage(105,{view:'list',status:'gone'}),'ML_INVALID');
  // Plain members and the signed out are refused.
  await rejects(()=>command(101,{op:'hide',id:first.id,expectedVersion:1,reason:'spam'}),'ML_DENIED');
  actor=0;await rejects(()=>call('select public.ml_feed_member(null,null) v'),'ML_DENIED');
  ok(checks>60);
 }finally{await db.close();}
});
