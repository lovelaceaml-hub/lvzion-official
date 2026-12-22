import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {EXPRESSIONS} from '../../lib/mothers-love/catalog.ts';

// Mother's Love daily waiting count (ml-s03) and monthly totals (ml-s09) on the real migrations, fictional seed only.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const hex=(s:string)=>createHash('sha256').update(s).digest('hex');
type Notice={recipient:string;kind:string;summary:string|null;ref:string;action:boolean;read:boolean};

test('Mother\'s Love notices: waiting count each morning, monthly totals, sheep count',async()=>{
 const db=new PGlite();let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],role='authenticated'):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const one=async<T>(sql:string,params:unknown[]=[])=>(await db.query<{v:T}>(sql,params)).rows[0].v;
 const queue=(at:string)=>one<number>('select app_private.ml_queue_notices($1::timestamptz) v',[at]);
 const notices=async()=>(await db.query<Notice>(`select recipient_member_id::text recipient,kind,summary,external_reference ref,requires_action action,read_at is not null read
  from app_private.module_notices where external_reference ~ '^ml-(waiting:2027|month:)' order by external_reference`)).rows;
 // (A held send also queues a notice for the real today through the trigger; these checks use fixed 2027 dates.)
 let n=0;
 const send=(extra:Record<string,unknown>={})=>{n++;const body={submittedName:'Fictional Sender '+n,recipient:'Fictional Recipient '+n,message:'Thank you for fictional kindness '+n+'.',expressionIds:[1,2],...extra};
  return call<{id:string;status:string}>('select public.ml_send_public($1::jsonb) v',[JSON.stringify({...body,requestKey:'nt-'+n+'-'+randomUUID().slice(0,8),payloadHash:hex(JSON.stringify(body))})],'service_role');};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql'])await db.exec(await readFile(path,'utf8'));
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'nt-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,107)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,107)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'nt_'||n from generate_series(101,107)n where n<>106;
   insert into app_private.bootstrap_receipts(auth_user_id) values('99999999-9999-4999-8999-000000000104');
   insert into app_private.module_access_grants(member_id,module_id,permission,reason)
    values('${mid(107)}',(select id from app_private.app_modules where module_key='mothers-love'),'manager','Fictional Mother''s Love manager');`);

  assert.deepEqual(await one<string[]>('select app_private.ml_expression_names() v'),EXPRESSIONS.map(e=>e.name),'names match the catalog');
  // A draft module sends nothing.
  assert.equal(await queue('2027-01-12T16:00:00Z'),0);

  await db.exec("update app_private.app_modules set status='approved',approved_at=now() where module_key='mothers-love'; update app_private.ml_settings set collection_open=true;");
  const reviewers=(await db.query<{id:string}>(`select m.id::text id from public.members m where app_private.has_member_account(m.id) and app_private.ml_reviewer(m.id) order by 1`)).rows.map(r=>r.id);
  assert.ok(reviewers.includes(mid(103))&&reviewers.includes(mid(105))&&reviewers.includes(mid(107))&&!reviewers.includes(mid(101)),'leaders, pastoral staff and managers');
  // A phone for one reviewer, to see what the lock screen would get.
  await db.exec(`insert into app_private.push_subscriptions(member_id,endpoint,p256dh,auth) values('${mid(105)}','https://fcm.googleapis.com/fcm/send/fictional-105','${'B'.repeat(87)}','${'a'.repeat(22)}')`);

  // Nothing waits: no notice.
  await send();
  assert.equal(await queue('2027-01-12T16:00:00Z'),0);
  const held=await send({message:'What the shit, fictional.',expressionIds:[4]});
  assert.equal(held.status,'held');
  // Before 7 AM Las Vegas (14:30 UTC is 6:30 AM PST): nothing yet.
  assert.equal(await queue('2027-01-12T14:30:00Z'),0);
  // 8 AM: one notice per reviewer, once.
  assert.equal(await queue('2027-01-12T16:00:00Z'),reviewers.length);
  assert.equal(await queue('2027-01-12T17:00:00Z'),0,'running again adds nothing');
  let all=await notices();
  assert.deepEqual(all.map(x=>x.recipient).sort(),reviewers);
  assert.ok(all.every(x=>x.kind==='reviews'&&x.action&&x.summary===null&&!x.read&&x.ref.startsWith('ml-waiting:2027-01-12:')));
  const out=(await db.query<{kind:string;body:string;detail:string|null}>(`select kind,body,detail from app_private.push_outbox where member_id='${mid(105)}'`)).rows;
  assert.ok(out.length>=1&&out.every(o=>o.kind==='reviews'&&o.body==='An item waits for your review in Mother\'s Love.'&&o.detail===null),'the lock screen is generic');
  assert.ok(!JSON.stringify(all).includes('Fictional'),'no names or messages in notices');

  // The sheep's count: reviewers only, no error for others.
  actor=105;assert.deepEqual(await call('select public.ml_waiting() v'),{count:1});
  actor=101;assert.equal(await call('select public.ml_waiting() v'),null);
  await assert.rejects(call('select public.ml_waiting() v',[],'anon'),/permission denied/);

  // Next morning, still waiting: yesterday's is read, today's is new.
  assert.equal(await queue('2027-01-13T16:00:00Z'),reviewers.length);
  all=await notices();
  assert.ok(all.filter(x=>x.ref.includes('2027-01-12')).every(x=>x.read));
  assert.ok(all.filter(x=>x.ref.includes('2027-01-13')).every(x=>!x.read));
  // The last waiting one is reviewed: today's notice is read at once.
  await db.exec(`update app_private.ml_recognitions set status='hidden' where id='${held.id}'`);
  assert.ok((await notices()).every(x=>x.read));
  assert.equal(await queue('2027-01-13T18:00:00Z'),0);
  // More arrive the same day: today's notice shows again, without a second phone message.
  const phone=async()=>Number(await one<string>(`select count(*)::text v from app_private.push_outbox where member_id='${mid(105)}'`));
  const before=await phone();
  const again=await send({message:'Another shit, fictional.',expressionIds:[5]});
  assert.equal(again.status,'held');
  assert.equal(await queue('2027-01-13T19:00:00Z'),0,'no new notice for the same day');
  all=await notices();
  assert.ok(all.filter(x=>x.ref.includes('2027-01-13')).every(x=>!x.read),'shown again');
  assert.ok(all.filter(x=>x.ref.includes('2027-01-12')).every(x=>x.read),'yesterday stays read');
  assert.equal(await phone(),before,'one phone message a day');
  // A reviewer who opened it keeps it read on the next hourly run.
  await db.exec(`update app_private.module_notices set read_at=now() where external_reference='ml-waiting:2027-01-13:${mid(105)}'`);
  await queue('2027-01-13T20:00:00Z');
  assert.ok((await notices()).find(x=>x.ref==='ml-waiting:2027-01-13:'+mid(105))!.read);
  await db.exec(`update app_private.ml_recognitions set status='hidden' where id='${again.id}'`);

  // Monthly totals in the first week of the month, counts only, once per reviewer.
  await db.exec(`insert into app_private.ml_daily_totals(period_start,recognitions,expression_counts,expression_total)
   values('2027-01-10',3,array[3,4,0,0,0,0,0,0,1],8),('2027-01-20',2,array[0,0,2,0,0,0,0,0,0],2)`);
  assert.equal(await queue('2027-02-03T16:00:00Z'),reviewers.length);
  assert.equal(await queue('2027-02-04T16:00:00Z'),0);
  const month=(await notices()).filter(x=>x.ref.startsWith('ml-month:2027-01:'));
  assert.equal(month.length,reviewers.length);
  assert.ok(month.every(x=>x.kind==='announcements'&&!x.action&&x.summary==='January: 5 recognitions, 10 expressions. Most: Gratitude 4, Greeting 3, Apology 2.'),JSON.stringify(month[0]));
  // Past the first week, and for a month with nothing: no message.
  assert.equal(await queue('2027-03-10T16:00:00Z'),0);
  assert.equal(await queue('2027-03-02T16:00:00Z'),0);
 }finally{await db.close();}
});

test('Mother\'s Love sheep item: a count only, gone when nothing waits',async()=>{
 const {waitingItems,mothersLoveFrame}=await import('../../lib/mothers-love/frame.ts');
 assert.deepEqual(waitingItems(null),[]);assert.deepEqual(waitingItems(0),[]);
 assert.equal(waitingItems(1)[0].title,'1 recognition waits for review');
 assert.equal(waitingItems(3)[0].title,'3 recognitions wait for review');
 assert.equal(waitingItems(3)[0].clearsOnSeen,false);
 const {FRAME_MODULES}=await import('../../lib/frame/modules.ts');
 assert.ok(FRAME_MODULES.includes(mothersLoveFrame));
});
