#!/usr/bin/env node
// Home crowd check: what the database does when many members open Home at once.
// FICTIONAL DATA ONLY on a disposable local PostgreSQL. Never connects to Supabase or any hosted service.
// Not part of npm test. Run it on its own:
//   node scripts/home-crowd-check.mjs [--members 75] [--pool 15] [--cpus 2] [--without <migration file>]
// It builds a church shaped like the hosted one (about 80 Talk spaces, 75 members with logins, 21 leaders),
// then replays the database reads behind one Home open for every member: first all at the same moment
// through a pool of connections (the way the API reaches the database), then spread over three minutes.
// --without leaves one migration out, to compare before and after a change.
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const arg=(name,fallback)=>{const i=process.argv.indexOf('--'+name);return i>=0?process.argv[i+1]:fallback;};
const keep=process.argv.includes('--keep');
const MEMBERS=Number(arg('members',75)),POOL=Number(arg('pool',15)),CPUS=Number(arg('cpus',2)),without=arg('without','');
const bin=process.env.LVZ_POSTGRES_BIN||'';
const tool=name=>bin?join(bin,name):name;
const dir=await mkdtemp(join(tmpdir(),'lvz-home-crowd-')),port='55481';
const base=['-h',dir,'-p',port,'postgres'];
const run=(name,argv,options={})=>execFileSync(tool(name),argv,{encoding:'utf8',stdio:'pipe',maxBuffer:1<<26,...options});
const sql=query=>run('psql',[...base,'-X','-At','-q','-v','ON_ERROR_STOP=1','-c',query]).trim();
const file=path=>run('psql',[...base,'-X','-q','-v','ON_ERROR_STOP=1','-f',path]);
const pad="lpad(n::text,12,'0')";

// One Home open: the reads behind the header, Home and its cards. Each API request checks the member first.
const reads=[
 ['initials','select public.member_initials()'],
 ['talk dot','select public.talk_unread()'],
 ['workspace','select public.member_workspace()'],
 ['apps','select public.member_module_home()'],
 ['announcements','select public.announcements_workspace()'],
 ['rooms today','select public.study_room_schedule(current_date)'],
 ["mother's love","select public.ml_feed_member(null,null)"],
 ['talk activity','select public.talk_activity()'],
];
const asMember=`select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-'||lpad(:m::text,12,'0'),true),set_config('request.jwt.claims','{"session_id":"aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(:m::text,12,'0')||'"}',true);`;
const script=`\\set m random(1,${MEMBERS})\n`+reads.map(([,read])=>`begin;\n${asMember}\nset local role authenticated;\nselect public.my_membership_id();\n${read};\ncommit;`).join('\n')+'\n';

