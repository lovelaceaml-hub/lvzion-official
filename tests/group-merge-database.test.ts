import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// The Our Group and Gospel Planning merge (one app plan, build thread B1) on the real migrations with the
// fictional seed only. Never connects to Supabase or any hosted service.
// Seed: Demo Group A has units A1 (Ava leads it, Eira, Gina) and A2 (Ben, Isla); Demo Group B has Cara (its leader), Devin, Hugo.
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001',groupB='22222222-2222-4222-8222-000000000002';
const P={ava:101,ben:102,cara:103,devin:104,eira:105,gina:107,hugo:108,isla:109};

type Entry={id:string;memberId:string;version:number;fromPreaching:boolean;preachingTimes:number;peoplePreached:number};
type Workspace={me:{groupId:string|null};group:{week:{preachingTimes:number;peoplePreached:number}}|null;myEntries:Entry[];activity:Entry[]};
type Leaders={me:{manager:boolean};weekSummary:Record<string,number>|null;manage:unknown};

// Run on both sides of the Las Vegas Sunday boundary, which also crosses the calendar year.
for(const day of ['2022-12-31','2023-01-01']) test(
 `Group merge database: Preaching counts and Gospel review on ${day} in Las Vegas`,async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 let actor=0;
 const call=async<T>(sql:string,params:unknown[]=[]):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(actor).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(actor).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(sql,params)).rows[0].v;
 });
 const read=(as:number)=>{actor=as;return call<Workspace>('select public.group_goals_workspace(null::uuid) v');};
 const leaders=(as:number,week:string)=>{actor=as;return call<Leaders>('select public.gospel_planning_workspace($1::date) v',[week]);};
 const cmd=(as:number,input:Record<string,unknown>)=>{actor=as;return call<{ok:boolean}>('select public.group_goals_command($1::jsonb) v',[JSON.stringify({requestId:randomUUID(),...input})]);};
 const rejects=async(fn:()=>Promise<unknown>,message:string)=>{await assert.rejects(fn(),(e:unknown)=>(e as Error).message===message);checks++;};
 const fill=(session:string,day:string,counts:Record<string,unknown>)=>db.query<{n:number}>('select app_private.gg_fill_from_preaching($1::uuid,$2::date,$3::jsonb) n',[session,day,JSON.stringify(counts)]).then(r=>r.rows[0].n);
 const rows=(session:string)=>db.query<{member_id:string;group_id:string;people_preached:number;version:number}>(
  'select member_id,group_id,people_preached,version from app_private.gg_logs where preach_session_id=$1 and deleted_at is null order by member_id',[session]).then(r=>r.rows);
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for(const path of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gm-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109)n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109)n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'gm_'||n from generate_series(101,109)n;
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('${mid(P.isla)}','group_leader','${groupA}',now()-interval '1 day');`);

  // One module: the Gospel tile is retired, its leader parts follow Our Group, nothing is seeded.
  const modules=await db.query<{k:string;s:string;n:string}>("select module_key k,status s,display_name n from app_private.app_modules where module_key in ('gospel-planning','group-goals') order by module_key");
  eq(modules.rows.map(r=>[r.k,r.s,r.n]),[['gospel-planning','retired','Groups & Gospel Planning'],['group-goals','approved','Our Group']]);
  eq((await db.query<{n:number}>("select count(*)::int n from app_private.gg_logs where source='preaching'")).rows[0].n,0,'nothing seeded');
  const exec=await db.query<{a:boolean;s:boolean}>("select has_function_privilege('authenticated','app_private.gg_fill_from_preaching(uuid,date,jsonb)','execute') a,has_function_privilege('service_role','app_private.gg_fill_from_preaching(uuid,date,jsonb)','execute') s");
  eq([exec.rows[0].a,exec.rows[0].s],[false,false],'only trusted database code fills day counts');

  // Freeze both readers' local date in this disposable fixture. The session has already ended
  // for Gospel Review's real clock, and starts in the week each workspace reads.
  await db.exec(`create or replace function app_private.gg_today() returns date
   language sql stable set search_path='' as $$select date '${day}'$$;
   create or replace function gp_private.vegas_today() returns date
    language sql stable set search_path='' as $$select app_private.gg_today()$$`);
  const week=(await db.query<{w:string}>("select date_trunc('week',$1::date::timestamp)::date::text w",[day])).rows[0].w;
  const s1=randomUUID(),place=randomUUID();
  await db.exec(`
   insert into app_private.preach_places(id,label,created_by) values('${place}','Fictional Park','${mid(P.isla)}');
   insert into app_private.preach_sessions(id,version,starts_at,ends_at,place_id,phase,origin,creator_id)
    values('${s1}',1,('${day} 10:00'::timestamp at time zone 'America/Los_Angeles'),('${day} 11:00'::timestamp at time zone 'America/Los_Angeles'),'${place}','published','member','${mid(P.gina)}');
   insert into app_private.preach_revisions(session_id,version,starts_at,ends_at,place_id,author_id)
    select id,1,starts_at,ends_at,place_id,creator_id from app_private.preach_sessions where id='${s1}';
   insert into app_private.preach_participants(session_id,session_version,member_id,group_id) values
    ('${s1}',1,'${mid(P.gina)}','${groupA}'),('${s1}',1,'${mid(P.ben)}','${groupA}'),('${s1}',1,'${mid(P.cara)}','${groupB}');
   insert into app_private.preach_responses(session_id,session_version,member_id,response,version) values
    ('${s1}',1,'${mid(P.gina)}','accepted',1),('${s1}',1,'${mid(P.ben)}','accepted',1);`);

  // Gospel Review counts come from Preaching, for each group with a partner in it; members never get them.
  let l=await leaders(P.isla,week);
  eq([l.weekSummary?.sessions,l.weekSummary?.awaiting,l.weekSummary?.resultsNeeded,l.weekSummary?.completed],[1,0,1,0],'group A leader sees the session awaiting a result');
  actor=P.cara;await db.exec(`insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) select '${mid(P.cara)}','group_leader','${groupB}',now()-interval '1 day' where not exists(select 1 from app_private.role_assignments where member_id='${mid(P.cara)}' and role_key='group_leader' and group_id='${groupB}' and ended_at is null)`);
  eq((await leaders(P.cara,week)).weekSummary?.sessions,1,'a cross-group session counts in both groups');
  eq((await leaders(P.gina,week)).weekSummary,null,'members get no review counts');

  // The result fills each partner's day: one locked row per member and session.
  eq(await fill(s1,day,{[mid(P.gina)]:{times:1,minutes:60,people:3},[mid(P.ben)]:{times:1,minutes:60},[mid(P.cara)]:{times:1,minutes:60,people:1},'44444444-4444-4444-8444-000000000106':{times:1}}),3,'an unplaced member is skipped');
  eq((await rows(s1)).map(r=>[r.member_id,r.group_id,r.people_preached]),[[mid(P.ben),groupA,0],[mid(P.cara),groupB,1],[mid(P.gina),groupA,3]],'each row takes the member\'s own group');
  await db.exec(`update app_private.preach_sessions set report_version=1 where id='${s1}';
   insert into app_private.preach_reports(session_id,version,session_version,author_id,outcome,note) values('${s1}',1,1,'${mid(P.gina)}','completed','')`);
  l=await leaders(P.isla,week);
  eq([l.weekSummary?.resultsRecorded,l.weekSummary?.completed,l.weekSummary?.resultsNeeded],[1,1,0],'the recorded result shows in the review');

  let w=await read(P.gina);
  const mine=w.myEntries.find(e=>e.fromPreaching)!;
  ok(mine&&mine.preachingTimes===1&&mine.peoplePreached===3,'Our Group shows the entry as from Preaching');
  ok(w.activity.some(e=>e.id===mine.id&&e.fromPreaching),'the group feed marks it too');
  eq([w.group?.week.preachingTimes,w.group?.week.peoplePreached].map(Number),[2,3],'current Las Vegas week includes Preaching counts');
  const log={op:'log.save',logId:mine.id,expectedVersion:mine.version,date:day,preachingTimes:1,preachingMinutes:60,peoplePreached:9,studies:0,fruits:0,note:null};
  await rejects(()=>cmd(P.gina,log),'GG_LOCKED');
  await rejects(()=>cmd(P.gina,{op:'log.delete',logId:mine.id,expectedVersion:mine.version}),'GG_LOCKED');
  ok((await cmd(P.gina,{...log,logId:null,expectedVersion:null,peoplePreached:2})).ok,'a member still logs their own entry the same day');

  // A correction replaces the whole set: Ben is left out, Gina's numbers change, Cara stays as she was.
  eq(await fill(s1,day,{[mid(P.gina)]:{times:1,minutes:60,people:5},[mid(P.cara)]:{times:1,minutes:60,people:1}}),2);
  eq((await rows(s1)).map(r=>[r.member_id,r.people_preached,r.version]),[[mid(P.cara),1,1],[mid(P.gina),5,2]],'unchanged rows keep their version');
  // A row keeps the group it was first logged in when the member moves.
  await db.exec(`begin;update public.member_placements set ended_at=clock_timestamp() where member_id='${mid(P.gina)}' and ended_at is null;
   insert into public.member_placements(member_id,group_id,unit_id) values('${mid(P.gina)}','${groupB}',null);commit;`);
  await fill(s1,day,{[mid(P.gina)]:{times:1,minutes:60,people:6},[mid(P.cara)]:{times:1,minutes:60,people:1}});
  eq((await rows(s1)).find(r=>r.member_id===mid(P.gina))?.group_id,groupA,'a correction keeps the original group');
  // Not held: an empty set removes every row; zero counts count as left out.
  eq(await fill(s1,day,{[mid(P.gina)]:{times:0}}),0);
  eq(await rows(s1),[],'not held removes the day counts');
  // Strict input.
  for(const bad of [{nope:{times:1}},{[mid(P.gina)]:{times:1,hours:2}},{[mid(P.gina)]:{minutes:2000}},{[mid(P.gina)]:{times:-1}},{[mid(P.gina)]:{times:'1'}},{[mid(P.gina)]:5}]){
   await assert.rejects(fill(s1,day,bad),(e:unknown)=>(e as Error).message==='GG_INVALID');checks++;
  }
  await assert.rejects(fill(randomUUID(),day,{}),(e:unknown)=>(e as Error).message==='GG_INVALID');checks++;

  // Our Group commands and Preaching share the member system's write lock.
  const lock=await db.query<{n:number}>("select count(*)::int n from pg_proc where proname in ('group_goals_command','group_hub_command') and prosrc like '%pg_advisory_xact_lock(741085)%' and prosrc not like '%742700%'");
  eq(lock.rows[0].n,2,'one shared write lock');

  // Gospel roles are managed by Our Group managers; the old Gospel grant no longer opens anything extra.
  await db.exec(`insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
   values('${mid(P.hugo)}',(select id from app_private.app_modules where module_key='gospel-planning'),'manager','Fictional old grant',now()-interval '1 hour')`);
  l=await leaders(P.hugo,week);eq([l.me.manager,l.manage],[false,null],'a grant on the retired tile gives nothing');
  await db.exec(`insert into app_private.module_access_grants(member_id,module_id,permission,reason,granted_at)
   values('${mid(P.devin)}',(select id from app_private.app_modules where module_key='group-goals'),'manager','Fictional manager',now()-interval '1 hour')`);
  l=await leaders(P.devin,week);ok(l.me.manager&&l.manage!==null,'an Our Group manager manages the Gospel roles');
  console.log(`Group merge database assertions: ${checks}`);
 }finally{await db.close();}
});
