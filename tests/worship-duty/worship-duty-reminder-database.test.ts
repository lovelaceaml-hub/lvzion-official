import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// The evening-before duty reminder on the real migrations, with fictional people. Nothing is sent anywhere.
const id=(prefix:string,n:number)=>prefix+String(n).padStart(12,'0');
const member=(n:number)=>id('44444444-4444-4444-8444-',n);
const moduleId=id('eeeeeeee-eeee-4eee-8eee-',1),service=id('dddddddd-dddd-4ddd-8ddd-',1),later=id('dddddddd-dddd-4ddd-8ddd-',2);
const DAY=`(now() at time zone 'America/Los_Angeles')::date`;
const at=(day:number,time:string)=>`((${DAY}+${day})::timestamp+time '${time}') at time zone 'America/Los_Angeles'`;

test('A duty reminder names the role, service and place only when switched on, once, for the member it belongs to',async t=>{
 const db=new PGlite();
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  const activity=(n:number,duty:string,title:string,svc=service,day=1)=>`insert into app_private.module_activities(module_id,recipient_member_id,title,context,begins_at,ends_at,external_reference)
   values('${moduleId}','${member(n)}','${title}','Sabbath Day · Morning',${at(day,'09:00')},${at(day,'11:00')},'${svc}:${duty}:${member(n)}');`;
  // 101 Usher #1, 102 no phone, 103 Reminders off, 104 Guidance Teacher, 105 a phone but no linked account.
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,104) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,104) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.worship_services(id,worship_type,period,begins_at,ends_at,status) values
    ('${service}','Sabbath Day','Morning',${at(1,'09:00')},${at(1,'11:00')},'published'),('${later}','Third Day','Evening',${at(2,'09:00')},${at(2,'11:00')},'published');
   -- Who may hold a duty has its own tests; here the holders are given.
   alter table app_private.worship_assignments disable trigger user;
   insert into app_private.worship_assignments(service_id,duty_id,member_id) values('${service}','usher_1','${member(101)}'),('${service}','usher_2','${member(102)}'),
    ('${service}','lobby_1','${member(103)}'),('${service}','teacher_small_1','${member(104)}'),('${service}','lobby_2','${member(105)}'),('${later}','usher_1','${member(101)}');
   ${activity(101,'usher_1','Usher #1')}${activity(102,'usher_2','Usher #2')}${activity(103,'lobby_1','Lobby Desk #1')}
   ${activity(104,'teacher_small_1','Small Sanctuary #1')}${activity(105,'lobby_2','Lobby Desk #2')}${activity(101,'usher_1','Usher #1',later,2)}
   insert into app_private.push_subscriptions(member_id,endpoint,p256dh,auth,device_label) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,'https://fcm.googleapis.com/fcm/send/test-'||n,'B'||repeat('a',86),repeat('c',22),'Test phone' from unnest(array[101,103,104,105]) n;
   insert into app_private.member_notification_settings(member_id,reminders) values('${member(103)}',false);
  `);
  const one=async<T>(sql:string)=>(await db.query<{v:T}>(sql)).rows[0]?.v;
  const queue=(time='18:00',day=0)=>one<number>(`select app_private.push_queue_reminders(${at(day,time)}) v`);
  const lines=async()=>Object.fromEntries((await db.query<{m:string;detail:string}>('select right(member_id::text,3) m,detail from app_private.push_outbox order by 1')).rows.map(r=>[r.m,r.detail]));
  const clear=()=>db.exec('delete from app_private.push_outbox');
  const turn=(on:boolean)=>db.exec(`update app_private.worship_settings set duty_reminder_place=${on}`);

  await t.test('the switch starts off and the wording is what it was',async()=>{
   assert.equal(await one<boolean>('select duty_reminder_place v from app_private.worship_settings'),false);
   assert.equal(await queue('17:59'),0,'not before 6 PM');
   await queue();
   assert.deepEqual(await lines(),{101:'Tomorrow 9:00 AM: Usher #1',104:'Tomorrow 9:00 AM: Small Sanctuary #1'},'no phone, Reminders off and no account get nothing');
  });
  await t.test('turning it on the same evening never sends a second reminder',async()=>{
   await turn(true);
   assert.equal(await queue('18:05'),0);
   assert.equal(Object.keys(await lines()).length,2);
  });
  await t.test('on: role, time, service and place, for tomorrow only',async()=>{
   await clear();
   assert.equal(await queue(),2);
   assert.deepEqual(await lines(),{101:'Tomorrow 9:00 AM: Usher #1, Sabbath Day Morning, Main Sanctuary',
    104:'Tomorrow 9:00 AM: Guidance Teacher, Small Sanctuary #1, Sabbath Day Morning'});
   assert.equal(await queue('18:05'),0,'once');
   assert.equal(await one<string>(`select body v from app_private.push_outbox where member_id='${member(101)}'`),'You have something tomorrow in Worship Duty.','Show details off keeps the generic line');
  });
  await t.test('the place comes from the service, and a handed-over duty is not named',async()=>{
   await clear();
   await db.exec(`update app_private.church_services set place='Small Sanctuary' where id=(select church_service_id from app_private.worship_services where id='${service}');
    update app_private.worship_assignments set member_id='${member(102)}' where service_id='${service}' and duty_id='teacher_small_1'`);
   assert.equal(await one<string|null>(`select app_private.worship_reminder_line('${member(104)}','${service}:teacher_small_1:${member(104)}') v`),null);
   await queue();
   assert.equal((await lines())[101],'Tomorrow 9:00 AM: Usher #1, Sabbath Day Morning, Small Sanctuary');
  });
  await t.test('an item with another kind of reference keeps its title, and browser roles cannot call the helper',async()=>{
   for(const ref of ["'other'",'null',"'not-a-uuid:usher_1:x'"])assert.equal(await one<string|null>(`select app_private.worship_reminder_line('${member(101)}',${ref}) v`),null);
   for(const role of ['anon','authenticated','service_role'])
    assert.equal(await one<boolean>(`select has_function_privilege('${role}','app_private.worship_reminder_line(uuid,text)','execute') v`),false,role);
  });
 }finally{await db.close();}
});