function parse(output){
 const number=pattern=>Number(output.match(pattern)?.[1]??NaN);
 const perRead=[...output.matchAll(/^\s+([\d.]+)\s+\d+\s+(select public\.[a-z_]+)\(/gm)].map(m=>[m[2].replace('select public.',''),Number(m[1])]);
 return{average:number(/latency average = ([\d.]+) ms/),tps:number(/tps = ([\d.]+)/),perRead};
}

let started=false;
try{
 run('initdb',['-D',join(dir,'pg'),'-A','trust','--no-instructions']);
 // The hosted database is a small shared machine; taskset holds the local one to the same number of cores.
 const start=['-D',join(dir,'pg'),'-l',join(dir,'postgres.log'),'-o',`-k ${dir} -p ${port} -c listen_addresses='' -c max_connections=120 -c shared_buffers=256MB -c jit=off`,'-w','start'];
 try{execFileSync('taskset',['-c','0-'+(CPUS-1),tool('pg_ctl'),...start],{stdio:'pipe'});}catch{run('pg_ctl',start);}
 started=true;
 const skip=/^20261014224708_contacts_private_owner_pilot_v1\.sql$|worship_duty_(live_activation|live_setup|operations)/;
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)&&p!==without).sort();
 file('supabase/tests/bootstrap.sql');
 for(const name of migrations)file('supabase/migrations/'+name);
 // 10 groups of 6 units (70 spaces, plus any department rooms), members spread evenly, a login for everyone.
 sql(`
  insert into public.age_categories(id,name) values('11111111-1111-4111-8111-000000000001','Crowd Category');
  insert into public.church_groups(id,age_category_id,name) select ('22222222-2222-4222-8222-'||${pad})::uuid,'11111111-1111-4111-8111-000000000001','Crowd Group '||n from generate_series(1,10) n;
  insert into public.church_units(id,group_id,name) select ('33333333-3333-4333-8333-'||${pad})::uuid,('22222222-2222-4222-8222-'||lpad(((n-1)%10+1)::text,12,'0'))::uuid,'Crowd Unit '||n from generate_series(1,60) n;
  insert into public.members(id,display_name,status) select ('44444444-4444-4444-8444-'||${pad})::uuid,'Crowd Member '||n,'active' from generate_series(1,${MEMBERS}) n;
  insert into public.member_placements(id,member_id,group_id,unit_id,started_at)
   select gen_random_uuid(),('44444444-4444-4444-8444-'||${pad})::uuid,('22222222-2222-4222-8222-'||lpad(((n-1)%10+1)::text,12,'0'))::uuid,
    ('33333333-3333-4333-8333-'||lpad(((n-1)%60+1)::text,12,'0'))::uuid,now()-interval '10 days' from generate_series(1,${MEMBERS}) n;
  insert into auth.users(id,email,email_confirmed_at) select ('99999999-9999-4999-8999-'||${pad})::uuid,'crowd-'||n||'@example.invalid',now()-interval '1 day' from generate_series(1,${MEMBERS}) n;
  insert into auth.sessions(id,user_id,created_at) select ('aaaaaaaa-aaaa-4aaa-8aaa-'||${pad})::uuid,('99999999-9999-4999-8999-'||${pad})::uuid,now()-interval '1 hour' from generate_series(1,${MEMBERS}) n;
  insert into app_private.account_links(member_id,auth_user_id,username) select ('44444444-4444-4444-8444-'||${pad})::uuid,('99999999-9999-4999-8999-'||${pad})::uuid,'crowd_'||n from generate_series(1,${MEMBERS}) n;
  insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) select ('44444444-4444-4444-8444-'||${pad})::uuid,'group_leader',('22222222-2222-4222-8222-'||${pad})::uuid,now()-interval '1 day' from generate_series(1,10) n;
  insert into app_private.role_assignments(member_id,role_key,unit_id,appointed_at) select ('44444444-4444-4444-8444-'||${pad})::uuid,'unit_leader',('33333333-3333-4333-8333-'||${pad})::uuid,now()-interval '1 day' from generate_series(11,21) n;
  update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now());
  analyze;`);
 const shape=sql(`select (select count(*) from app_private.talk_spaces)||' Talk spaces, '||(select count(*) from public.members)||' members, '||(select count(*) from app_private.talk_messages)||' Talk messages'`);
 await writeFile(join(dir,'home.sql'),script);
 // --keep leaves the database running for a closer look and prints how to reach it.
 if(keep){console.log('Kept: psql -h '+dir+' -p '+port+' postgres');started=false;process.exit(0);}
 const bench=extra=>parse(run('pgbench',[...base,'-n','-r','-f',join(dir,'home.sql'),...extra]));
 bench(['-c','1','-t','3']); // warm the caches
 const alone=bench(['-c','1','-t','20']);
 const each=Math.ceil(MEMBERS/POOL);
 const burst=bench(['-c',String(POOL),'-j','4','-t',String(each)]);
 const spread=bench(['-c',String(POOL),'-j','4','-T','180','--rate',(MEMBERS/180).toFixed(3)]);
 const result={checked:new Date().toISOString(),without:without||null,shape,cores:CPUS,pool:POOL,members:MEMBERS,
  oneAtATime:{homeOpenMs:alone.average,readsMs:Object.fromEntries(alone.perRead)},
  allAtOnce:{homeOpens:each*POOL,homeOpenMs:burst.average,secondsForEveryone:+(each*POOL/burst.tps).toFixed(1),readsMs:Object.fromEntries(burst.perRead)},
  overThreeMinutes:{homeOpenMs:spread.average}};
 console.log(JSON.stringify(result,null,1));
}finally{
 if(started)try{run('pg_ctl',['-D',join(dir,'pg'),'-m','immediate','stop']);}catch{/* already stopped */}
 if(!keep)await rm(dir,{recursive:true,force:true});
}
