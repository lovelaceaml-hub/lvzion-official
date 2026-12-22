import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Notifications and the personal calendar link (docs/notifications/PRIVACY.md) on the real migrations with the
// fictional seed only. Never connects to Supabase or any push service.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const phone=(n:number)=>({op:'subscribe',endpoint:'https://fcm.googleapis.com/fcm/send/test-'+n,p256dh:'B'+'a'.repeat(86),auth:'c'.repeat(22),label:'Test phone '+n});
type Settings={settings:Record<string,boolean|number>;devices:{id:string;label:string;key:string}[];manages:boolean};
type Claimed={id:string;attempt:number;expiresAt:number;kind:string;title:string;body:string;url:string;subscriptions:{id:string;endpoint:string}[]};
type Item={uid:string;title:string;location:string|null;app:string;startsAt:string;endsAt:string};

test('notifications: preferences, phones, lock screen text, sender and calendar link follow the privacy note',async t=>{
 const db=new PGlite();
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[],role='authenticated'):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role '+role);
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const as=<T>(n:number,sql:string,params:unknown[]=[])=>{actor=n;return call<T>(sql,params);};
 const cmd=(n:number,c:Record<string,unknown>)=>as<Settings>(n,'select public.notification_command($1::jsonb) v',[JSON.stringify(c)]);
 const settings=(n:number)=>as<Settings>(n,'select public.notification_settings() v');
 const claim=(talk=false)=>call<Claimed[]>('select public.push_claim_for_delivery(50,$1) v',[talk],'service_role');
 const talkDelivery=(row:Claimed)=>call<{body:string;subscriptions:string[]}|null>('select public.push_talk_payload($1,$2) v',[row.id,row.attempt],'service_role');
 const talkPayload=async(row:Claimed)=>{const payload=await talkDelivery(row);return payload&&{body:payload.body};};
 const report=(r:unknown[])=>call<number>('select public.push_report($1::jsonb) v',[JSON.stringify(r)],'service_role');
 const admin=async<T>(sql:string,params:unknown[]=[])=>(await db.query<{v:T}>(sql,params)).rows[0]?.v;
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>assert.rejects(fn(),(e:unknown)=>{assert.equal((e as {code?:string}).code,code,String(e));return true;});
 const link=(n:number,op:string)=>as<{token:string|null}>(n,'select public.calendar_link_command($1::jsonb) v',[JSON.stringify({op})]);
 const feed=(token:string|null)=>call<Item[]|null>('select public.calendar_feed($1) v',[token],'service_role');
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  for(const table of ['member_notification_settings','push_subscriptions','push_outbox','member_calendar_links'])
   assert.equal(await admin<number>(`select count(*)::int v from app_private.${table}`),0,table+' starts empty');
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'nt-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,104)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,104)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'nt_'||n from generate_series(101,104)n;`);
  const app=await admin<string>("select id::text v from app_private.app_modules where module_key='announcements'");
  const grantManager=(n:number)=>db.query(`insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
   values($1,$2,'manager','Fictional manager grant',now()-interval '1 day')`,[mid(n),app]);
  await grantManager(101);
  const notice=(n:number,extra='')=>db.exec(`insert into app_private.module_notices(module_id,recipient_member_id,requires_action${extra?','+extra.split('|')[0]:''}) values('${app}','${mid(n)}',${extra?extra.split('|')[1]:'false'})`);

  await t.test('browser roles and signed-out callers cannot reach the tables or the sender',async()=>{
   actor=101;
   for(const table of ['member_notification_settings','push_subscriptions','push_outbox','member_calendar_links','notification_audit'])
    await denied(()=>call(`select count(*) v from app_private.${table}`));
   await denied(()=>call('select public.push_claim(5) v'));
   await denied(()=>call('select public.calendar_feed($1) v',['0'.repeat(64)]));
   await denied(()=>call('select public.notification_settings() v',[],'anon'));
   await denied(()=>call('select public.calendar_link() v',[],'anon'));
  });

  await t.test('defaults are on, saving is checked and versioned',async()=>{
   let s=await settings(101);
   assert.deepEqual(s.settings,{reminders:true,asks:true,changes:true,announcements:true,reviews:true,showDetails:true,version:0});
   assert.deepEqual(s.devices,[]);
   const off={op:'save',expectedVersion:0,reminders:true,asks:true,changes:true,announcements:false,reviews:true,showDetails:true};
   s=await cmd(101,off);assert.equal(s.settings.announcements,false);assert.equal(s.settings.version,1);
   await denied(()=>cmd(101,off),'40001');
   await denied(()=>cmd(101,{...off,expectedVersion:1,extra:1}),'22023');
   await denied(()=>cmd(101,{...off,expectedVersion:1,asks:'yes'}),'22023');
   s=await cmd(101,{...off,expectedVersion:1,announcements:true});assert.equal(s.settings.version,2);
  });

  await t.test('no phone means nothing is queued; a phone gets its own items with details and others generic',async()=>{
   await notice(101,'kind,summary|false,\'changes\',\'Your booking in Room 2 moved to 7:00 PM\'');
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox'),0);
   let s=await cmd(101,phone(1));assert.equal(s.devices.length,1);assert.equal(s.devices[0].label,'Test phone 1');
   // The key lets the page tell which listed phone it is on: the first 16 hex digits of SHA-256 of the push address.
   const {createHash}=await import('node:crypto');
   assert.equal(s.devices[0].key,createHash('sha256').update(phone(1).endpoint).digest('hex').slice(0,16));
   s=await cmd(101,phone(1));assert.equal(s.devices.length,1,'the same phone twice is one phone');
   await denied(()=>cmd(101,{...phone(2),p256dh:'short'}),'23514');
   for(const endpoint of ['https://push.example.invalid/x','https://fcm.googleapis.com:8443/x','https://10.0.0.1/x'])
    await denied(()=>cmd(101,{...phone(2),endpoint}),'23514');
   await notice(101,'kind,summary|false,\'changes\',\'Your booking in Room 2 moved to 7:00 PM\'');
   await notice(101,'summary|true,\'Ava asked off for travel\'');
   await notice(101,'kind|false,\'reviews\'');
   const bodies=(await db.query<{kind:string;body:string;detail:string|null}>('select kind,body,detail from app_private.push_outbox order by created_at,id')).rows;
   assert.deepEqual(bodies.map(b=>b.kind).sort(),['asks','changes','reviews']);
   const change=bodies.find(b=>b.kind==='changes')!;
   const ask=bodies.find(b=>b.kind==='asks')!;
   const review=bodies.find(b=>b.kind==='reviews')!;
   assert.equal(change.body,'You have an update in Announcements.');
   assert.equal(change.detail,'Your booking in Room 2 moved to 7:00 PM');
   assert.equal(ask.body,'Something in Announcements needs you.');
   assert.equal(ask.detail,null,'an ask never keeps its line');
   assert.match(review.body,/^An item waits for your review in /);
   assert.equal(review.detail,null);
   const sent=await claim();
   assert.deepEqual(Object.fromEntries(sent.map(b=>[b.kind,b.body])),
    {changes:'Your booking in Room 2 moved to 7:00 PM',asks:ask.body,reviews:review.body});
   await db.exec('update app_private.push_outbox set claimed_until=null,attempts=0');
   // The in-app list shows the own line, never an ask's.
   const home=await as<{notifications:{description:string;requiresAction:boolean}[]}>(101,'select public.member_module_home() v');
   assert.ok(home.notifications.some(n=>n.description==='Your booking in Room 2 moved to 7:00 PM'));
   assert.ok(!JSON.stringify(home).includes('travel'));
  });

  await t.test('Show details off and kinds off are respected',async()=>{
   await db.exec('delete from app_private.push_outbox');
   const base={op:'save',reminders:true,asks:true,changes:true,announcements:true,reviews:true};
   // Queued with details on, then turned off before sending: the phone gets the generic line.
   await notice(101,'kind,summary|false,\'changes\',\'Your booking in Room 2 moved to 7:00 PM\'');
   await cmd(101,{...base,expectedVersion:2,showDetails:false});
   assert.deepEqual((await claim()).map(b=>b.body),['You have an update in Announcements.']);
   await db.exec('update app_private.push_outbox set claimed_until=null,attempts=0');
   // A kind turned off is not queued, and what was queued for it is given up rather than sent.
   await cmd(101,{...base,expectedVersion:3,showDetails:true,changes:false});
   await notice(101,'kind,summary|false,\'changes\',\'Your booking moved again\'');
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox'),1);
   assert.deepEqual(await claim(),[]);
   assert.ok(await admin<string>('select failed_at::text v from app_private.push_outbox'));
   await cmd(101,{...base,expectedVersion:4,showDetails:true});
   await db.exec('update app_private.push_outbox set failed_at=null,claimed_until=null,attempts=0');
  });

  await t.test('a notice for a module the member may not use, or a broken settings row, never fails the module',async()=>{
   await db.query("update app_private.app_modules set status='paused' where id=$1",[app]);
   await notice(101,'kind|false,\'changes\'');
   await db.query("update app_private.app_modules set status='approved' where id=$1",[app]);
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox'),1);
  });

  await t.test('the sender claims once, records results and forgets phones that are gone',async()=>{
   await cmd(102,phone(3));await cmd(102,phone(4));
   await cmd(102,{op:'test'});
   await denied(()=>cmd(103,{op:'test'}),'22023');
   let batch=await claim();
   assert.equal(batch.length,2);
   assert.deepEqual(await claim(),[],'claimed items are not handed out twice');
   const test=batch.find(b=>b.kind==='test')!;assert.equal(test.subscriptions.length,2);assert.equal(test.url,'/settings/notifications');
   const own=batch.find(b=>b.kind!=='test')!;
   await report([{id:own.id,attempt:own.attempt,sent:[own.subscriptions[0].id]},{id:test.id,attempt:test.attempt,sent:[test.subscriptions[0].id],gone:[test.subscriptions[1].id]}]);
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox where sent_at is not null'),2);
   assert.equal((await settings(102)).devices.length,1,'the gone phone is forgotten');
   // Two phones, one delivered and one failed: only the failed phone is tried again, then the item is done.
   await cmd(102,phone(5));
   await notice(102,"kind,summary|false,'changes','Two'");
   let two=(await claim()).find(b=>b.body==='Two')!;
   assert.equal(two.subscriptions.length,2);
   const failedPhone=two.subscriptions[1].id;
   await report([{id:two.id,attempt:two.attempt,sent:[two.subscriptions[0].id],failed:[failedPhone]}]);
   assert.equal(await admin<string|null>("select sent_at::text v from app_private.push_outbox where detail='Two'"),null);
   two=(await claim()).find(b=>b.body==='Two')!;
   assert.deepEqual(two.subscriptions.map(x=>x.id),[failedPhone]);
   await report([{id:two.id,attempt:two.attempt,sent:[two.subscriptions[0].id]}]);
   assert.ok(await admin<string>("select sent_at::text v from app_private.push_outbox where detail='Two'"));
   await cmd(102,{op:'unsubscribe',endpoint:phone(5).endpoint});
   // A failed send is tried again later, and given up after five tries.
   await cmd(102,{op:'test'}).catch(()=>{});
   await notice(102,"kind,summary|false,'changes','Retry notice'");
   batch=await claim();const retry=batch.find(b=>b.body==='Retry notice')!;
   await report([{id:retry.id,attempt:retry.attempt,failed:[retry.subscriptions[0].id]}]);
   await db.exec("update app_private.push_outbox set claimed_until=null,attempts=5 where detail='Retry notice'");
   await claim();
   assert.ok(await admin<string>("select failed_at::text v from app_private.push_outbox where detail='Retry notice'"));
   await denied(()=>report([{}].concat(Array(200).fill({}))),'22023');
  });

  await t.test('turning a phone off removes it',async()=>{
   const s=await settings(102);
   await cmd(102,{op:'unsubscribe',id:s.devices[0].id});
   assert.equal((await settings(102)).devices.length,0);
   // The same phone signed in by another member moves to them.
   await cmd(103,phone(1));
   assert.equal((await settings(101)).devices.length,0);assert.equal((await settings(103)).devices.length,1);
  });

  await t.test('reminders go out at 6 PM the evening before, once, for own activities only',async()=>{
   await db.exec('delete from app_private.push_outbox');
   await db.exec(`insert into app_private.module_activities(module_id,recipient_member_id,title,context,begins_at,ends_at)
    values('${app}','${mid(103)}','Usher 1','Third Day',(((now() at time zone 'America/Los_Angeles')::date+2)::timestamp+time '19:30') at time zone 'America/Los_Angeles',
     (((now() at time zone 'America/Los_Angeles')::date+2)::timestamp+time '21:00') at time zone 'America/Los_Angeles'),
     ('${app}','${mid(104)}','Usher 2','Third Day',(((now() at time zone 'America/Los_Angeles')::date+2)::timestamp+time '19:30') at time zone 'America/Los_Angeles',
     (((now() at time zone 'America/Los_Angeles')::date+2)::timestamp+time '21:00') at time zone 'America/Los_Angeles')`);
   const at=(hour:string)=>`((((now() at time zone 'America/Los_Angeles')::date+1)::timestamp+time '${hour}') at time zone 'America/Los_Angeles')`;
   assert.equal(await admin<number>(`select app_private.push_queue_reminders(${at('17:59')}) v`),0);
   assert.equal(await admin<number>(`select app_private.push_queue_reminders(${at('18:00')}) v`),1,'only the member with a phone');
   assert.equal(await admin<number>(`select app_private.push_queue_reminders(${at('18:30')}) v`),0,'once');
   assert.equal(await admin<string>('select detail v from app_private.push_outbox'),'Tomorrow 7:30 PM: Usher 1');
   assert.equal(await admin<string>('select body v from app_private.push_outbox'),'You have something tomorrow in Announcements.');
   // Cancelled or moved after it was queued: given up, never sent for the old time.
   const ref=await admin<string>('select reference v from app_private.push_outbox');
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+at('18:30')+') v',[mid(103),ref]),true);
   await db.query("update app_private.app_modules set status='paused' where id=$1",[app]);
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+at('18:30')+') v',[mid(103),ref]),false,'paused module');
   await db.query("update app_private.app_modules set status='approved' where id=$1",[app]);
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+at('23:59')+') v',[mid(103),ref]),true);
   const afterMidnight=`((((now() at time zone 'America/Los_Angeles')::date+2)::timestamp+time '00:01') at time zone 'America/Los_Angeles')`;
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+afterMidnight+') v',[mid(103),ref]),false,'"Tomorrow" is no longer true after midnight');
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+at('18:30')+') v',[mid(104),ref]),false,'another member');
   await db.exec("update app_private.module_activities set begins_at=begins_at+interval '1 hour',ends_at=ends_at+interval '1 hour' where title='Usher 1'");
   assert.equal(await admin<boolean>('select app_private.push_reminder_current($1,$2,'+at('18:30')+') v',[mid(103),ref]),false,'moved');
   assert.deepEqual(await claim(),[]);
   assert.ok(await admin<string>('select failed_at::text v from app_private.push_outbox'));
   await db.exec("update app_private.module_activities set begins_at=begins_at-interval '1 hour',ends_at=ends_at-interval '1 hour' where title='Usher 1'");
  });

  await t.test('calendar link: create keeps one link, reset replaces it, remove ends it',async()=>{
   assert.equal((await as<{token:string|null}>(103,'select public.calendar_link() v')).token,null);
   const first=(await link(103,'create')).token!;assert.match(first,/^[0-9a-f]{64}$/);
   assert.equal((await link(103,'create')).token,first,'a second tap keeps the link');
   const items=(await feed(first))!;
   assert.deepEqual(items.map(i=>i.title),['Usher 1'],'own items only');
   assert.equal(items[0].app,'Announcements');
   assert.ok(!JSON.stringify(items).includes(mid(103)),'no member id in the feed');
   const second=(await link(103,'reset')).token!;assert.notEqual(second,first);
   assert.equal(await feed(first),null,'the old link stops');
   assert.equal((await feed(second))!.length,1);
   assert.equal(await feed('not-a-token'),null);
   await denied(()=>link(103,'steal'),'22023');
   await db.exec("update public.members set status='inactive' where id='"+mid(103)+"'");
   assert.equal(await feed(second),null,'stops when the sign-in stops');
   await db.exec("update public.members set status='active' where id='"+mid(103)+"'");
   assert.equal((await link(103,'remove')).token,null);
   assert.equal(await feed(second),null);
  });

  await t.test('all-day items: one whole Las Vegas day per row, a date in the calendar link and Home, no time in the reminder',async()=>{
   const day=(n:number)=>`(((now() at time zone 'America/Los_Angeles')::date+${n})::timestamp at time zone 'America/Los_Angeles')`;
   await db.exec(`insert into app_private.module_activities(module_id,recipient_member_id,title,context,begins_at,ends_at,all_day)
    values('${app}','${mid(103)}','Group picnic','Our Group event',${day(1)},${day(2)},true)`);
   await assert.rejects(db.exec(`insert into app_private.module_activities(module_id,recipient_member_id,title,context,begins_at,ends_at,all_day)
    values('${app}','${mid(103)}','Half day','Our Group event',${day(1)},${day(1)}+interval '12 hours',true)`),/module_activities_all_day_whole/);
   await assert.rejects(db.exec(`insert into app_private.module_activities(module_id,recipient_member_id,title,context,begins_at,ends_at,all_day)
    values('${app}','${mid(103)}','Two days','Our Group event',${day(1)},${day(3)},true)`),/module_activities_all_day_whole/,'several days are one row per day');
   const token=(await link(103,'create')).token!;
   const items=(await feed(token)) as (Item&{allDay:boolean})[];
   assert.deepEqual(items.map(i=>[i.title,i.allDay]),[['Group picnic',true],['Usher 1',false]]);
   const home=await as<{activities:{title:string;allDay:boolean;startTime:string;endTime:string}[]}>(103,'select public.member_module_home() v');
   const picnic=home.activities.find(a=>a.title==='Group picnic')!;
   assert.deepEqual([picnic.allDay,picnic.startTime,picnic.endTime],[true,'00:00','00:00']);
   assert.equal(home.activities.find(a=>a.title==='Usher 1')!.allDay,false);
   await db.exec('delete from app_private.push_outbox');
   await db.exec(`insert into app_private.push_subscriptions(member_id,endpoint,p256dh,auth,device_label) select '${mid(103)}','https://fcm.googleapis.com/fcm/send/all-day','B'||repeat('a',86),repeat('c',22),'Test' where not exists(select 1 from app_private.push_subscriptions where member_id='${mid(103)}')`);
   const evening=`(((now() at time zone 'America/Los_Angeles')::date)::timestamp+time '18:00') at time zone 'America/Los_Angeles'`;
   await admin(`select app_private.push_queue_reminders(${evening}) v`);
   assert.equal(await admin<string>("select detail v from app_private.push_outbox where detail like '%picnic%'"),'Tomorrow: Group picnic');
   const reminder=(await claim()).find(row=>row.body==='Tomorrow: Group picnic');
   assert.equal(reminder?.expiresAt,Number(await admin<string>(`select (extract(epoch from ${day(1)})*1000)::bigint v`)));
   await link(103,'remove');
   await db.exec("delete from app_private.module_activities where title='Group picnic'");
  });

  await t.test('claims keep ordinary notices and current managers but drop expired access',async()=>{
   await db.exec('delete from app_private.push_outbox');
   await cmd(101,phone(61));
   await cmd(102,phone(62));
   await grantManager(102);
   await notice(101,"kind|false,'reviews'");
   await notice(102,"kind|false,'reviews'");
   await notice(102,"kind,summary|false,'changes','Your update remains available'");
   await db.query("update app_private.module_access_grants set ended_at=now() where member_id=$1 and module_id=$2",[mid(102),app]);

   const claimed=await claim();
   assert.deepEqual(claimed.map(row=>row.kind).sort(),['changes','reviews']);
   assert.equal(claimed.find(row=>row.kind==='reviews')?.subscriptions[0].endpoint,phone(61).endpoint);
   assert.equal(claimed.find(row=>row.kind==='changes')?.body,'Your update remains available');

   await notice(101,"kind,summary|false,'changes','Activity in the paused app'");
   await db.query("update app_private.app_modules set status='paused' where id=$1",[app]);
   assert.deepEqual(await claim(),[]);
   await db.query("update app_private.app_modules set status='approved' where id=$1",[app]);
   assert.deepEqual(await claim(),[],'old rows stay discarded on reopening');
  });

  await t.test('Talk retries require continued access to the source space and message',async()=>{
   await db.exec('delete from app_private.push_outbox');
   const group='22222222-2222-4222-8222-000000000001';
   await db.query("insert into app_private.talk_spaces(kind,group_id) values('group',$1) on conflict do nothing",[group]);
   const message=async(body:string)=>admin<string>(`insert into app_private.talk_messages(space_id,author_id,kind,body)
    select id,$1,'message',$2 from app_private.talk_spaces where kind='group' and group_id=$3 returning id v`,[mid(109),body,group]);
   const current=await message('Current space message');
   const removed=await message('Removed space message');
   const queue=(member:number,id:string,body:string)=>admin<string>(`insert into app_private.push_outbox(member_id,kind,title,body,url,reference)
    values($1,'announcements','Talk',$2,'/talk','talk:'||$3) returning id v`,[mid(member),body,id]);
   const moved=await queue(101,current,'Access lost');
   const kept=await queue(102,current,'Access kept');
   const deleted=await queue(102,removed,'Message removed');
   await db.query(`insert into app_private.talk_space_preferences(member_id,space_id,level)
    select $1::uuid,id,'everything' from app_private.talk_spaces where kind='group' and group_id=$3
    union all select $2::uuid,id,'everything' from app_private.talk_spaces where kind='group' and group_id=$3`,[mid(101),mid(102),group]);
   assert.deepEqual(await claim(),[],'Talk is excluded when its release gate is off');
   const firstClaim=await claim(true);
   assert.equal(firstClaim.length,3);
   assert.ok(firstClaim.every(row=>row.title==='Talk'&&row.body==='You have an update in Talk.'));
   await db.query(`update public.member_placements set group_id='22222222-2222-4222-8222-000000000002',
    unit_id='33333333-3333-4333-8333-000000000003' where member_id=$1 and ended_at is null`,[mid(101)]);
   await db.query("update app_private.talk_messages set deleted_at=now(),body=null where id=$1",[removed]);
   const claimFor=(id:string)=>firstClaim.find(row=>row.id===id)!;
   assert.equal(await talkPayload(claimFor(moved)),null,'access revoked after claim');
   assert.equal(await talkPayload(claimFor(deleted)),null,'message removed after claim');
   const live=claimFor(kept);
   assert.deepEqual(await talkPayload(live),{body:'You have an update in Talk.'});
   await report([{id:live.id,attempt:live.attempt,failed:live.subscriptions.map(phone=>phone.id)}]);
   const allowedRetry=await claim(true);
   assert.equal(allowedRetry.length,1);
   assert.deepEqual(allowedRetry[0].subscriptions.map(phone=>phone.endpoint),[phone(62).endpoint]);
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox where failed_at is not null'),2);
  });

  await t.test('Talk payloads recheck previews, context and eligibility after claim',async()=>{
   await db.exec('delete from app_private.push_outbox');
   const group='22222222-2222-4222-8222-000000000001';
   const space=await admin<string>("select id v from app_private.talk_spaces where kind='group' and group_id=$1",[group]);
   const message=await admin<string>(`insert into app_private.talk_messages(space_id,author_id,kind,body)
    values($1,$2,'message','Fictional ordinary message') returning id v`,[space,mid(101)]);
   const id=await admin<string>(`insert into app_private.push_outbox(member_id,kind,title,body,detail,url,reference)
    values($1,'announcements','Untrusted title','Untrusted body','Untrusted detail','/talk/private','talk:'||$2) returning id v`,[mid(102),message]);
   const [row]=await claim(true);
   assert.equal(row.id,id);
   assert.equal(row.body,'You have an update in Talk.','claim contains generic text only');
   assert.equal(row.url,'/talk');
   const generic={body:'You have an update in Talk.'};
   await denied(()=>call('select public.push_talk_payload($1,$2) v',[id,row.attempt]));
   assert.equal(await talkPayload({...row,attempt:row.attempt+1}),null,'only the matching claim can ask for a payload');
   await db.query("insert into app_private.talk_push_contexts(message_id,context) values($1,'ordinary')",[message]);
   assert.deepEqual(await talkPayload(row),generic,'no opt-in means generic');
   const preferenceTable=await admin<string|null>("select to_regclass('app_private.talk_alert_preferences')::text v");
   if(preferenceTable){
    await db.exec('alter table app_private.talk_alert_preferences rename to fixture_alert_preferences');
    assert.deepEqual(await talkPayload(row),generic,'missing preference schema safely falls back');
    await db.exec('alter table app_private.fixture_alert_preferences rename to talk_alert_preferences');
   }else{
    assert.deepEqual(await talkPayload(row),generic,'missing preference schema safely falls back');
    // This optional dependency can arrive after the sender. Only the fictional contract is used here.
    await db.exec(`create table app_private.talk_alert_preferences (
     member_id uuid primary key, enabled boolean not null default false, ordinary_text boolean not null default false,
     start_time text,end_time text)`);
   }
   await db.query(`insert into app_private.talk_alert_preferences(member_id,enabled,ordinary_text,start_time,end_time)
    values($1,false,false,'21:00','07:00') on conflict(member_id) do update set ordinary_text=false`,[mid(102)]);
   assert.deepEqual(await talkPayload(row),generic);
   const optIn=async(enabled:boolean)=>{
    if(preferenceTable)await as(102,'select public.talk_set_ordinary_text($1) v',[enabled]);
    else await db.query('update app_private.talk_alert_preferences set ordinary_text=$1 where member_id=$2',[enabled,mid(102)]);
   };
   if(preferenceTable){
    await assert.rejects(optIn(true),{code:'23514'},'the settings command requires stored shared consent');
    await as(102,'select public.talk_enable_shared_details() v');
   }
   await optIn(true);
   await db.query('delete from app_private.member_notification_settings where member_id=$1',[mid(102)]);
   assert.deepEqual(await talkPayload(row),generic,'missing stored shared settings stay generic despite Talk opt-in');
   await db.query('insert into app_private.member_notification_settings(member_id,show_details) values($1,true)',[mid(102)]);
   assert.deepEqual(await talkPayload(row),{body:'Fictional ordinary message'},'both stored settings permit an ordinary preview');
   await optIn(false);
   assert.deepEqual(await talkPayload(row),generic,'a Talk opt-out after claim stops text');
   await optIn(true);
   await db.query(`insert into app_private.member_notification_settings(member_id,show_details) values($1,false)
    on conflict(member_id) do update set show_details=false`,[mid(102)]);
   assert.deepEqual(await talkPayload(row),generic,'Show details off after claim stops text');
   await db.query('update app_private.member_notification_settings set show_details=true where member_id=$1',[mid(102)]);
   for(const context of ['prayer','care','student','review']){
    await db.query('update app_private.talk_push_contexts set context=$1 where message_id=$2',[context,message]);
    assert.deepEqual(await talkPayload(row),generic,context);
   }
   await db.query('delete from app_private.talk_push_contexts where message_id=$1',[message]);
   assert.deepEqual(await talkPayload(row),generic,'unclassified content stays generic');
   await db.query("insert into app_private.talk_push_contexts(message_id,context) values($1,'ordinary')",[message]);
   await db.query("update app_private.talk_messages set body='Fictional edited message',edited_at=now() where id=$1",[message]);
   assert.deepEqual(await talkPayload(row),generic,'an edited message needs current classification');

   const device=await talkDelivery(row);
   assert.deepEqual(device?.subscriptions,row.subscriptions.map(phone=>phone.id));
   await cmd(102,{op:'unsubscribe',id:row.subscriptions[0].id});
   assert.deepEqual((await talkDelivery(row))?.subscriptions,[],'removed devices are excluded at delivery');
   await cmd(102,phone(62));
   await db.query("update app_private.talk_space_preferences set level='muted' where member_id=$1 and space_id=$2",[mid(102),space]);
   assert.equal(await talkPayload(row),null,'a mute written after claim suppresses the whole delivery');
   assert.ok(await admin<string>('select failed_at::text v from app_private.push_outbox where id=$1',[id]));
  });

  await t.test('For me uses current mentions and followed replies',async()=>{
   const group='22222222-2222-4222-8222-000000000001';
   const space=await admin<string>("select id v from app_private.talk_spaces where kind='group' and group_id=$1",[group]);
   await db.query('delete from app_private.talk_space_preferences where member_id=$1 and space_id=$2',[mid(102),space]);
   const create=(parent?:string)=>admin<string>(`insert into app_private.talk_messages(space_id,author_id,kind,body,parent_id)
    values($1,$2,'message','Fictional Talk note',$3) returning id v`,[space,mid(109),parent??null]);
   const root=await create();
   const reply=await create(root);
   const eligible=(recipient:number,id:string)=>admin<boolean>('select app_private.talk_push_recipient($1,$2) v',[mid(recipient),id]);
   assert.equal(await eligible(102,root),false);
   assert.equal(await eligible(102,reply),false);
   await db.query('insert into app_private.talk_mentions(message_id,member_id) values($1,$2)',[root,mid(102)]);
   assert.equal(await eligible(102,root),true);
   assert.equal(await eligible(102,reply),true);
   assert.equal(await eligible(103,root),false);
   await db.query('insert into app_private.talk_thread_mutes(message_id,member_id) values($1,$2)',[root,mid(102)]);
   assert.equal(await eligible(102,reply),false);
   await db.query('delete from app_private.talk_thread_mutes where message_id=$1 and member_id=$2',[root,mid(102)]);
   await db.query("update app_private.talk_messages set deleted_at=now(),body=null where id=$1",[root]);
   assert.equal(await eligible(102,reply),false);
  });

  await t.test('authorized leader rooms are generic even with an ordinary classification',async()=>{
   await db.exec('delete from app_private.push_outbox; update app_private.talk_group_leaders_settings set enabled=true');
   const group='22222222-2222-4222-8222-000000000001';
   const space=await admin<string>("select id v from app_private.talk_spaces where kind='group_leaders' and group_id=$1",[group]);
   await db.query(`insert into app_private.talk_space_preferences(member_id,space_id,level) values($1,$2,'everything')`,[mid(101),space]);
   await db.query(`insert into app_private.talk_alert_preferences(member_id,enabled,ordinary_text,start_time,end_time)
    values($1,false,true,'21:00','07:00') on conflict(member_id) do update set ordinary_text=true`,[mid(101)]);
   await db.query(`insert into app_private.member_notification_settings(member_id,show_details) values($1,true)
    on conflict(member_id) do update set show_details=true`,[mid(101)]);
   assert.equal(await admin<boolean>('select app_private.talk_push_preview_allowed($1) v',[mid(101)]),true);
   const message=await admin<string>(`insert into app_private.talk_messages(space_id,author_id,kind,body)
    values($1,$2,'message','Fictional leader room text') returning id v`,[space,mid(109)]);
   await db.query("insert into app_private.talk_push_contexts(message_id,context) values($1,'ordinary')",[message]);
   await db.query(`insert into app_private.push_outbox(member_id,kind,title,body,url,reference)
    values($1,'announcements','Talk','Fictional leader room text','/talk','talk:'||$2)`,[mid(101),message]);
   const [leader]=await claim(true);
   assert.ok(leader,'leader is eligible to receive a generic notification');
   assert.deepEqual(await talkPayload(leader),{body:'You have an update in Talk.'});
   await db.exec('update app_private.talk_group_leaders_settings set enabled=false');
  });

  await t.test('offline Talk producer queues only eligible classified messages with generic outbox text',async()=>{
   await db.exec('delete from app_private.push_outbox');
   const group='22222222-2222-4222-8222-000000000001';
   const space=await admin<string>("select id v from app_private.talk_spaces where kind='group' and group_id=$1",[group]);
   const recipient=mid(102);
   const quiet=async(at:string)=>admin<boolean>('select app_private.talk_push_quiet_at($1,$2) v',[recipient,at]);
   const window=async(start:string,end:string)=>db.query(`update app_private.talk_alert_preferences set enabled=true,start_time=$1,end_time=$2
    where member_id=$3`,[start,end,recipient]);
   await window('21:00','07:00');
   for(const [at,expected] of [
    ['2027-01-04T04:59:59Z',false],['2027-01-04T05:00:00Z',true],
    ['2027-01-04T08:00:00Z',true],['2027-01-04T14:59:59Z',true],['2027-01-04T15:00:00Z',false],
    ['2027-07-04T04:00:00Z',true],['2027-07-04T14:00:00Z',false],
   ] as const) assert.equal(await quiet(at),expected,at);
   await window('09:00','11:00');
   assert.equal(await quiet('2027-07-04T16:00:00Z'),true,'same-day start is inclusive');
   assert.equal(await quiet('2027-07-04T18:00:00Z'),false,'same-day end is exclusive');

   const make=async(ageHours=0)=>admin<string>(`insert into app_private.talk_messages(space_id,author_id,kind,body,created_at)
    values($1,$2,'message','Fictional body never stored in the outbox',now()-interval '1 minute'-$3::int*interval '1 hour') returning id v`,
    [space,mid(109),ageHours]);
   const classify=(id:string)=>db.query("insert into app_private.talk_push_contexts(message_id,context) values($1,'ordinary')",[id]);
   const mention=(id:string)=>db.query('insert into app_private.talk_mentions(message_id,member_id) values($1,$2)',[id,recipient]);
   const queue=(id:string)=>admin<number>('select app_private.talk_queue_ordinary($1) v',[id]);
   const setRelativeWindow=(from:number,to:number)=>db.query(`update app_private.talk_alert_preferences set enabled=true,
    start_time=to_char((now() at time zone 'America/Los_Angeles')+$1::int*interval '1 minute','HH24:MI'),
    end_time=to_char((now() at time zone 'America/Los_Angeles')+$2::int*interval '1 minute','HH24:MI') where member_id=$3`,[from,to,recipient]);
   const old=await make(2);
   await classify(old);
   await mention(old);
   await setRelativeWindow(-180,-60);
   assert.equal(await queue(old),0,'an event created during quiet hours cannot be queued after they end');
   await db.query(`insert into app_private.push_outbox(member_id,kind,title,body,url,reference,created_at)
    select $1,'talk','Talk','You have an update in Talk.','/talk','talk:'||id,created_at
    from app_private.talk_messages where id=$2`,[recipient,old]);
   assert.deepEqual(await claim(true),[],'already queued quiet-hour items do not burst after the window');

   const current=await make();
   await mention(current);
   assert.equal(await queue(current),0,'unclassified text cannot be produced');
   await classify(current);
   assert.equal(await admin<number>("select count(*)::int v from app_private.push_outbox where reference='talk:'||$1",[current]),0,
    'posting and classification alone do not activate the producer');
   await setRelativeWindow(-15,15);
   assert.equal(await queue(current),0,'during quiet hours the offline producer declines the event');
   const activity=await as<{items:{messageId:string}[]}>(102,'select public.talk_activity() v');
   assert.ok(activity.items.some(item=>item.messageId===current),'quiet hours leave the in-app Activity item available');
   await db.query('update app_private.talk_alert_preferences set enabled=false where member_id=$1',[recipient]);
   await denied(()=>call('select app_private.talk_queue_ordinary($1) v',[current], 'service_role'));
   assert.equal(await queue(current),1);
   assert.equal(await queue(current),0,'one recipient and source pair can be queued only once');
   const {rows:[row]}=await db.query<{title:string;body:string;detail:string|null}>(`select title,body,detail from app_private.push_outbox
    where reference='talk:'||$1`,[current]);
   assert.deepEqual(row,{title:'Talk',body:'You have an update in Talk.',detail:null});
   assert.deepEqual(await claim(),[],'offline staging does not open the Talk delivery gate');
   const [claimed]=await claim(true);
   await setRelativeWindow(-1,10);
   assert.equal(await talkPayload(claimed),null,'quiet hours starting after claim suppress delivery');
   await db.query('update app_private.talk_alert_preferences set enabled=false where member_id=$1',[recipient]);
   assert.deepEqual(await claim(true),[],'a suppressed item stays closed after quiet hours');
  });

  await t.test('retry leases, maximum queue age and terminal retention have separate cutoffs',async()=>{
   await db.exec('delete from app_private.push_outbox');
   await notice(102,"kind,summary|false,'changes','Your fictional retry'");
   await notice(102,"kind,summary|false,'changes','Your fictional expiry'");
   await notice(102,"kind,summary|false,'changes','Your fictional sent item'");
   await notice(102,"kind,summary|false,'changes','Your fictional failed item'");
   await db.exec(`update app_private.push_outbox set created_at=now()-interval '25 hours' where detail='Your fictional expiry';
    update app_private.push_outbox set sent_at=now()-interval '8 days' where detail='Your fictional sent item';
    update app_private.push_outbox set failed_at=now()-interval '8 days' where detail='Your fictional failed item';`);
   const firstClaim=await claim();
   assert.deepEqual(firstClaim.map(row=>row.body),['Your fictional retry']);
   assert.deepEqual(await claim(),[],'an active claim cannot be picked again');
   assert.equal(await admin<number>("select count(*)::int v from app_private.push_outbox"),2,'old terminal rows are removed');
   assert.ok(await admin<string>("select failed_at::text v from app_private.push_outbox where detail='Your fictional expiry'"));

   const first=firstClaim[0];
   await db.query("update app_private.push_outbox set claimed_until=now()-interval '1 second' where id=$1",[first.id]);
   const retry=await claim();
   assert.deepEqual(retry.map(row=>row.id),[first.id],'only the expired lease on the live item is recovered');
   assert.deepEqual(retry[0].subscriptions,first.subscriptions);
   const outcome={id:first.id,attempt:retry[0].attempt,sent:retry[0].subscriptions.map(phone=>phone.id)};
   assert.equal(await report([{id:first.id,attempt:first.attempt,gone:[first.subscriptions[0].id]}]),0,'late report cannot remove a device from the current attempt');
   assert.deepEqual(await claim(),[],'the current attempt still owns its lease');
   await db.query("update app_private.push_outbox set claimed_until=now()-interval '1 second' where id=$1",[first.id]);
   assert.equal(await report([outcome]),1,'a report after lease expiry still counts before another claim');
   assert.equal(await report([outcome]),0,'an acknowledgment retry applies once');
   assert.deepEqual(await claim(),[],'recorded success ends retries');
  });

  await t.test('an in-flight final claim can finish and unused device attempts are not charged',async()=>{
   await db.exec('delete from app_private.push_outbox');
   await notice(102,"kind,summary|false,'changes','Your final fictional attempt'");
   await db.exec('update app_private.push_outbox set attempts=4');
   const [item]=await claim();
   assert.equal(item.attempt,5);
   assert.deepEqual(await claim(),[]);
   assert.equal(await admin<string|null>('select failed_at::text v from app_private.push_outbox'),null);
   const phoneId=item.subscriptions[0].id;
   const failures=()=>admin<number>('select failures v from app_private.push_subscriptions where id=$1',[phoneId]);
   const before=await failures();
   assert.equal(await report([{id:item.id,attempt:item.attempt,expired:true}]),1);
   assert.equal(await failures(),before);
   assert.ok(await admin<string>('select failed_at::text v from app_private.push_outbox'));
  });

  await t.test('database cleanup can purge an old unsent item without claiming or sending',async()=>{
   await db.exec('delete from app_private.push_outbox');
   await notice(102,"kind,summary|false,'changes','Your old fictional item'");
   await db.exec("update app_private.push_outbox set created_at=now()-interval '9 days'");
   await denied(()=>call('select app_private.push_purge_expired() v',[],'service_role'));
   assert.equal(await admin<number>('select app_private.push_purge_expired() v'),1);
   assert.equal(await admin<number>('select count(*)::int v from app_private.push_outbox'),0);
  });

  await t.test('notification rows never block merging a duplicate member',async()=>{
   await link(103,'create');
   const blockers=await admin<string[]>('select app_private.merge_blockers($1::uuid) v',[mid(103)]);
   for(const table of ['member_notification_settings','push_subscriptions','push_outbox','notification_audit','member_calendar_links'])
    assert.ok(!blockers.includes('app_private.'+table),table+' blocks a merge');
  });

  await t.test('the audit keeps operations only',async()=>{
   const cols=(await db.query<{column_name:string}>("select column_name from information_schema.columns where table_schema='app_private' and table_name='notification_audit' order by 1")).rows.map(r=>r.column_name);
   assert.deepEqual(cols,['at','id','member_id','operation']);
  });
 }finally{await db.close();}
});
