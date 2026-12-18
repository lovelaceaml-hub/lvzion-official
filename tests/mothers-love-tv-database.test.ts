import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Mother's Love TV snapshot and TV settings on the real migrations with the fictional seed only.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const hex=(s:string)=>createHash('sha256').update(s).digest('hex');
type Entry={id:string;enabled:boolean;durationSeconds:number};
type Agg={periodStart:string;recognitions:number;expressionCounts:number[];expressionTotal:number};
type Snap={revision:number;settings:{mode:string;motion:string;pauseArrivals:boolean;pauseRotation:boolean;playlist:Entry[]};presentation:{version:string;enabled:boolean;playlist:Entry[]};
 recognitions:{id:string;recipient:string;message:string;expressionIds:number[];status:string;expiresAt:string;firstPublishedAt:string;createdAt:string}[];arrivals:{eventId:string;recognitionId:string}[];hearts:number;
 insights:{calendar:Agg[];currentWeek:Agg;previousWeek:Agg;month:Agg;campaign:Agg;goal:{expressionId:number;value:number;target:number;achieved:boolean;weekStart:string;weekEnd:string}}};

test('Mother\'s Love TV: snapshot contents, privacy, modes and TV settings',async()=>{
 const db=new PGlite();let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],role='authenticated'):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const rejects=(fn:()=>Promise<unknown>,match:string|RegExp)=>assert.rejects(fn(),(e:unknown)=>{const m=(e as Error).message??'';return typeof match==='string'?m===match:match.test(m);});
 const snap=()=>call<Snap>('select public.ml_tv_snapshot() v',[],'service_role');
 const tv=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{tv:Snap['settings']}>('select public.ml_tv_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 let n=0;
 const send=(extra:Record<string,unknown>={})=>{n++;const body={submittedName:'Fictional Sender '+n,recipient:'Fictional Recipient '+n,message:'Thank you for fictional kindness '+n+'.',expressionIds:[1,2],...extra};
  return call<{id:string;status:string}>('select public.ml_send_public($1::jsonb) v',[JSON.stringify({...body,requestKey:'tv-'+n+'-'+randomUUID().slice(0,8),payloadHash:hex(JSON.stringify(body))})],'service_role');};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'tv-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,107)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,107)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'tv_'||n from generate_series(101,107)n where n<>106;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
   insert into app_private.module_access_grants(member_id,module_id,permission,reason)
    values('${mid(107)}',(select id from app_private.app_modules where module_key='mothers-love'),'manager','Fictional Mother''s Love manager');`);

  // A draft module: the TV shows nothing and says it is not enabled. Browsers never read the snapshot.
  let s=await snap();
  assert.equal(s.presentation.enabled,false);assert.deepEqual(s.recognitions,[]);assert.equal(s.presentation.version,'color-polish-v6');
  assert.deepEqual(s.presentation.playlist.map(e=>e.id),['welcome','garden','featured','calendar','peacemakers','status','expressions','peace-in-practice','orbit','milestone','live-feed'],'all 11 screens (ml-d03)');
  assert.ok(s.presentation.playlist.every(e=>e.enabled));assert.equal(s.presentation.playlist[1].durationSeconds,180);
  await rejects(()=>call('select public.ml_tv_snapshot() v',[],'anon'),/permission denied/);
  actor=101;await rejects(()=>call('select public.ml_tv_snapshot() v'),/permission denied/);

  await db.exec("update app_private.app_modules set status='approved',approved_at=now() where module_key='mothers-love'; update app_private.ml_settings set collection_open=true;");
  const a=await send({expressionIds:[1,2]}),b=await send({expressionIds:[3]}),held=await send({message:'What the shit, fictional.',expressionIds:[4]});
  assert.equal(held.status,'held');
  s=await snap();
  assert.equal(s.presentation.enabled,true);
  assert.deepEqual(s.recognitions.map(r=>r.id),[b.id,a.id],'newest first, published only');
  const raw=JSON.stringify(s);
  assert.ok(!raw.includes('Fictional Sender'),'who sent it never reaches the TV');
  assert.ok(!raw.includes(held.id),'a waiting one never reaches the TV');
  assert.ok(Date.parse(s.recognitions[0].expiresAt)-Date.now()>50*365*86400000,'kept forever: the TV expiry is far ahead');
  await new Promise(r=>setTimeout(r,20));
  assert.equal((await snap()).recognitions[0].expiresAt,s.recognitions[0].expiresAt,'the expiry is the same on every poll');
  assert.deepEqual(s.arrivals.map(x=>x.recognitionId),[a.id,b.id],'new arrivals of the last 15 minutes');
  assert.equal(s.insights.campaign.recognitions,2);assert.deepEqual(s.insights.currentWeek.expressionCounts,[1,1,1,0,0,0,0,0,0]);
  assert.equal(s.insights.month.expressionTotal,3);
  assert.ok(s.insights.calendar.length>=1&&s.insights.calendar.at(-1)!.recognitions===2,'today in the calendar');
  assert.equal(s.insights.goal.expressionId,1,'no counts last week: the first expression is the focus');
  assert.equal(s.insights.goal.target,1);assert.equal(s.insights.goal.achieved,true);
  // Last week's least used expression becomes this week's focus.
  await db.exec(`insert into app_private.ml_daily_totals(period_start,recognitions,expression_counts,expression_total)
   values((select (now() at time zone 'America/Los_Angeles')::date - extract(dow from (now() at time zone 'America/Los_Angeles')::date)::integer - 3),9,array[2,2,2,2,0,2,2,2,2],16)`);
  s=await snap();assert.equal(s.insights.goal.expressionId,5);assert.equal(s.insights.previousWeek.recognitions,9);assert.equal(s.insights.campaign.recognitions,11);

  // Quiet and Neutral send no recognitions or arrivals at all.
  await db.exec("update app_private.ml_settings set mode='quiet'");
  s=await snap();assert.deepEqual([s.recognitions,s.arrivals,s.hearts,s.settings.mode],[[],[],0,'quiet']);
  await db.exec("update app_private.ml_settings set mode='normal'");

  // TV settings: a manager or the owner; reviewers read them; version checked; strict shapes.
  actor=105;const read=await call<{tv:Snap['settings'];canManage:boolean}>('select public.ml_tv_settings() v');
  assert.equal(read.canManage,false);
  actor=101;await rejects(()=>call('select public.ml_tv_settings() v'),'ML_DENIED');
  const version=(await snap()).revision;
  await rejects(()=>tv(105,{expectedVersion:version,motion:'calm'}),'ML_DENIED');
  const playlist=read.tv.playlist.map(e=>e.id==='garden'?{...e,durationSeconds:120}:e.id==='orbit'?{...e,enabled:false}:e).reverse();
  const saved=(await tv(107,{expectedVersion:version,motion:'calm',pauseArrivals:true,playlist})).tv;
  assert.equal(saved.motion,'calm');assert.equal(saved.pauseArrivals,true);assert.equal(saved.playlist[0].id,'live-feed');
  s=await snap();assert.equal(s.presentation.playlist.find(e=>e.id==='orbit')!.enabled,false);assert.equal(s.settings.playlist.find(e=>e.id==='garden')!.durationSeconds,120);
  await rejects(()=>tv(107,{expectedVersion:version,motion:'still'}),'ML_STALE');
  const v=(await snap()).revision;
  await rejects(()=>tv(107,{expectedVersion:v,playlist:playlist.slice(1)}),'ML_INVALID');
  await rejects(()=>tv(107,{expectedVersion:v,playlist:playlist.map(e=>({...e,enabled:false}))}),'ML_INVALID');
  await rejects(()=>tv(107,{expectedVersion:v,playlist:playlist.map((e,i)=>i===0?{...e,durationSeconds:5}:e)}),'ML_INVALID');
  await rejects(()=>tv(107,{expectedVersion:v,colour:'red'}),'ML_INVALID');
  const req=randomUUID();actor=104;
  const once=await call('select public.ml_tv_command($1::jsonb) v',[JSON.stringify({requestId:req,expectedVersion:v,pauseRotation:true})]);
  assert.deepEqual(await call('select public.ml_tv_command($1::jsonb) v',[JSON.stringify({requestId:req,expectedVersion:v,pauseRotation:true})]),once,'safe to repeat');
 }finally{await db.close();}
});
