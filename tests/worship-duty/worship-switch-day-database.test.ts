import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
// The whole Worship Duty switch day on made-up people: the copy made weeks earlier, the changes since, and every
// step of docs/worship-duty/SWITCH-RUNBOOK.md through the real scripts, against embedded PostgreSQL.
const id=(prefix:string,n:number)=>`${prefix}-${String(n).padStart(12,'0')}`;
const member=(n:number)=>id('44444444-4444-4444-8444',n),user=(n:number)=>id('99999999-9999-4999-8999',n),session=(n:number)=>id('aaaaaaaa-aaaa-4aaa-8aaa',n);
const vegas=(days:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+days*86_400_000));
const PAST=vegas(-20),SOON=vegas(9),MOVED=vegas(12),GONE=vegas(16),NEW=vegas(19);
const service=(date:string,label:string,time:string,assignments:Record<string,string>,more={})=>({[`schedule/${date}_${label.toLowerCase()}`]:{date,time,service:label,worship:'Sabbath Day',assignments,...more}});
const settings={
 'departments/usher-brothers/members/u1':{departmentId:'usher-brothers',memberName:'Ava Example',duties:['Usher #1','Usher #2'],active:true},
 'departments/usher-brothers/members/u2':{departmentId:'usher-brothers',memberName:'Gina Example',duties:['Usher #1','Usher #2'],active:true},
 'departments/usher-brothers/members/u3':{departmentId:'usher-brothers',memberName:'Zed Nobody',duties:['Usher #1'],active:true},
 'app/settings':{dutyDefaults:{'Usher #1':'Ava Example'}},
};
const copied={documents:{...settings,
 ...service(PAST,'Morning','09:00',{'Usher #1':'Ava Example','Usher #2':'Zed Nobody'}),
 ...service(SOON,'Morning','09:00',{'Usher #1':'Ava Example','Usher #2':'Cara Example'}),
 ...service(MOVED,'Evening','19:30',{'Usher #1':'Zed Nobody'}),
 ...service(GONE,'Evening','19:30',{'Usher #1':'Ava Example'}),
}};
const final={documents:{...settings,
 ...service(PAST,'Morning','09:00',{'Usher #1':'Ava Example'}),
 ...service(SOON,'Morning','09:00',{'Usher #1':'Ava Example','Usher #2':'Gina Example'}),
 ...service(MOVED,'Evening','19:00',{'Usher #1':'Zed Nobody'}),
 ...service(GONE,'Evening','19:30',{'Usher #1':'Ava Example'},{status:'cancelled'}),
 ...service(NEW,'Morning','09:00',{'Usher #1':'Gina Example'}),
}};

