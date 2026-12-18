import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {parsePwp,parseSchedule,parts} from '../../lib/morning-prayer/import.ts';
// Morning Prayer ready for 2027: member view, recurring link, hosting rules, date details and import.
// Every migration in order on a disposable PGlite database, a fictional verified owner, fictional members.
const ownerActivated=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
const checks='supabase/tests/morning_prayer_2027.sql';
/** Every migration in order, a fictional verified owner and the fictional members. */
async function prepare(db:PGlite,onPass:()=>void){
 const run=async(path:string)=>{
  try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('MP PASS:'))onPass();}});}
  catch(e){const err=e as Error&{code?:string};throw Error(path+': '+err.message+' ['+err.code+']');}
 };
 // Vault is a synthetic test double; hosted Vault encryption is checked separately.
 await db.exec(`create schema vault;create table vault.decrypted_secrets(id uuid primary key default gen_random_uuid(),decrypted_secret text not null);
  create function vault.create_secret(new_secret text,new_name text default null,new_description text default null,new_key_id uuid default null) returns uuid language plpgsql as $$declare v uuid;begin insert into vault.decrypted_secrets(decrypted_secret)values(new_secret) returning id into v;return v;end$$;
  create function vault.update_secret(secret_id uuid,new_secret text,new_name text default null,new_description text default null,new_key_id uuid default null) returns void language plpgsql as $$begin update vault.decrypted_secrets set decrypted_secret=new_secret where id=secret_id;end$$;`);
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!ownerActivated.test(p)).sort();
 for(const p of ['supabase/tests/bootstrap.sql',...migrations.map(p=>'supabase/migrations/'+p)])await run(p);
 // A fictional verified owner signs up and is initialized, exactly as production was.
 await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('99999999-9999-4999-8999-000000000900','owner@example.invalid',now()-interval '2 days');
  insert into auth.sessions(id,user_id,created_at) values('aaaaaaaa-aaaa-4aaa-8aaa-000000000900','99999999-9999-4999-8999-000000000900',now()-interval '1 hour');
  update app_private.enrollment_settings set enabled=true,allowed_email_domains=array['example.invalid'],owner_email='owner@example.invalid';
  select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-000000000900',false),set_config('request.jwt.claims','{"session_id":"aaaaaaaa-aaaa-4aaa-8aaa-000000000900"}',false);
  select public.complete_self_service_enrollment('Owner Example');
  select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','',false);`);
 await run('supabase/seed/fictional_members.sql');
 return {run,migrations};
}
test('Morning Prayer 2027 rules hold in the database',{timeout:180000},async()=>{
 const db=new PGlite();let passed=0;
 try{
  const {run,migrations}=await prepare(db,()=>passed++);
  // Re-applying the newest Morning Prayer migrations changes nothing and does not fail.
  for(const p of migrations.filter(p=>/morning_prayer/.test(p)&&p>'20261218'))await run('supabase/migrations/'+p);
  await run(checks);
  const expected=(await readFile(checks,'utf8')).match(/^select pg_temp\.(pass|denied)\(/gm)?.length??0;
  assert.ok(expected>0);
  assert.equal(passed,expected);
  console.log('Morning Prayer 2027 SQL assertions: '+passed);
 }finally{await db.close();}
});

// The switch rehearsal (docs/morning-prayer/SWITCH-RUNBOOK.md) on fictional data: the owner turns the module
// on, sets the joining window and the recurring link, loads a whole fictional 2027 year through the same
// reader the app uses, reviews it, saves it in parts, loads and publishes the PWP weeks, and a member's Home
// for the week of January 4 shows the gathering, its host, its reading and the current PWP week.
test('switch rehearsal: a whole fictional 2027 year loads through the review',{timeout:180000},async()=>{
 const db=new PGlite();
 const as=async(user:string|null)=>{await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
  user?['99999999-9999-4999-8999-'+user,JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+user})]:['','']);};
 const one=async<T>(sql:string,args:unknown[]=[])=>(await db.query<{v:T}>(sql,args)).rows[0].v;
 try{
  await prepare(db,()=>{});
  // Only existing fictional accounts can sign in. Include two host records with the same name.
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109) n where n<>102;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n where n<>102;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp_'||n from generate_series(101,109) n where n<>102;
   update public.members set display_name='Zed Twin'
    where id in ('44444444-4444-4444-8444-000000000108','44444444-4444-4444-8444-000000000109');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
   insert into mpg_private.series(module_id,name,enabled,timezone) select id,'Fictional Morning Prayer',true,'America/Los_Angeles' from app_private.app_modules
    where module_key='work-mission-prayer' and not exists(select 1 from mpg_private.series);
   update mpg_private.series set enabled=true;`);
  await as('000000000900');
  const meeting=async(action:object)=>{await db.query('select public.mpg_meeting_settings((select version from mpg_private.series),gen_random_uuid(),$1)',[action]);};
  await meeting({type:'set_window',windowMinutes:30});
  await meeting({type:'set_series_meeting',url:'https://zoom.us/j/12345678901?pwd=fictional.1'});
  // A fictional year: every weekday of 2027, hosts rotating, open dates, app days and a feast.
  const hosts=['B. Ava Example','Ben  Example','cara example','Zed Twin','VOLUNTEER','PRAY DAILY APP'];
  const lines=['Date,Host,Event,Daily Reading,Chapter Link,Chapter Title'];
  for(let t=Date.UTC(2027,0,1),i=0;t<Date.UTC(2028,0,1);t+=86400000){
   const d=new Date(t),day=d.getUTCDay();if(day===0||day===6)continue;
   lines.push((d.getUTCMonth()+1)+'/'+d.getUTCDate()+'/2027,'+hosts[i%hosts.length]+','+(i===40?'"Fictional Feast, day one"':'')+',Fictional '+(i+1)+',https://watv.org/fictional/'+(i+1)+'/,Fictional chapter '+(i+1));i++;
  }
  const schedule=parseSchedule(lines.join('\n'));
  assert.equal(schedule.rows.length,261);assert.deepEqual(schedule.problems,[]);
  type ReviewRow={status:string;match:string|null;reviewKey:string;hostId:string|null;hostConfirmed:boolean};
  type Saved={version:number;added:number;updated:number;unchanged:number};
  const preview=()=>one<{rows:ReviewRow[];missing:string[];version:number}>('select public.mpg_import_preview($1) v',[JSON.stringify(schedule.rows)]);
  const command=<T>(version:number,action:object,key=randomUUID())=>one<T>(
   'select public.mpg_import_command($1,$2,$3) v',[version,key,JSON.stringify(action)]);
  const reviewedParts=(rows:ReviewRow[])=>parts(schedule.rows.map((row,i)=>({row,reviewKey:rows[i].reviewKey})));
  const scheduleAction=(chunk:ReturnType<typeof reviewedParts>[number])=>({
   type:'schedule_import',rows:chunk.map(c=>c.row),reviewed:chunk.map(c=>c.reviewKey),checked:true,
  });

  const review=await preview();
  assert.equal(review.rows.filter(r=>r.status==='new').length,261);
  assert.deepEqual(review.missing,[]);
  assert.equal(review.rows.filter(r=>r.match==='member').length,3*44);
  assert.equal(review.rows[1].hostConfirmed,true,'January 4 host has no login and counts as confirmed');
  assert.equal(review.rows[3].match,'ambiguous');
  assert.equal(review.rows[3].hostId,null);
  assert.equal(review.rows[3].hostConfirmed,true,'an ambiguous name is kept as name only');

  const initialParts=reviewedParts(review.rows);
  const firstAction=scheduleAction(initialParts[0]);
  const key=randomUUID();
  const firstSave=await command<Saved>(review.version,firstAction,key);
  assert.equal(firstSave.added,62);
  assert.deepEqual(await command<Saved>(review.version,firstAction,key),firstSave,'retry after a lost response returns the same receipt');
  await assert.rejects(command(review.version,scheduleAction(initialParts[1])),{code:'40001'});
  const resumed=await preview();
  assert.equal(resumed.rows.filter(r=>r.status==='unchanged').length,62);
  assert.equal(resumed.rows.filter(r=>r.status==='new').length,199);
  let version=resumed.version,added=0;
  for(const chunk of reviewedParts(resumed.rows)){
   const saved=await command<Saved>(version,scheduleAction(chunk));
   version=saved.version;
   added+=saved.added;
  }
  assert.equal(added,199);
  const again=await preview();
  assert.equal(again.rows.length,261);
  assert.ok(again.rows.every(r=>r.status==='unchanged'),'reviewing the same year again finds zero changes');

  // A whole fictional PWP year. Card months follow Thursdays, with December 28 on January's card.
  const pwpLines=['Month,Week,Date,Weekly PWP #1,Weekly PWP #2,Monthly PWP #1,Monthly PWP #2,Monthly PWP #3'];
  const dayMs=86_400_000;
  let lastMonth=-1,week=0;
  for(let monday=Date.UTC(2026,11,28);monday<Date.UTC(2028,0,1);monday+=7*dayMs){
   const month=new Date(Math.max(monday+3*dayMs,Date.UTC(2027,0,1))).getUTCMonth()+1;
   week=month===lastMonth?week+1:1;
   lastMonth=month;
   for(let offset=0;offset<7;offset++){
    const date=new Date(monday+offset*dayMs).toISOString().slice(0,10);
    pwpLines.push([month,week+'W',date,'Fictional weekly A','Fictional weekly B','Fictional theme','Fictional quote','Fictional activity'].join(','));
   }
  }
  const pwpCsv=pwpLines.join('\n');
  const pwp=parsePwp(pwpCsv);
  assert.deepEqual(pwp.problems,[]);
  assert.equal(pwp.rows.length,53);
  assert.equal(pwp.rows[0].key,'pwp-2027-01-week-1');
  assert.equal(pwp.rows[0].startsOn,'2026-12-28');
  const drafts=await command<Saved>(version,{type:'pwp_import',weeks:pwp.rows,checked:true});
  assert.equal(drafts.added,53);
  const publish=await command<{version:number;published:number}>(drafts.version,{type:'publish_checked'});
  assert.equal(publish.published,53);
  const secondPwpReview=parsePwp(pwpCsv);
  assert.deepEqual(secondPwpReview,pwp);
  const retryDrafts=await command<Saved>(publish.version,{type:'pwp_import',weeks:secondPwpReview.rows,checked:true});
  assert.deepEqual([retryDrafts.added,retryDrafts.updated,retryDrafts.unchanged],[0,0,53]);
  assert.equal((await command<{published:number}>(retryDrafts.version,{type:'publish_checked'})).published,0);
  // A member's view of the first week.
  await as('000000000107');
  const home=await one<{occurrences:{date:string;host:string;hostConfirmed:boolean;startsAt:string;endsAt:string;verified:boolean;readingUrl:string}[];materials:{key:string;startsOn:string}[];capabilities:string[]}>("select public.mpg_live_home('2027-01-04','2027-01-08') v");
  const first=home.occurrences.find(o=>o.date==='2027-01-04')!;
  assert.ok(first&&first.verified,'Monday 2027-01-04 is on the schedule and confirmed');
  assert.equal(first.host,'Ben Example');
  assert.equal(first.hostConfirmed,true);
  assert.equal(new Date(first.startsAt).toISOString(),'2027-01-04T15:00:00.000Z');
  assert.equal(new Date(first.endsAt).toISOString(),'2027-01-04T15:30:00.000Z');
  assert.match(first.readingUrl,/^https:\/\/watv\.org\/fictional\//);
  assert.equal(home.occurrences.length,5);
  assert.ok(home.materials.some(m=>m.key==='pwp-2027-01-week-2'&&m.startsOn==='2027-01-04'));
  assert.ok(home.capabilities.includes('join_gathering')&&home.capabilities.includes('view_materials'));
  assert.equal(await one<number>("select count(*)::int v from mpg_private.occurrences where local_date between '2027-01-01' and '2027-12-31'"),261);
  assert.equal(await one<number>('select count(*)::int v from mpg_private.material_versions'),53);
  assert.equal(await one<number>('select count(*)::int v from mpg_private.material_publications'),53);
  const auditCounts=await one<Record<string,number>>(`select jsonb_object_agg(action,total) v from (
   select action,count(*)::int total from mpg_private.audit_events
   where action in ('schedule_import','pwp_import','publish_checked') group by action
  ) actions`);
  assert.deepEqual(auditCounts,{schedule_import:6,pwp_import:2,publish_checked:2},
   'the receipt replay and rejected stale part leave no extra audit events');
 }finally{await db.close();}
});
