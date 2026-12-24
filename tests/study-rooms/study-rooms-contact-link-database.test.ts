import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
// The contact link on a room booking (20261226040000) and room use numbers (20261226030000), with the real Contacts
// tables. Fictional people only, in a disposable embedded database.
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const pilot='20261014224708_contacts_private_owner_pilot_v1.sql',STUDY='91000000-0000-4000-8000-000000000001';
const OWNER=1,BOOKER=2,MANAGER=3,OTHER=4;
const member=(n:number)=>id(100+n),auth=(n:number)=>id(200+n),session=(n:number)=>id(300+n),contact=(n:number)=>id(500+n);
const room=(n:number)=>'92000000-0000-4000-8000-'+String(n).padStart(12,'0');
type Row={id:string;mine:boolean;detail?:string;contact?:{id:string;name:string}};

const groupRule='20261226020000_study_rooms_group_to_reserve.sql';

// The group rule is held for a decision, so the contact link must work without it, on top of it and when it comes later.
for(const order of ['without the group rule','after the group rule','before the group rule'] as const)test(`${order}: a contact link is checked, private to the booker and never opens booking; room use is counts for managers`,async t=>{
 const db=new PGlite();
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!==pilot&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  const run=async(path:string)=>{try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}};
  for(const p of ['supabase/tests/bootstrap.sql',...all.filter(p=>p<pilot).map(p=>'supabase/migrations/'+p)])await run(p);
  for(const n of [OWNER,BOOKER,MANAGER,OTHER]){
   await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[auth(n),`fake-${n}@example.invalid`]);
   await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session(n),auth(n)]);
   await db.query("insert into public.members(id,display_name,status) values($1,$2,'intake')",[member(n),'Fictional Person '+n]);
   await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',[member(n),auth(n),'fake_'+n]);
  }
  await db.query('insert into app_private.bootstrap_receipts(auth_user_id) values($1)',[auth(OWNER)]);
  await db.query("insert into app_private.role_assignments(member_id,role_key,appointed_by) values($1,'member_administrator',$1)",[member(OWNER)]);
  await run('supabase/migrations/'+pilot);
  const before=async()=>(await db.query<{n:string;d:string}>(`select oid::regprocedure::text n,md5(prosrc)||coalesce(proacl::text,'') d from pg_proc where proname in ('study_room_command','study_room_schedule') order by 1`)).rows;
  let earlier:unknown=null;
  for(const p of all.filter(p=>p>pilot)){
   if(p.startsWith('20261226030000'))earlier=await before();
   if(p!==groupRule||order==='after the group rule')await run('supabase/migrations/'+p);
  }
  if(order==='before the group rule')await run('supabase/migrations/'+groupRule);
  const grouped=order!=='without the group rule';
  await db.query("insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_by,granted_at) values($1,$2,'manager','Fictional manager',$3,now())",[member(MANAGER),STUDY,member(OWNER)]);
  for(const [n,owner,name] of [[1,BOOKER,'Fictional Andrea'],[2,BOOKER,'Fictional Bruno'],[3,OTHER,'Fictional Celia'],[4,BOOKER,'Fictional Dora']] as const)
   await db.query('insert into contacts_private.records(id,owner_member_id,display_name,phone) values($1,$2,$3,$4)',[contact(n),member(owner),name,'702-555-010'+n]);
  await db.query("update contacts_private.records set lifecycle='closed',archived_at=clock_timestamp() where id=$1",[contact(4)]);
  // Celia is shared with the booker. Shared is not owned.
  await db.query('insert into contacts_private.shares(contact_id,member_id,granted_by) values($1,$2,$3)',[contact(3),member(BOOKER),member(OTHER)]);
  await db.exec("update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';delete from app_private.study_service_blocks;update app_private.study_booking_activation set bookings_open=true,first_book_day=null,old_last_day=null where id");
  const day=(n:number)=>db.query<{d:string}>("select ((now() at time zone 'America/Los_Angeles')::date+$1::integer)::text d",[n]).then(r=>r.rows[0].d);
  const tomorrow=await day(1);
  const admin=()=>db.exec('reset role');
  const as=async(n:number)=>{await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[auth(n),JSON.stringify({sub:auth(n),session_id:session(n)})]);await db.exec('set role authenticated');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  let request=1000;
  const send=(body:object,requestId=id(++request))=>one<{bookingId:string}>('select public.study_room_command($1::jsonb) v',[JSON.stringify({requestId,...body})]);
  const book=(n:number,start:number,extra:object={},rid?:string)=>send({action:'reserve',resourceIds:[room(n)],day:tomorrow,start,end:start+60,purpose:'contact',detail:'typed',...extra},rid);
  const rows=async()=>(await one<{bookings:Row[]}>('select public.study_room_schedule($1::date) v',[tomorrow])).bookings;
  const refused=(fn:()=>Promise<unknown>,message:string|RegExp,code='22023')=>assert.rejects(fn,(e:unknown)=>{const x=e as {code?:string;message:string};assert.equal(x.code,code,x.message);assert.match(x.message,typeof message==='string'?RegExp(message):message);return true;});
  const links=async()=>{await admin();return (await db.query<{b:string;c:string}>('select booking_id b,contact_id c from app_private.study_booking_contacts order by linked_at')).rows;};

  await t.test('a contact does not open booking before the switch dates',async()=>{
   await as(BOOKER);
   await refused(()=>book(1,900,{contactId:contact(1)}),'Booking here has not opened yet');
   assert.deepEqual(await links(),[]);
   assert.equal(await one('select app_private.study_switch_ready() v'),false);
   // Only this disposable database opens, to test the rest.
   await db.query('update app_private.study_booking_activation set first_book_day=$1::date-1,old_last_day=$1::date-2 where id',[tomorrow]);
  });

  await t.test('the group rule decides who may reserve, with or without a contact',async()=>{
   await as(BOOKER);
   if(grouped)for(const extra of [{},{contactId:contact(1)}])await refused(()=>book(1,900,extra),'A group is needed to reserve','42501');
   assert.equal((await one<{canReserve?:boolean}>('select public.study_room_schedule($1::date) v',[tomorrow])).canReserve,grouped?false:undefined);
   await admin();
   await db.query("insert into public.age_categories(id,name) values($1,'Fictional Category')",[id(900)]);
   await db.query("insert into public.church_groups(id,age_category_id,name) values($1,$2,'Fictional Group')",[id(901),id(900)]);
   await db.query("insert into public.member_placements(member_id,group_id,started_at) values($1,$2,now()-interval '1 day')",[member(BOOKER),id(901)]);
   await db.query("update public.members set status='active' where id=$1",[member(BOOKER)]);
  });

  let booking='';
  await t.test('the form offers only the open contacts the member owns',async()=>{
   await as(BOOKER);assert.deepEqual(await one('select public.study_room_contacts() v'),[{id:contact(1),name:'Fictional Andrea'},{id:contact(2),name:'Fictional Bruno'}]);
   await as(MANAGER);assert.deepEqual(await one('select public.study_room_contacts() v'),[]);
   await admin();await db.exec("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','{}',false);set role anon");
   await refused(()=>one('select public.study_room_contacts() v'),/permission/,'42501');
  });

  await t.test('only an own contact can be linked, and the refusal never says whether another exists',async()=>{
   await as(BOOKER);
   for(const n of [3,99])await refused(()=>book(1,900,{contactId:contact(n)}),'^Choose one of your own contacts$');
   await refused(()=>book(1,900,{contactId:contact(1),purpose:'other'}),'Invalid contact');
   await refused(()=>send({action:'note',bookingId:id(1),note:'x',contactId:contact(1)}),'Invalid contact');
   const rid=id(++request);
   booking=(await book(1,900,{contactId:contact(1),detail:'Fictional Andrea'},rid)).bookingId;
   assert.equal((await book(1,900,{contactId:contact(1),detail:'Fictional Andrea'},rid)).bookingId,booking,'a repeated tap saves once');
   await book(1,900,{contactId:contact(2),detail:'Fictional Andrea'},rid);
   assert.deepEqual(await links(),[{b:booking,c:contact(1)}]);
  });

  await t.test('only the booker ever sees the contact',async()=>{
   await as(BOOKER);
   assert.deepEqual((await rows()).find(b=>b.id===booking)?.contact,{id:contact(1),name:'Fictional Andrea'});
   for(const n of [MANAGER,OTHER,OWNER]){
    await as(n);const seen=JSON.stringify([await rows(),n===OTHER?null:await one("select public.study_room_history($1::date,$1::date,0,true) v",[tomorrow])]);
    assert.doesNotMatch(seen,/Andrea|"contact":/);assert.ok(!seen.includes(contact(1)));
   }
   await as(MANAGER);assert.equal((await rows()).find(b=>b.id===booking)?.detail,'Private contact');
   await admin();
   await db.query("update app_private.study_bookings set book_day=book_day-1 where id=$1",[booking]);
   for(const read of ['public.study_rooms_feed()','public.study_rooms_tv_today()'])assert.doesNotMatch(JSON.stringify(await one(`select ${read} v`)),/Andrea|Private contact|contact/i);
   await db.query("update app_private.study_bookings set book_day=book_day+1 where id=$1",[booking]);
   // Nothing else kept the name: activities, receipts, history, audit, notices and queued notifications.
   for(const table of ['study_bookings','study_request_receipts','study_change_history','study_audit','study_notices','module_activities','audit_events','push_outbox'])
    assert.equal(await one(`select count(*)::integer v from app_private.${table} x where x::text like '%Andrea%'`),0,table);
   await as(BOOKER);await refused(()=>one('select count(*) v from app_private.study_booking_contacts'),/permission/,'42501');
  });

  const version=()=>admin().then(()=>one<number>('select version v from app_private.study_bookings where id=$1',[booking]));
  const move=async(who:number,extra:object)=>{const expectedVersion=await version();await as(who);return send({action:'reschedule',bookingId:booking,expectedVersion,reason:'Fictional change',resourceIds:[room(1)],day:tomorrow,start:960,end:1020,purpose:'contact',detail:'Private contact',...extra});};
  await t.test('changing a booking keeps, swaps or drops the link',async()=>{
   await refused(()=>move(MANAGER,{contactId:contact(1)}),'Choose one of your own contacts');
   await move(MANAGER,{});assert.equal((await links()).length,1,'a manager moving it leaves the link');
   const mine=async()=>{await as(BOOKER);return (await rows()).find(b=>b.id===booking)!;};
   await move(MANAGER,{detail:'Typed by a manager'});assert.equal((await links()).length,1);
   assert.deepEqual([(await mine()).contact?.name,(await mine()).detail],['Fictional Andrea','Typed by a manager'],'the booker sees both');
   await move(MANAGER,{purpose:'other',detail:'Set by a manager'});assert.equal((await links()).length,1,'a manager never removes the link');
   assert.equal((await mine()).contact,undefined,'but it shows only on a Contact booking');
   await move(MANAGER,{});assert.equal((await mine()).contact?.name,'Fictional Andrea');
   await move(BOOKER,{contactId:contact(2),start:1020,end:1080});assert.equal((await links())[0].c,contact(2));
   await move(BOOKER,{detail:'Typed name'});assert.deepEqual(await links(),[],'a typed name replaces the link');
   await move(BOOKER,{contactId:contact(1),start:1020,end:1080});await move(BOOKER,{purpose:'other',detail:'Private contact'});assert.deepEqual(await links(),[],'another purpose drops it');
   await move(BOOKER,{contactId:contact(1),start:1020,end:1080});
  });

  await t.test('the name goes when Contacts is closed to the member, and the link after 56 days',async()=>{
   await admin();await db.exec("update app_private.app_modules set status='paused' where module_key='contacts'");
   await as(BOOKER);assert.equal((await rows()).find(b=>b.id===booking)?.contact,undefined);assert.deepEqual(await one('select public.study_room_contacts() v'),[]);
   await admin();await db.exec("update app_private.app_modules set status='approved' where module_key='contacts'");
   assert.equal((await links()).length,1);
   await db.query("update app_private.study_bookings set book_day=book_day-60 where id=$1",[booking]);
   await as(BOOKER);await send({action:'notice_seen',noticeId:id(1)});assert.deepEqual(await links(),[]);
  });

  await t.test('room use is counts for managers only',async()=>{
   await db.exec('delete from app_private.study_slots;alter table app_private.study_bookings disable trigger user');
   const add=async(n:number,ago:number,start:number,end:number,state='confirmed',cancelledBy:number|null=null,purpose='contact')=>{
    const b=id(++request);
    await db.query(`insert into app_private.study_bookings(id,resource_id,member_id,book_day,start_min,end_min,purpose,private_detail,state,cancelled_at,cancelled_by) values($1,$2,$3,(now() at time zone 'America/Los_Angeles')::date-$4::integer,$5,$6,$9,'Fictional Secret',$7,case when $7='cancelled' then now() end,$8)`,[b,room(n),member(BOOKER),ago,start,end,state,cancelledBy===null?null:member(cancelledBy),purpose]);
    await db.query("insert into app_private.study_booking_resources(booking_id,resource_id,kind) values($1,$2,'room') on conflict do nothing",[b,room(n)]);
    if(state==='cancelled')await db.query("insert into app_private.study_audit(actor_id,booking_id,action,reason) values($1,$2,'cancel','Fictional')",[member(cancelledBy!),b]);
    return b;
   };
   await add(1,1,600,720);await add(1,8,600,630);const bumped=await add(2,2,900,960);
   await add(1,3,600,660,'cancelled',BOOKER);await add(1,3,660,720,'cancelled',MANAGER);await add(1,1,1200,1260,'confirmed',null,'hold');
   await add(3,40,600,660);await add(3,0,600,660);
   await db.query("insert into app_private.study_audit(actor_id,booking_id,action,reason) values($1,$2,'takeover.moved','Priority booking')",[member(OTHER),bumped]);
   type Use={bookings:number;minutes:number;cancelled:number;released:number;bumped:number;days:number[];hours:number[];rooms:{name:string;bookings:number;minutes:number}[]};
   const use=(w:number)=>one<Use>('select public.study_room_use($1) v',[w]);
   await as(BOOKER);await refused(()=>use(4),'Reservation manager required','42501');
   await as(MANAGER);await refused(()=>use(5),'Choose 4, 8 or 12 weeks');
   const u=await use(4);
   assert.deepEqual([u.bookings,u.minutes,u.cancelled,u.released,u.bumped],[3,210,1,1,1]);
   assert.equal(u.days.reduce((a,b)=>a+b),210);assert.equal(u.hours.length,13);assert.deepEqual([u.hours[0],u.hours[1],u.hours[5]],[90,60,60]);
   assert.deepEqual(u.rooms[0],{name:u.rooms[0].name,bookings:2,minutes:150});assert.equal(u.rooms[2].bookings,0);
   assert.equal((await use(8)).bookings,4);
   assert.doesNotMatch(JSON.stringify(u),/Fictional|[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  await t.test('the undo scripts bring the earlier functions back exactly',async()=>{
   await admin();
   await run('scripts/rollback/study-rooms-contact-link.sql');await run('scripts/rollback/study-rooms-use.sql');
   if(order==='before the group rule')await run('scripts/rollback/study-rooms-group-to-reserve.sql');
   assert.deepEqual(await before(),earlier);
  });
 }finally{await db.close();}
});
