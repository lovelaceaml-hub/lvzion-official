import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Our Group slices 4 and 5 (migrations 20261219054000_group_services_calendar, 20261219073000_group_all_day_events): attendance on the shared church services list
// (og-d04 a) and Going answers in the private calendar link (og-s01). Real migrations, fictional seed only.
// Never connects to any hosted service.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const P={ava:101,ben:102,cara:103,eira:105,isla:109};
type Hub={canManageServices:boolean;churchServices:{id:string;date:string;title:string}[];services:{id:string;date:string;title:string;fromChurchList:boolean}[]};
type Feed={uid:string;title:string;location:string|null;app:string;startsAt:string;endsAt:string;allDay?:boolean}[];

test('Our Group: church services list for attendance and Going events in the calendar link',async()=>{
 const db=new PGlite();
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const read=(as:number)=>{actor=as;return call<Hub>('select public.group_hub_workspace(null) v');};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean;id:string;version?:number}>('select public.group_hub_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const denied=async(fn:()=>Promise<unknown>,code='42501')=>{await assert.rejects(fn(),(e:unknown)=>(e as {code?:string}).code===code,'expected '+code);};
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'svc-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'svc_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);
  const day=(await db.query<{d:string}>("select to_char(app_private.gg_today(),'YYYY-MM-DD') d")).rows[0].d;
  const shift=(n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
  // Fictional church services on the shared list: one in range, one cancelled, one too far ahead.
  const near=randomUUID(),gone=randomUUID(),far=randomUUID();
  await db.query(`insert into app_private.church_services(id,kind,label,starts_at,ends_at,status) values
   ($1,'Sabbath','Morning',($4::date+time '09:00') at time zone 'America/Los_Angeles',($4::date+time '11:00') at time zone 'America/Los_Angeles','scheduled'),
   ($2,'Sabbath','Evening',($4::date+time '19:00') at time zone 'America/Los_Angeles',($4::date+time '21:00') at time zone 'America/Los_Angeles','cancelled'),
   ($3,'Third Day','Evening',($5::date+time '20:00') at time zone 'America/Los_Angeles',($5::date+time '21:00') at time zone 'America/Los_Angeles','scheduled')`,
   [near,gone,far,shift(2),shift(40)]);

  // og-d04: the group leader picks from the shared list; others never see it.
  let h=await read(P.isla);
  assert.deepEqual(h.churchServices.map(c=>[c.id,c.date,c.title]),[[near,shift(2),'Sabbath Morning']],'scheduled services two weeks either side only');
  assert.deepEqual((await read(P.ben)).churchServices,[],'members do not get the pick list');
  await denied(()=>cmd(P.ava,{op:'service.create',groupId:groupA,churchServiceId:near}));
  await denied(()=>cmd(P.isla,{op:'service.create',groupId:groupA,churchServiceId:gone}));
  await denied(()=>cmd(P.isla,{op:'service.create',groupId:groupA,churchServiceId:near,title:'x'}),'22023');
  const sv=await cmd(P.isla,{op:'service.create',groupId:groupA,churchServiceId:near});assert.ok(sv.ok);
  await denied(()=>cmd(P.isla,{op:'service.create',groupId:groupA,churchServiceId:near}),'40001');
  h=await read(P.isla);
  assert.deepEqual(h.services.map(s=>[s.id,s.date,s.title,s.fromChurchList]),[[sv.id,shift(2),'Sabbath Morning',true]]);
  assert.deepEqual(h.churchServices,[],'an opened service leaves the pick list');
  const own=await cmd(P.isla,{op:'service.create',groupId:groupA,date:day,title:'Fictional group gathering'});
  assert.equal((await read(P.isla)).services.find(s=>s.id===own.id)?.fromChurchList,false,'group gatherings stay typed by hand');
  // Another group's leader opens the same church service for their own group.
  const other=await cmd(P.cara,{op:'service.create',groupId:groupB,churchServiceId:near});assert.ok(other.ok);

  // The opened session follows the shared list: a new time or date is copied over, a cancellation cancels it.
  await db.query("update app_private.church_services set starts_at=starts_at+interval '1 day',ends_at=ends_at+interval '1 day',label='Afternoon' where id=$1",[near]);
  assert.deepEqual((await read(P.isla)).services.filter(s=>s.fromChurchList).map(s=>[s.date,s.title]),[[shift(3),'Sabbath Afternoon']]);
  await db.query("update app_private.church_services set status='cancelled' where id=$1",[near]);
  assert.deepEqual((await read(P.isla)).services.filter(s=>s.fromChurchList),[],'a cancelled church service cancels the session');
  assert.deepEqual((await read(P.cara)).services.filter(s=>s.fromChurchList),[],'for every group that opened it');

  // og-s01: Going answers reach the private calendar link with title, place and time only.
  const token='a'.repeat(64);
  await db.query('insert into app_private.member_calendar_links(member_id,token) values($1,$2)',[mid(P.ben),token]);
  const feed=async()=>((await db.query<{v:Feed}>('select app_private.calendar_feed($1) v',[token])).rows[0].v).filter(i=>i.app==='Our Group');
  const e1=await cmd(P.isla,{op:'event.save',eventId:null,expectedVersion:null,groupId:groupA,unitId:null,kind:'preaching',title:'Fictional outing',
   date:shift(3),startTime:'10:00',endTime:'12:00',place:'Fictional Park',details:'Fictional private details'});
  const e2=await cmd(P.isla,{op:'event.save',eventId:null,expectedVersion:null,groupId:groupA,unitId:null,kind:'fellowship',title:'Fictional picnic',
   date:shift(4),startTime:null,endTime:null,place:null,details:null});
  assert.deepEqual(await feed(),[],'nothing until the member answers Going');
  await cmd(P.ben,{op:'rsvp',eventId:e1.id,answer:'going'});
  await cmd(P.ben,{op:'rsvp',eventId:e2.id,answer:'maybe'});
  await cmd(P.eira,{op:'rsvp',eventId:e1.id,answer:'going'});
  let f=await feed();
  assert.equal(f.length,1);
  assert.equal(f[0].title,'Fictional outing');assert.equal(f[0].location,'Fictional Park');
  assert.equal(Date.parse(f[0].endsAt)-Date.parse(f[0].startsAt),2*3600e3);
  assert.ok(!JSON.stringify(f).includes('private details')&&!JSON.stringify(f).includes('Eira'),'no details and nobody else');
  await cmd(P.ben,{op:'rsvp',eventId:e2.id,answer:'going'});
  // An event with no start time is an all-day item (slice 5, 20261219073000): Las Vegas midnight to midnight.
  f=await feed();
  assert.deepEqual(f.map(i=>[i.title,Boolean(i.allDay)]),[['Fictional outing',false],['Fictional picnic',true]]);
  const picnic=f.find(i=>i.title==='Fictional picnic')!;
  // Midnight to the next midnight in Las Vegas (23 or 25 hours on a clock-change day).
  const vegas=(iso:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
  assert.equal(vegas(picnic.startsAt),shift(4)+', 00:00');
  assert.equal(vegas(picnic.endsAt),shift(5)+', 00:00');
  // Moves are written the way the member command writes them: the new placement starts at clock_timestamp(), later
  // than the transaction's now(). A move between units of the same group keeps group events.
  const move=async(group:string,unit:string|null)=>db.exec(`begin;
   update public.member_placements set ended_at=clock_timestamp() where member_id='${mid(P.ben)}' and ended_at is null;
   insert into public.member_placements(member_id,group_id,unit_id,started_at) values('${mid(P.ben)}','${group}',${unit?`'${unit}'`:'null'},clock_timestamp());
   commit;`);
  await move(groupA,'33333333-3333-4333-8333-000000000001');
  assert.deepEqual((await feed()).map(i=>i.title),['Fictional outing','Fictional picnic'],'a move within the group keeps the group\'s events');
  await move(groupB,null);
  assert.deepEqual(await feed(),[],'moved to another group: the old group\'s event leaves the calendar');
  await move(groupA,null);
  assert.deepEqual((await feed()).map(i=>i.title),['Fictional outing','Fictional picnic'],'back in the group: they return');
  // Moving the event moves it in the calendar; answering No or cancelling removes it.
  const moved=await cmd(P.isla,{op:'event.save',eventId:e1.id,expectedVersion:1,groupId:groupA,unitId:null,kind:'preaching',title:'Fictional outing moved',
   date:shift(5),startTime:'14:00',endTime:null,place:null,details:null});
  f=await feed();
  const m=f.find(i=>i.title==='Fictional outing moved')!;
  assert.equal(m.location,null);assert.equal(Date.parse(m.endsAt)-Date.parse(m.startsAt),3600e3,'a start with no end shows one hour');
  await cmd(P.ben,{op:'rsvp',eventId:e2.id,answer:'no'});
  assert.deepEqual((await feed()).map(i=>i.title),['Fictional outing moved'],'answering No removes nothing else');
  await cmd(P.isla,{op:'event.cancel',eventId:e1.id,expectedVersion:moved.version});
  assert.deepEqual(await feed(),[],'a cancelled event leaves the calendar');
  await cmd(P.ben,{op:'rsvp',eventId:e2.id,answer:null});
  // Spring forward: 02:30 to 03:30 on the change day are one instant; answering Going still works.
  const dst=await cmd(P.isla,{op:'event.save',eventId:null,expectedVersion:null,groupId:groupA,unitId:null,kind:'meeting',title:'Fictional early meeting',
   date:shift(1),startTime:'09:00',endTime:'10:00',place:null,details:null});
  await db.query("update app_private.gg_events set starts_on='2027-03-14',start_time='02:30',end_time='03:30' where id=$1",[dst.id]);
  await cmd(P.ben,{op:'rsvp',eventId:dst.id,answer:'going'});
  const d=(await feed()).find(i=>i.title==='Fictional early meeting')!;
  assert.ok(Date.parse(d.endsAt)>Date.parse(d.startsAt),'a valid calendar row on the spring-forward day');
  await cmd(P.ben,{op:'rsvp',eventId:dst.id,answer:null});
  assert.deepEqual(await feed(),[]);
 }finally{await db.close();}
});
