import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {buildPayload,payloadParts,mapNames,namesIn,readBackup,type Person} from '../../scripts/worship-import/import-plan.ts';
import {compare,type LvzService} from '../../scripts/worship-import/side-by-side.ts';
import {backup,FAR,PAST,SOON} from '../fixtures/worship-import-backup.ts';
// The one-time import rehearsed end to end on made-up data in disposable embedded PostgreSQL: dry run, real run,
// a second run, the side by side check, and who may call the loader. No hosted project, no real names.
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
const user=(n:number)=>`99999999-9999-4999-8999-${String(n).padStart(12,'0')}`;
const session=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const moduleId='eeeeeeee-eeee-4eee-8eee-000000000001';
type Result={dryRun:boolean;counts:Record<string,number>;refused:{reason:string}[]};
const denied=async(fn:()=>Promise<unknown>,code:string)=>{await assert.rejects(fn,(e:{code?:string})=>{assert.equal(e.code,code,String(e));return true;});};

test('Worship Duty import: dry run, real run, second run and the side by side check on made-up data',async t=>{
 const db=new PGlite();
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,109) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,109) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('${moduleId}','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.bootstrap_receipts(auth_user_id) values('${user(104)}');
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
  `);
  const admin=()=>db.exec('reset role');
  const server=async()=>{await admin();await db.exec('set role service_role');};
  const one=async<T>(text:string,args:unknown[]=[])=>(await db.query<{v:T}>(text,args)).rows[0].v;
  const count=async(table:string)=>{await admin();return one<number>(`select count(*)::int v from app_private.${table}`);};
  await server();
  const people=(await one<{people:Person[]}>('select public.worship_import_people() v')).people;
  assert.equal(people.length,9);
  assert.deepEqual(people.find(p=>p.memberId===member(101))!.departments,['Usher Brothers']);
  const data=readBackup(backup());
  const {ids,problems}=mapNames(namesIn(data),people);
  assert.deepEqual(problems.map(p=>p.reason),['unknown'],'one made-up name has no member');
  // As the script does: one call for a dry run; setup, then services with their own dates' availability, then setlists.
  const load=async(dryRun:boolean)=>{
   await server();let total:Result|null=null;
   for(const part of payloadParts(buildPayload(data,ids,{dryRun}),2)){
    const r=await one<Result>('select public.worship_import_load($1::jsonb) v',[JSON.stringify(part)]);
    if(!total)total=r;else{for(const [k,v] of Object.entries(r.counts))(total.counts as Record<string,number>)[k]=((total.counts as Record<string,number>)[k]??0)+(v as number);total.refused.push(...r.refused);}
   }
   return total!;
  };

  await t.test('a dry run counts everything and leaves nothing behind but its record',async()=>{
   const r=await load(true);
   assert.equal(r.dryRun,true);
   assert.deepEqual({...r.counts},{servicesCreated:3,servicesFound:0,pastDuties:4,upcomingDuties:2,keptAsIs:0,unmatchedNames:1,refused:0,unknownNames:1,
    takes:3,defaults:1,pairs:1,manualOnly:1,weeklyAway:2,daysOff:2,serviceAvailability:2,setlists:1,departmentPlacements:0});
   for(const table of ['worship_services','worship_assignments','worship_qualifications','worship_setlists','worship_duty_defaults'])assert.equal(await count(table),0,table);
   assert.equal(await count('worship_import_runs'),1);
  });
  await t.test('the real run moves it; past duties are history even when today\'s rules would refuse them',async()=>{
   const r=await load(false);
   assert.equal(r.counts.pastDuties,4);assert.equal(r.counts.upcomingDuties,2);assert.deepEqual(r.refused,[]);
   assert.equal(await count('worship_services'),3);
   await admin();
   assert.equal(await one<number>(`select count(*)::int v from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id where s.begins_at<now() and a.member_id='${member(102)}'`),1,'Ben was never in the department, yet his past duty is kept');
   assert.equal(await one<number>(`select count(*)::int v from app_private.module_activities where recipient_member_id in ('${member(101)}','${member(103)}')`),2,'upcoming duties reach calendars');
   assert.equal(await one<string>(`select song_key v from app_private.worship_setlist_songs order by position limit 1`),'001');
   assert.equal(await one<number>(`select count(*)::int v from app_private.worship_setlist_songs`),2,'a repeated song counts once');
   assert.equal(await one<string>(`select status v from app_private.worship_services where (begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`),'published');
   assert.equal(await one<number>(`select version v from app_private.worship_services where (begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`),1,
    'placing upcoming duties moves the service version on, so an older Fill or edit is refused');
   assert.equal(await one<number>(`select version v from app_private.worship_services where (begins_at at time zone 'America/Los_Angeles')::date='${PAST}'`),0,'history only: no change');
   assert.equal(await count('church_services'),3,'every service joins the shared list');
   assert.equal(await one<boolean>(`select a.available v from app_private.worship_service_availability a join app_private.worship_services s on s.id=a.service_id where a.member_id='${member(101)}' and (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`),true,
    'away that day, but free for that one service, so the duty there still moved');
  });
  await t.test('a second run changes nothing and keeps what lvz.app changed since',async()=>{
   await admin();
   await db.exec(`set session_replication_role=replica;update app_private.worship_assignments a set member_id='${member(107)}' from app_private.worship_services s where s.id=a.service_id and a.duty_id='usher_2' and (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}';set session_replication_role=origin;`);
   const r=await load(false);
   assert.equal(r.counts.servicesCreated,0);assert.equal(r.counts.servicesFound,3);assert.equal(r.counts.pastDuties+r.counts.upcomingDuties,0);
   assert.equal(r.counts.keptAsIs,6);assert.equal(r.counts.takes+r.counts.setlists+r.counts.defaults,0);
   await admin();
   assert.equal(await one<string>(`select a.member_id::text v from app_private.worship_assignments a join app_private.worship_services s on s.id=a.service_id where a.duty_id='usher_2' and (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`),member(107));
  });
  await t.test('a rerun keeps an availability setting changed in lvz.app since',async()=>{
   await admin();
   const pick=`from app_private.worship_service_availability a join app_private.worship_services s on s.id=a.service_id where a.member_id='${member(101)}' and (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`;
   await db.exec(`update app_private.worship_service_availability a set available=false from app_private.worship_services s where s.id=a.service_id and a.member_id='${member(101)}' and (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`);
   const r=await load(false);assert.equal(r.counts.serviceAvailability,0);
   await admin();assert.equal(await one<boolean>(`select a.available v ${pick}`),false);
  });
  await t.test('a date exception for a day with no service in the backup reaches a service added in lvz.app later',async()=>{
   await admin();
   await db.exec(`insert into app_private.worship_services(worship_type,period,begins_at,ends_at,status) values('Sabbath Day','Afternoon',('${FAR} 15:00'::timestamp at time zone 'America/Los_Angeles'),('${FAR} 17:00'::timestamp at time zone 'America/Los_Angeles'),'published')`);
   assert.equal(await one<boolean>(`select a.available v from app_private.worship_service_availability a join app_private.worship_services s on s.id=a.service_id where a.member_id='${member(101)}' and s.period='Afternoon'`),false);
   assert.equal(await one<number>(`select count(*)::int v from app_private.worship_service_availability a join app_private.worship_services s on s.id=a.service_id where s.period='Afternoon'`),1,'only the member it belongs to');

   const ava=`select count(*)::int v from app_private.worship_service_availability a join app_private.worship_services s on s.id=a.service_id where a.member_id='${member(101)}' and s.period='Afternoon'`;
   const move=(days:number)=>db.exec(`update app_private.worship_services set begins_at=begins_at+interval '${days} days',ends_at=ends_at+interval '${days} days' where period='Afternoon'`);
   await move(1);assert.equal(await one<number>(ava),0,'moved off that day, the old day\'s exception goes');
   await move(-1);assert.equal(await one<boolean>(`select a.available v ${ava.slice(ava.indexOf('from'))}`),false,'moved back, it returns');
   await db.exec(`update app_private.worship_service_availability a set available=true from app_private.worship_services s where s.id=a.service_id and s.period='Afternoon'`);
   await move(1);assert.equal(await one<boolean>(`select a.available v ${ava.slice(ava.indexOf('from'))}`),true,'a setting changed in lvz.app since stays');
  });
  await t.test('a song list already partly recorded in lvz.app keeps its songs and gains the missing ones',async()=>{
   await admin();
   await db.exec(`delete from app_private.worship_setlist_songs where song_key='002'`);
   await db.exec(`insert into app_private.worship_setlist_songs(setlist_key,position,song_key) select setlist_key,9,'009' from app_private.worship_setlists limit 1`);
   const r=await load(false);assert.equal(r.counts.setlists,1);
   await admin();
   assert.deepEqual((await db.query<{k:string}>(`select song_key k from app_private.worship_setlist_songs order by position`)).rows.map(x=>x.k),['001','009','002']);
   assert.equal((await load(false)).counts.setlists,0,'a second run adds nothing');
  });
  await t.test('a time that does not exist or repeats in Las Vegas is refused and reported, never shifted',async()=>{
   await server();
   const svc=(date:string,time:string)=>({date,time,label:'Early Morning',worship:'Sabbath Day',duties:[]});
   const r=await one<Result>('select public.worship_import_load($1::jsonb) v',[JSON.stringify({dryRun:true,services:[svc('2027-03-14','02:30'),svc('2027-11-07','01:30')]})]);
   assert.deepEqual(r.refused.map(x=>x.reason),['time','time']);assert.equal(r.counts.servicesCreated,0);
  });
  await t.test('the side by side check finds the one change made in lvz.app and nothing else',async()=>{
   await server();
   const lvz=await one<{names:Record<string,string>;services:LvzService[]}>('select public.worship_import_compare($1::date,$2::date) v',[PAST,SOON]);
   const r=compare(data,lvz.services,ids,lvz.names,{from:PAST,to:SOON});

   assert.deepEqual(r.differences.map(d=>d.kind).sort(),['duty-different','duty-unknown','name-unmatched']);
   assert.ok(!JSON.stringify(r).includes('Example'));
  });
  await t.test('31-day schedule with four teacher places: zero differences after a non-overwriting retry', async () => {
   const range = {from:'2025-01-01', to:'2025-01-31'};
   const assignments = {
    'Small Sanctuary #1':'Ava Example',
    'Small Sanctuary #2':'Ben Example',
    'Main Sanctuary #1':'Cara Example',
    'Main Sanctuary #2':'Devin Example',
    'Usher #1':'Gina Example',
   };
   const dates = ['2025-01-04','2025-01-11','2025-01-18','2025-01-25'];
   const fixtures = readBackup({documents:Object.fromEntries(dates.map(date => [
    'schedule/'+date+'_morning',{date, time:'09:00', service:'Morning', worship:'Sabbath Day', assignments}
   ]))});
   const mapping = mapNames(namesIn(fixtures), people);
   assert.deepEqual(mapping.problems, []);
   const payload = buildPayload(fixtures, mapping.ids, {dryRun:false});
   const move = async (dryRun:boolean) => {
    await server();
    return one<Result>('select public.worship_import_load($1::jsonb) v',[JSON.stringify({...payload,dryRun})]);
   };
   const read = async () => {
    await server();
    return one<{names:Record<string,string>;services:LvzService[]}>(
     'select public.worship_import_compare($1::date,$2::date) v',[range.from,range.to]);
   };
   const preview = await move(true);
   assert.equal(preview.counts.pastDuties,20);
   assert.equal((await read()).services.length,0);
   const first = await move(false);
   assert.deepEqual(first.refused,[]);
   assert.equal(first.counts.pastDuties,20);
   const snapshot = await read();
   const retry = await move(false);
   assert.deepEqual(retry.refused,[]);
   assert.equal(retry.counts.pastDuties,0);
   assert.equal(retry.counts.keptAsIs,20);
   const after = await read();
   assert.deepEqual(after,snapshot);
   assert.deepEqual(compare(fixtures,after.services,mapping.ids,after.names,range),{differences:[],services:4,cells:20});
  });
  await t.test('only the server may load, list people or compare; the history switch does not help members',async()=>{
   await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(101),JSON.stringify({sub:user(101),session_id:session(101)})]);await db.exec('set role authenticated');
   await denied(()=>one('select public.worship_import_load($1::jsonb) v',['{"dryRun":true}']),'42501');
   await denied(()=>one('select public.worship_import_people() v'),'42501');
   await denied(()=>one("select public.worship_import_compare('2026-01-01','2026-01-02') v"),'42501');
   await denied(()=>db.query('select * from app_private.worship_import_runs'),'42501');
   await admin();
   await db.exec("set lvz.worship_history_import='on'");
   await denied(()=>db.exec(`insert into app_private.worship_assignments(service_id,duty_id,member_id) select s.id,'lobby_security','${member(106)}' from app_private.worship_services s where (s.begins_at at time zone 'America/Los_Angeles')::date='${SOON}'`),'23514');
   await db.exec("reset lvz.worship_history_import");
  });
  await t.test('roster holds occupy real cells without claiming a member or replaying songs',async()=>{
   const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+32*86_400_000));
   const historical='2025-02-01',label='Fictional Teacher A';
   const held={duty:'Usher #1',name:label};
   const services=[
    {date:historical,time:'09:00',label:'Morning',worship:'Third Day',duties:[held,{duty:'Thanks Prayer',name:label}]},
    {date,time:'09:00',label:'Morning',worship:'Sabbath Day',duties:[held]},
   ];
   const loadHolds=(dryRun:boolean,extra={})=>one<{holdsCreated:number;holdsKept:number}>('select public.worship_roster_hold_load($1::jsonb) v',[JSON.stringify({services,dryRun,...extra})]);
   const songs=await count('worship_setlist_songs'),activities=await count('module_activities'),notices=await count('module_notices');
   await server();
   await denied(()=>loadHolds(false,{setlists:[]}),'22023');
   assert.equal((await loadHolds(true)).holdsCreated,3);
   assert.equal(await count('worship_roster_holds'),0);
   await server();
   assert.equal((await loadHolds(false)).holdsCreated,3);
   assert.equal((await loadHolds(false)).holdsKept,3);
   const projection=await one<{services:({legacyDuties:Record<string,string>} & LvzService)[]}>(
    'select public.worship_roster_hold_compare($1::date,$1::date) v',[date]);
   assert.deepEqual(projection.services[0].legacyDuties,{usher_1:label});
   assert.deepEqual(projection.services[0].duties,{});
   assert.equal(await count('worship_setlist_songs'),songs);
   assert.equal(await count('module_activities'),activities);
   assert.equal(await count('module_notices'),notices);
   const service=await one<string>("select service_id::text v from app_private.worship_roster_hold_services where source_day=$1::date",[date]);
   assert.equal(await one<number>("select extract(epoch from (ends_at-begins_at))::int v from app_private.worship_services where id=$1::uuid",[service]),7200);
   assert.equal(await one<number>("select count(*)::int v from app_private.worship_cover_cells(now(),'infinity') where service_id=$1::uuid and duty_id='usher_1'",[service]),0);
   await denied(()=>db.query("update app_private.worship_assignments set member_id=$1::uuid where service_id=$2::uuid and duty_id='usher_1'",[member(101),service]),'23514');
   await denied(()=>db.query("delete from app_private.worship_assignments where service_id=$1::uuid and duty_id='usher_1'",[service]),'23514');
   await db.transaction(async tx=>{
    await tx.query("update public.members set status='intake' where id=$1::uuid",[member(109)]);
    await tx.query('delete from public.member_placements where member_id=$1::uuid',[member(109)]);
   });
   const authenticate=async(who:number)=>{
    await admin();await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(who),JSON.stringify({sub:user(who),session_id:session(who)})]);
    await db.exec('set role authenticated');
   };
   const board=()=>one<{services:{duties:{dutyId:string;name:string;isMine:boolean;memberId:string|null;filled:boolean;matchPending:boolean;canCover:boolean}[]}[]}>(
    'select public.worship_board($1::date,$1::date) v',[date]);
   await authenticate(109);
   const masked=(await board()).services[0].duties.find(x=>x.dutyId==='usher_1')!;
   assert.deepEqual([masked.name,masked.isMine,masked.memberId,masked.filled,masked.matchPending,masked.canCover],['Assigned member',false,null,true,true,false]);
   await denied(()=>loadHolds(false),'42501');
   await admin();
   assert.equal(await one<boolean>("select app_private.worship_has_duty('Third Day','Morning','thanks_prayer') v"),false);
   await authenticate(104);
   assert.equal((await board()).services[0].duties.find(x=>x.dutyId==='usher_1')?.name,label);
   const historicalPrayer=async()=>{
    const data=await one<{services:{duties:{dutyId:string;filled:boolean;matchPending:boolean;name:string}[]}[]}>(
     'select public.worship_board($1::date,$1::date) v',[historical]);
    return data.services[0].duties.find(x=>x.dutyId==='thanks_prayer');
   };
   const hold=await historicalPrayer();
   assert.deepEqual([hold?.filled,hold?.matchPending,hold?.name],[true,true,label]);
   const workspace=await one<{services:{id:string;assignments:{dutyId:string;filled:boolean;matchPending:boolean;name:string}[]}[]}>('select public.worship_workspace_v2() v');
   const cell=workspace.services.find(x=>x.id===service)?.assignments.find(x=>x.dutyId==='usher_1');
   assert.deepEqual([cell?.filled,cell?.matchPending,cell?.name],[true,true,label]);
   const plan=await one<{services:{id:string;heldDutyIds:string[];assignments:Record<string,string>}[]}>(
    "select public.worship_plan_data('Usher Brothers',$1::date,$1::date) v",[date]);
   assert.deepEqual(plan.services.find(x=>x.id===service)?.heldDutyIds,['usher_1']);
   assert.equal(plan.services.find(x=>x.id===service)?.assignments.usher_1,undefined);
   await admin();
   const match=await one<string>("insert into app_private.onboarding_matches(source,source_name,name_key,state,member_id,decided_by,version,created_by) values('worship-duty',$1,app_private.onboarding_name_key($1),'confirmed',$2::uuid,$3::uuid,2,$3::uuid) returning id::text v",[label,member(101),member(104)]);
   const attach=(dryRun:boolean,version=2)=>one<{pastAttached:number;upcomingAttached:number;alreadyAttached:number}>(
    'select public.worship_roster_hold_attach($1::uuid,$2,$3) v',[match,version,dryRun]);
   const review=(version=2)=>one<{historical:number;upcoming:number;previouslyAttached:number;result:string}>(
    'select public.worship_roster_match_review($1::uuid,$2) v',[match,version]);
   await authenticate(109);
   await denied(()=>review(),'42501');
   await authenticate(104);
   await denied(()=>review(1),'40001');
   await denied(()=>attach(false),'42501');
   assert.deepEqual(await review(),{historical:2,upcoming:1,previouslyAttached:0,result:'list-approval'});
   await server();await denied(()=>attach(false),'42501');
   await admin();
   await db.query("insert into app_private.onboarding_match_approvals(source,approved_by,row_count,list_digest) values('worship-duty',$1::uuid,1,app_private.onboarding_digest('worship-duty'))",[member(104)]);
   await db.exec("update app_private.onboarding_match_approvals set list_digest='stale-fixture'");
   await authenticate(104);
   assert.equal((await review()).result,'renew-approval');
   await admin();
   await db.exec("update app_private.onboarding_match_approvals set list_digest=app_private.onboarding_digest('worship-duty')");
   await db.query('insert into app_private.worship_days_off(member_id,day) values($1::uuid,$2::date)',[member(101),date]);
   await authenticate(104);
   assert.deepEqual(await review(),{historical:2,upcoming:1,previouslyAttached:0,result:'upcoming-availability'});
   await admin();
   assert.equal(await one<number>('select count(*)::int v from app_private.worship_assignments where legacy_held'),3);
   await db.query('delete from app_private.worship_days_off where member_id=$1::uuid and day=$2::date',[member(101),date]);
   await authenticate(104);
   assert.deepEqual(await review(),{historical:2,upcoming:1,previouslyAttached:0,result:'preview-passed'});
   assert.equal(await count('module_notices'),notices);
   assert.equal(await count('module_activities'),activities);
   await server();
   await denied(()=>attach(false,1),'40001');
   const preview=await attach(true);
   assert.deepEqual([preview.pastAttached,preview.upcomingAttached],[2,1]);
   await admin();
   assert.equal(await one<number>('select count(*)::int v from app_private.worship_assignments where legacy_held'),3);
   await server();
   const applied=await attach(false);
   assert.deepEqual([applied.pastAttached,applied.upcomingAttached],[2,1]);
   assert.equal((await attach(false)).alreadyAttached,3);
   await authenticate(104);
   assert.deepEqual(await review(),{historical:0,upcoming:0,previouslyAttached:3,result:'nothing-to-attach'});
   const attached=await historicalPrayer();
   assert.deepEqual([attached?.filled,attached?.matchPending],[true,false]);
   assert.equal(await count('worship_setlist_songs'),songs);
   assert.equal(await count('module_activities'),activities+1);
   assert.equal(await count('module_notices'),notices+1);
   await db.exec("update app_private.app_modules set status='paused' where module_key='worship-duty'");
   await server();
   await denied(()=>loadHolds(false),'42501');
   await denied(()=>attach(false),'42501');
   await admin();
   await db.exec("update app_private.app_modules set status='approved' where module_key='worship-duty'");
  });
 }finally{await db.close();}
});
