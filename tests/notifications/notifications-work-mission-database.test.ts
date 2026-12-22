import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const member=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const route='/modules/work-mission-prayer';
const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;

test('Work Mission calendar and reminders stay personal across the team cutover and rollback',async()=>{
 const db=new PGlite();
 const one=async<T>(sql:string,args:unknown[]=[]) => (await db.query<{v:T}>(sql,args)).rows[0].v;
 const j=(value:unknown)=>JSON.stringify(value);
 const token='a'.repeat(64);
 type Event={uid:string;title:string;route:string;location:null};
 type Queued={reference:string;title:string;detail:string;url:string};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&!skip.test(f)).sort();
  for(const file of ['supabase/tests/bootstrap.sql',...migrations.map(f=>'supabase/migrations/'+f),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(file,'utf8'));}
   catch(error){throw Error(file+': '+(error as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at)
   select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mission-'||n||'@example.invalid',now()-interval '1 day'
   from generate_series(101,102)n;
   insert into app_private.account_links(member_id,auth_user_id,username)
   select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
          ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mission_'||n
   from generate_series(101,102)n;
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
  `);
  await db.query('insert into app_private.member_calendar_links(member_id,token) values($1,$2)',[member(101),token]);
  await db.query(`insert into app_private.push_subscriptions(member_id,endpoint,p256dh,auth)
   values($1,'https://fcm.googleapis.com/fcm/send/fictional-mission',$2,$3)`,[member(101),'B'+'a'.repeat(86),'c'.repeat(22)]);
  const legacy=await one<string>(`insert into mpg_private.series(module_id,name,enabled,timezone)
   select id,'Fictional legacy series',true,'America/Los_Angeles' from app_private.app_modules
   where module_key='work-mission-prayer' returning id v`);
  await assert.rejects(db.transaction(async tx=>{
   await tx.exec('set local role authenticated');
   await tx.query('select * from mpg_private.host_delivery_dates');
  }),{code:'42501'});
  const date=(series:string,host:number,offset=1)=>one<string>(`insert into mpg_private.occurrences
   (series_id,original_date,local_date,timezone,starts_at,ends_at,kind,host_id,event_label)
   select $1,d,d,'America/Los_Angeles',(d+time '07:00') at time zone 'America/Los_Angeles',
    (d+time '08:00') at time zone 'America/Los_Angeles','gathering',$2,'Fictional private detail'
   from (select (now() at time zone 'America/Los_Angeles')::date+$3::integer d) tomorrow returning id v`,[series,member(host),offset]);
  const evening=await one<string>(`select (((now() at time zone 'America/Los_Angeles')::date+time '18:15')
   at time zone 'America/Los_Angeles')::text v`);
  const feed=()=>one<Event[]>('select app_private.calendar_feed($1) v',[token]);
  const stage=()=>one<number>('select app_private.push_queue_reminders($1) v',[evening]);
  const queued=async()=>(await db.query<Queued>("select reference,title,detail,url from app_private.push_outbox where member_id=$1 and reference like 'reminder:prayer:%' order by url",[member(101)])).rows;
  const current=(ref:string)=>one<boolean>('select app_private.push_reminder_current($1,$2,$3) v',[member(101),ref,evening]);
  const cutover=(enabled:boolean)=>db.query('select mpg_private.configure_work_mission_teams($1,$2)',[legacy,enabled]);

  const old=await date(legacy,101);
  assert.deepEqual((await feed()).map(x=>[x.uid,x.title,x.route]),[['p-'+old,'Host morning prayer',route]]);
  assert.equal(await stage(),1);
  const [oldReminder]=await queued();
  assert.equal(oldReminder.url,route);
  assert.equal(await current(oldReminder.reference),true);

  await cutover(true);
  const brothers=await one<string>("select id v from mpg_private.series where team_key='brothers'");
  const sisters=await one<string>("select id v from mpg_private.series where team_key='sisters'");
  const b=await date(brothers,101),s=await date(sisters,101);
  const other=await date(sisters,102,2);
  const items=(await feed()).sort((a,b)=>a.route.localeCompare(b.route));
  assert.deepEqual(items.map(x=>[x.uid,x.title,x.route,x.location]),[
   ['p-'+b,'Host morning prayer · Brothers',route+'?team=brothers',null],
   ['p-'+s,'Host morning prayer · Sisters',route+'?team=sisters',null],
  ]);
  assert.ok(!j(items).includes(other));
  assert.doesNotMatch(j(items),/zoom|Fictional private detail/);
  assert.equal(await current(oldReminder.reference),false,'a queued legacy reminder becomes stale at cutover');
  assert.equal(await stage(),2);
  assert.equal(await stage(),0,'queueing again is idempotent');
  const modern=(await queued()).filter(x=>x.url!==route);
  assert.deepEqual(modern.map(x=>x.url),[route+'?team=brothers',route+'?team=sisters']);
  assert.match(modern[0].detail,/Brothers/);
  assert.match(modern[1].detail,/Sisters/);
  assert.equal(await current(modern[1].reference.replace(/:sisters$/,'')),false,'a pre-upgrade generic team reminder cannot be sent');
  assert.doesNotMatch(j(modern),/zoom|Fictional private detail/);

  // Even an accidentally reopened legacy row must stay out of a split projection.
  await db.query('update mpg_private.series set enabled=true where id=$1',[legacy]);
  assert.ok(!(await feed()).some(x=>x.uid==='p-'+old));
  assert.equal(await current(oldReminder.reference),false);
  await db.query('update mpg_private.series set enabled=false where id=$1',[legacy]);

  await db.query("update mpg_private.occurrences set kind='cancelled',host_id=null where id=$1",[s]);
  assert.equal(await current(modern[1].reference),false);
  assert.ok(!(await feed()).some(x=>x.uid==='p-'+s));
  await db.query("update mpg_private.occurrences set kind='gathering',host_id=$1 where id=$2",[member(101),s]);

  await db.query('update mpg_private.series set enabled=false where id=$1',[sisters]);
  assert.equal(await current(modern[1].reference),false);
  assert.ok(!(await feed()).some(x=>x.uid==='p-'+s));
  await cutover(false);
  assert.deepEqual((await feed()).map(x=>x.uid),['p-'+old]);
  assert.equal(await current(modern[0].reference),false);
  assert.equal(await current(oldReminder.reference),true);
 }finally{await db.close();}
});
