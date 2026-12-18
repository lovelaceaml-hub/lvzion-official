import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {parsePwp,parseSchedule,parts} from '../lib/morning-prayer/import.ts';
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
  // Fictional members can sign in, like members invited before the switch.
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp-'||n||'@example.invalid',now()-interval '1 day' from generate_series(101,109) n;
   insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()-interval '1 hour' from generate_series(101,109) n;
   insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'mp_'||n from generate_series(101,109) n;
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key='work-mission-prayer';
   insert into mpg_private.series(module_id,name,enabled,timezone) select id,'Fictional Morning Prayer',true,'America/Los_Angeles' from app_private.app_modules
    where module_key='work-mission-prayer' and not exists(select 1 from mpg_private.series);
   update mpg_private.series set enabled=true;`);
  await as('000000000900');
  const meeting=async(action:object)=>{await db.query('select public.mpg_meeting_settings((select version from mpg_private.series),gen_random_uuid(),$1)',[action]);};
  await meeting({type:'set_window',windowMinutes:30});
  await meeting({type:'set_series_meeting',url:'https://zoom.us/j/12345678901?pwd=fictional.1'});
  // A fictional year: every weekday of 2027, hosts rotating, open dates, app days and a feast.
  const hosts=['B. Ava Example','Ben  Example','cara example','Outside Visitor','VOLUNTEER','PRAY DAILY APP'];
  const lines=['Date,Host,Event,Daily Reading,Chapter Link,Chapter Title'];
  for(let t=Date.UTC(2027,0,1),i=0;t<Date.UTC(2028,0,1);t+=86400000){
   const d=new Date(t),day=d.getUTCDay();if(day===0||day===6)continue;
   lines.push((d.getUTCMonth()+1)+'/'+d.getUTCDate()+'/2027,'+hosts[i%hosts.length]+','+(i===40?'"Fictional Feast, day one"':'')+',Fictional '+(i+1)+',https://watv.org/fictional/'+(i+1)+'/,Fictional chapter '+(i+1));i++;
  }
  const schedule=parseSchedule(lines.join('\n'));
  assert.equal(schedule.rows.length,261);assert.deepEqual(schedule.problems,[]);
  const review=await one<{rows:{status:string;match:string|null;reviewKey:string}[];missing:string[];version:number}>('select public.mpg_import_preview($1) v',[JSON.stringify(schedule.rows)]);
  assert.equal(review.rows.filter(r=>r.status==='new').length,261);assert.deepEqual(review.missing,[]);
  assert.equal(review.rows.filter(r=>r.match==='member').length,3*44);
  let version=review.version,added=0;
  for(const chunk of parts(schedule.rows.map((row,i)=>({row,key:review.rows[i].reviewKey})))){
   const saved=await one<{version:number;added:number}>('select public.mpg_import_command($1,gen_random_uuid(),$2) v',[version,JSON.stringify({type:'schedule_import',rows:chunk.map(c=>c.row),reviewed:chunk.map(c=>c.key),checked:true})]);
   version=saved.version;added+=saved.added;
  }
  assert.equal(added,261);
  const again=await one<{rows:{status:string}[]}>('select public.mpg_import_preview($1) v',[JSON.stringify(schedule.rows)]);
  assert.ok(again.rows.every(r=>r.status==='unchanged'),'loading the same year again changes nothing');
  // PWP: one row per day for January 2027, week 1 starting on December 28 under January's card.
  const pwpLines=['Month,Week,Date,Weekly PWP #1,Weekly PWP #2,Monthly PWP #1,Monthly PWP #2,Monthly PWP #3'];
  for(let t=Date.UTC(2026,11,28),w=1;w<=5;w++)for(let k=0;k<7;k++,t+=86400000){const d=new Date(t);
   pwpLines.push('1,'+w+'W,'+(d.getUTCMonth()+1)+'/'+d.getUTCDate()+'/'+d.getUTCFullYear()+',Fictional weekly '+w+'a,Fictional weekly '+w+'b,Fictional theme,Fictional quote,Fictional activity');}
  const pwp=parsePwp(pwpLines.join('\n'));
  assert.equal(pwp.rows.length,5);assert.equal(pwp.rows[0].key,'pwp-2027-01-week-1');assert.equal(pwp.rows[0].startsOn,'2026-12-28');
  version=(await one<{version:number}>('select public.mpg_import_command($1,gen_random_uuid(),$2) v',[version,JSON.stringify({type:'pwp_import',weeks:pwp.rows,checked:true})])).version;
  assert.equal((await one<{published:number}>('select public.mpg_import_command($1,gen_random_uuid(),$2) v',[version,'{"type":"publish_checked"}'])).published,5);
  // A member's view of the first week.
  await as('000000000107');
  const home=await one<{occurrences:{date:string;host:string;verified:boolean;readingUrl:string}[];materials:{key:string;startsOn:string}[];capabilities:string[]}>("select public.mpg_live_home('2027-01-04','2027-01-08') v");
  const first=home.occurrences.find(o=>o.date==='2027-01-04')!;
  assert.ok(first&&first.verified,'Monday 2027-01-04 is on the schedule and confirmed');
  assert.match(first.readingUrl,/^https:\/\/watv\.org\/fictional\//);
  assert.equal(home.occurrences.length,5);
  assert.ok(home.materials.some(m=>m.key==='pwp-2027-01-week-2'&&m.startsOn==='2027-01-04'));
  assert.ok(home.capabilities.includes('join_gathering')&&home.capabilities.includes('view_materials'));
  assert.equal(await one<number>("select count(*)::int v from mpg_private.occurrences where local_date between '2027-01-01' and '2027-12-31'"),261);
  assert.equal(await one<number>("select count(*)::int v from mpg_private.audit_events a where a.action in ('schedule_import','pwp_import','publish_checked')"),7);
 }finally{await db.close();}
});