test('Worship Duty switch day, start to finish on made-up data',async t=>{
 const db=new PGlite(),dir=await mkdtemp(join(tmpdir(),'worship-switch-'));
 const server=createServer((req,res)=>void(async()=>{
  let body='';for await(const chunk of req)body+=chunk;
  const name=req.url!.split('/').at(-1)!,args=Object.entries(JSON.parse(body||'{}') as Record<string,unknown>);
  res.setHeader('Content-Type','application/json');
  try{
   await db.exec('reset role;set role service_role');
   const r=await db.query<{v:unknown}>(`select public."${name}"(${args.map(([k],i)=>`"${k}"=>$${i+1}`).join(',')}) v`,args.map(([,v])=>v!==null&&typeof v==='object'&&!Array.isArray(v)?JSON.stringify(v):v));
   res.end(JSON.stringify(r.rows[0].v));
  }catch(e){res.statusCode=400;res.end(JSON.stringify({message:e instanceof Error?e.message:'failed'}));}
  finally{await db.exec('reset role');}
 })());
 try{
  const skip=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort();
  for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(p,'utf8'));}catch(e){throw new Error(p+': '+(e instanceof Error?e.message:String(e)));}
  }
  await db.exec(`
   alter table auth.users add column if not exists last_sign_in_at timestamptz;
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo-'||n||'@example.invalid',now() from generate_series(101,109) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'demo_'||n from generate_series(101,109) n;
   insert into app_private.app_modules(id,module_key,display_name,short_name,route_path,status,approved_at) values('eeeeeeee-eeee-4eee-8eee-000000000001','worship-duty','Fictional Worship Duty','Duties','/modules/worship-duty','approved',now()-interval '1 day');
   insert into app_private.bootstrap_receipts(auth_user_id) values('${user(104)}');
   update app_private.worship_departments set department_id='66666666-6666-4666-8666-000000000001' where department_key='Usher Brothers';
   delete from public.department_memberships where department_id='66666666-6666-4666-8666-000000000001';
  `);
  const people=Object.fromEntries((await db.query<{id:string;display_name:string}>("select id::text,display_name from public.members where display_name in ('Ava Example','Gina Example','Cara Example')")).rows.map(r=>[r.display_name,r.id]));
  const match=(name:string,who:string|null)=>db.query(`insert into app_private.onboarding_matches(source,source_name,name_key,state,member_id,decided_by,version,created_by)
   values('worship-duty',$1,app_private.onboarding_name_key($1),$2,$3::uuid,$4::uuid,2,$5::uuid)`,[name,who?'confirmed':'open',who,who?member(104):null,member(104)]);
  await match('Ava Example',people['Ava Example']);await match('Gina Example',people['Gina Example']);await match('Zed Nobody',null);
  const file=async(name:string,data:unknown)=>{const path=join(dir,name);await writeFile(path,JSON.stringify(data));return path;};
  const first=await file('first.json',copied),last=await file('last.json',final);
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+(server.address() as {port:number}).port,SUPABASE_SECRET_KEY:'fictional',LVZ_WORSHIP_DUTY_ENABLED:'true'};
  const run=(script:string,...args:string[])=>new Promise<{code:unknown;out:Record<string,unknown>;text:string}>(resolve=>execFile(process.execPath,['scripts/'+script,...args],{env},(error,stdout,stderr)=>{
   let out={};try{out=JSON.parse(stdout.slice(stdout.lastIndexOf('\n{')+1)) as Record<string,unknown>;}catch{/* a refusal prints no JSON */}
   assert.ok(!/Example|Nobody/.test(stdout+stderr),'no name is ever printed');
   resolve({code:error?error.code:0,out,text:stdout+stderr});
  }));
  const holds=(...args:string[])=>run('worship-roster-holds.mjs',...args);
  const range=['--from',PAST,'--to',NEW];
  const one=async<T>(sql:string,args:unknown[]=[])=>(await db.query<{v:T}>(sql,args)).rows[0]?.v;
  const at=(date:string,duty:string)=>one<string|null>(`select case when a.legacy_held then 'held' when a.member_id is null then 'open' else m.display_name end v from app_private.worship_assignments a
   join app_private.worship_services s on s.id=a.service_id left join public.members m on m.id=a.member_id where (s.begins_at at time zone 'America/Los_Angeles')::date=$1::date and a.duty_id=$2`,[date,duty]);

  const everything=async()=>{
   const tables=(await db.query<{t:string}>("select format('%I.%I',schemaname,tablename) t from pg_tables where schemaname in ('app_private','public') order by 1")).rows;
   return (await db.query<{v:string}>(`select md5(string_agg(h,'|' order by t)) v from (${tables.map(({t})=>`select '${t}' t,coalesce(md5(string_agg(x::text,'~' order by x::text)),'') h from ${t} x`).join(' union all ')}) z`)).rows[0].v;
  };
  await t.test('weeks before: the schedule is copied; later changes show as differences the first loader refuses',async()=>{
   assert.equal((await holds('load','--backup',first,'--apply')).code,0);
   assert.equal((await holds('compare','--backup',first,...range)).code,0);
   assert.equal((await holds('compare','--backup',last,...range)).code,2);
   assert.equal((await holds('load','--backup',last,'--apply')).code,1);
  });
  await t.test('step 1, bring the copy up to date: a dry run changes nothing, a real run ends with no differences',async()=>{
   const expected={changed:1,emptied:1,servicesGone:1,servicesMoved:1,servicesReopened:0,servicesAdded:1,dutiesAdded:1,
    serviceChanges:[{date:GONE,label:'Evening',change:'cancelled'},{date:MOVED,label:'Evening',change:'moved'}],namesNotListed:0,conflicts:[]};
   const before=await everything();
   assert.deepEqual((await holds('refresh','--backup',last,...range)).out,{dryRun:true,...expected});
   assert.equal((await holds('compare','--backup',first,...range)).code,0,'the dry run left the copy as it was');
   assert.equal(await everything(),before,'and every other table');
   assert.deepEqual((await holds('refresh','--backup',last,...range,'--apply')).out,{dryRun:false,...expected});
   assert.equal((await holds('compare','--backup',last,...range)).code,0);
   assert.deepEqual((await holds('refresh','--backup',last,...range,'--apply')).out,{dryRun:false,changed:0,emptied:0,servicesGone:0,servicesMoved:0,servicesReopened:0,servicesAdded:0,dutiesAdded:0,serviceChanges:[],namesNotListed:0,conflicts:[]});
   assert.equal(await one<number>('select count(*)::int v from app_private.worship_roster_hold_changes'),5,'three labels, and how the cancelled and the moved service stood');
   assert.equal(await one<string>(`select c.status v from app_private.church_services c where (c.starts_at at time zone 'America/Los_Angeles')::date='${GONE}'`),'cancelled');
   assert.equal(await one<string>(`select to_char(c.starts_at at time zone 'America/Los_Angeles','HH24:MI') v from app_private.church_services c where (c.starts_at at time zone 'America/Los_Angeles')::date='${MOVED}'`),'19:00');
  });
  await t.test('a held duty still cannot be cleared or taken by hand',async()=>{
   await assert.rejects(()=>db.exec('delete from app_private.worship_assignments where legacy_held'),{code:'23514'});
   for(const set of ['member_id=null','legacy_held=false',`member_id='${member(101)}'`])
    await assert.rejects(()=>db.exec(`update app_private.worship_assignments set ${set},version=version+1 where legacy_held`),/waiting for a match/,set);
  });
  await t.test('step 2, people and settings: refused while a name is open, then uses the confirmed matches',async()=>{
   const setup=['--backup',last,'--match-list','--place-members'];
   assert.equal((await run('worship-import.mjs',...setup,'--apply')).code,1);
   await db.exec("update app_private.onboarding_matches set state='skipped',version=version+1,decided_by=created_by,decided_at=now() where name_key='zed nobody'");
   const early=await holds('attach-all');
   assert.deepEqual([early.code,early.out.matches,(early.out.blocked as unknown[]).length],[2,0,2],'nothing attaches before the owner approves the list');
   const dry=await run('worship-import.mjs',...setup);
   assert.equal(dry.code,0,dry.text);
   const real=await run('worship-import.mjs',...setup,'--apply');
   assert.equal(real.code,0,real.text);
   const loaded=real.out.loaded as Record<string,number>;
   assert.deepEqual([loaded.takes,loaded.departmentPlacements,loaded.defaults,loaded.pastDuties,loaded.upcomingDuties,loaded.servicesCreated],[4,2,1,0,0,0],'held duties are left for the match step');
  });
  await t.test('step 3, give every confirmed member their duties',async()=>{
   await db.query("insert into app_private.onboarding_match_approvals(source,approved_by,row_count,list_digest) values('worship-duty',$1::uuid,3,app_private.onboarding_digest('worship-duty'))",[member(104)]);
   const dry=await holds('attach-all');
   assert.deepEqual(dry.out,{dryRun:true,matches:2,pastAttached:1,upcomingAttached:3,alreadyAttached:0,blocked:[]});
   assert.equal(await at(SOON,'usher_1'),'held');
   assert.equal((await holds('attach-all','--apply')).code,0);
   assert.deepEqual([await at(PAST,'usher_1'),await at(SOON,'usher_1'),await at(SOON,'usher_2'),await at(NEW,'usher_1')],['Ava Example','Ava Example','Gina Example','Gina Example']);
   assert.equal((await holds('compare','--backup',last,...range)).code,0,'still equal to the source');
   assert.equal((await holds('attach-all','--apply')).out.matches,0);
   const ready=(await db.query<Record<string,unknown>>(await readFile('scripts/worship-switch-readiness.sql','utf8'))).rows[0];
   assert.deepEqual([ready.names_still_open,ready.names_confirmed,ready.list_approved_by_owner,ready.upcoming_duties_waiting,ready.upcoming_duties_given,ready.who_takes_which_duty],[0,2,true,1,3,4]);
  });
  await t.test('step 4, a name nobody confirmed becomes an open duty a leader can fill',async()=>{
   const opened=[{date:MOVED,label:'Evening',duty:'usher_1'}];
   assert.deepEqual((await holds('release-unmatched')).out,{dryRun:true,namesNotListed:0,opened});
   assert.equal(await at(MOVED,'usher_1'),'held');
   assert.deepEqual((await holds('release-unmatched','--apply')).out,{dryRun:false,namesNotListed:0,opened});
   assert.equal(await at(MOVED,'usher_1'),'open');
   const sid=await one<string>(`select id::text v from app_private.worship_services where (begins_at at time zone 'America/Los_Angeles')::date='${MOVED}'`);
   await db.query('select app_private.worship_set_assignment($1::uuid,$2::uuid,$3,$4::uuid)',[member(104),sid,'usher_1',people['Gina Example']]);
   assert.equal(await at(MOVED,'usher_1'),'Gina Example');
  });
  await t.test('undo: the comparison lists what changed in lvz.app since, and a late source change never overwrites it',async()=>{
   const back=await holds('compare','--backup',last,...range);
   assert.equal(back.code,2);assert.deepEqual(back.out.differences,{'duty-different':1});
   const late=structuredClone(final);Object.assign(late.documents,service(SOON,'Morning','09:00',{'Usher #1':'Gina Example','Usher #2':'Gina Example'}));
   const path=await file('late.json',late);
   const dry=await holds('refresh','--backup',path,...range);
   assert.equal(dry.code,2);
   assert.deepEqual((dry.out.conflicts as {kind:string}[]).map(c=>c.kind),['already-attached','assigned-here']);
   assert.equal((await holds('refresh','--backup',path,...range,'--apply')).code,1);
   assert.equal(await at(SOON,'usher_1'),'Ava Example');
  });
  await t.test('the awkward changes: a service that comes back, a new label at the same time, times that shift along, one cancelled here',async()=>{
   const A=vegas(30),B=vegas(33),C=vegas(37),D=vegas(40),wide=['--from',A,'--to',D];
   const base={...service(A,'Evening','19:30',{'Usher #1':'Ava Example'}),...service(B,'Evening','19:30',{'Usher #1':'Gina Example'}),
    ...service(C,'Morning','09:00',{'Usher #1':'Ava Example'}),...service(C,'Afternoon','15:00',{'Usher #1':'Gina Example'}),...service(D,'Morning','09:00',{'Usher #1':'Ava Example'})};
   const step=async(name:string,docs:object,apply=true)=>{const path=await file(name+'.json',{documents:{...settings,...docs}});return{path,...await holds('refresh','--backup',path,...wide,...(apply?['--apply']:[]))};};
   assert.equal((await step('b0',base)).code,0);
   assert.equal((await step('b1',{...base,...service(A,'Evening','19:30',{},{status:'cancelled'})})).out.servicesGone,1);
   const back=await step('b2',base);
   assert.deepEqual([back.code,back.out.servicesReopened,back.out.dutiesAdded],[0,1,1],'a cancelled service comes back with its duty');
   assert.equal(await one<string>(`select c.status v from app_private.church_services c where (c.starts_at at time zone 'America/Los_Angeles')::date='${A}'`),'scheduled');
   const relabelled={...base,...service(B,'Evening','19:30',{},{status:'cancelled'}),...service(B,'Afternoon','19:30',{'Usher #1':'Gina Example'}),
    ...service(C,'Morning','15:00',{'Usher #1':'Ava Example'}),...service(C,'Afternoon','18:00',{'Usher #1':'Gina Example'})};
   const shifted=await step('b3',relabelled);
   assert.deepEqual([shifted.code,shifted.out.servicesGone,shifted.out.servicesAdded,shifted.out.servicesMoved],[0,1,1,2],shifted.text);
   assert.equal((await holds('compare','--backup',shifted.path,...wide)).code,0);
   // Someone cancels one in lvz.app: listed by date, never brought back by itself, and settled once the source agrees.
   await db.exec(`update app_private.worship_services set status='cancelled',version=version+1 where (begins_at at time zone 'America/Los_Angeles')::date='${D}'`);
   const here=await step('b4',relabelled,false);
   assert.equal(here.code,2);assert.deepEqual(here.out.conflicts,[{date:D,label:'Morning',kind:'cancelled-here'}]);
   assert.equal((await step('b5',{...relabelled,...service(D,'Morning','09:00',{},{status:'cancelled'})})).code,0);
   assert.equal(await one<number>(`select count(*)::int v from app_private.worship_roster_holds h join app_private.worship_services s on s.id=h.service_id where s.status='cancelled' and h.attached_at is null`),0,'no label is left to hold up its member');
  });
  await t.test('a name not on the list stops the opening, and a refused member can still have their duties opened',async()=>{
   const E=vegas(45),wide=['--from',E,'--to',E];
   const path=await file('c1.json',{documents:{...settings,...service(E,'Morning','09:00',{'Usher #1':'Ava Example','Usher #2':'Newly Example'})}});
   const added=await holds('refresh','--backup',path,...wide,'--apply');
   assert.deepEqual([added.code,added.out.namesNotListed,added.out.dutiesAdded],[2,1,2]);
   assert.equal((await holds('release-unmatched')).code,2);
   assert.match((await holds('release-unmatched','--apply')).text,/not on the match list yet/);
   assert.equal(await at(E,'usher_2'),'held');
   await match('Newly Example',null);
   const ava=await one<string>("select id::text v from app_private.onboarding_matches where name_key='ava example'");
   assert.deepEqual((await holds('release-unmatched')).out.opened,[{date:E,label:'Morning',duty:'usher_2'}],'a confirmed member is left alone');
   assert.equal((await holds('release-unmatched','--match-id',member(101))).code,1,'a mistyped id is refused');
   const both=await holds('release-unmatched','--match-id',ava!,'--apply');
   assert.ok((both.out.opened as {date:string;duty:string}[]).some(o=>o.date===E&&o.duty==='usher_1'));
   assert.equal(await at(E,'usher_1'),'open');
   assert.equal(await one<string>(`select string_agg(distinct reason,',' order by reason) v from app_private.worship_roster_hold_changes where reason in ('blocked','unmatched')`),'blocked,unmatched');
  });
  await t.test('the Sheet copy has one name per duty column; only the server may read or run any of this',async()=>{
   await db.exec('set role service_role');
   const sheet=await one<{duties:string[];rows:{date:string;time:string;names:string[]}[]}>('select public.worship_sheet_export($1::date,$2::date) v',[SOON,NEW]);
   const column=sheet!.duties.indexOf('Usher #1');
   assert.ok(column>=0);
   assert.deepEqual(sheet!.rows.filter(r=>r.date<=NEW).map(r=>[r.date,r.time,r.names[column],r.names.length===sheet!.duties.length]),[[SOON,'09:00','Ava Example',true],[MOVED,'19:00','Gina Example',true],[NEW,'09:00','Gina Example',true]]);
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user(104),JSON.stringify({sub:user(104),session_id:session(104)})]);
   await db.exec('set role authenticated');
   for(const call of ["worship_roster_hold_refresh('{}'::jsonb)","worship_roster_hold_release(true,'{}')",'worship_switch_matches()',`worship_sheet_export('${SOON}','${NEW}')`])
    await assert.rejects(()=>db.query('select public.'+call),{code:'42501'},call);
   await db.exec('reset role');
   assert.equal(await one<number>(`select count(*)::int v from pg_proc p join pg_namespace n on n.oid=p.pronamespace,(values('anon'),('authenticated')) r(role)
    where n.nspname in ('app_private','public') and p.proname in ('worship_roster_hold_refresh','worship_roster_hold_release','worship_roster_hold_open','worship_roster_hold_unlisted','worship_switch_matches','worship_sheet_export') and has_function_privilege(r.role,p.oid,'execute')`),0);
   assert.equal(await one<boolean>("select has_table_privilege('anon','app_private.worship_roster_hold_changes','select') or has_table_privilege('authenticated','app_private.worship_roster_hold_changes','select') v"),false);
  });
  await t.test('the undo script refuses while it would lose what a label said, then restores the earlier guard',async()=>{
   const undo=await readFile('scripts/rollback/worship-switch-day.sql','utf8');
   const text=(name:string)=>one<string>(`select prosrc v from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='app_private' and proname='${name}'`);
   await assert.rejects(()=>db.exec(undo),/Save worship_roster_hold_changes first/);await db.exec('rollback');
   await db.exec('delete from app_private.worship_roster_hold_changes');await db.exec(undo);
   assert.equal(await one<string|null>("select to_regprocedure('public.worship_sheet_export(date,date)')::text v"),null);
   const original=await readFile('supabase/migrations/20261224050000_worship_roster_holds.sql','utf8');
   for(const name of ['worship_roster_hold_guard','worship_roster_hold_load'])assert.ok(original.includes((await text(name))!),name+' is exactly the earlier text');
  });
 }finally{
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await rm(dir,{recursive:true,force:true});await db.close();
 }
});
