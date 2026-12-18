// Real two-connection PostgreSQL races for Study Rooms. Local disposable cluster, fictional data only.
// The first writer holds its transaction open, the second is proved to be waiting, then both results are checked.
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'lvz-sr-')),port=process.env.LVZ_SR_RACE_PORT||'55478';
const bin=process.env.LVZ_POSTGRES_BIN||'/opt/homebrew/opt/postgresql@16/bin';
const args=['-h',dir,'-p',port,'postgres','-X','-At','-v','ON_ERROR_STOP=1'];
// PostgreSQL on macOS refuses to start without a valid locale in the environment.
const env={...process.env,LC_ALL:'en_US.UTF-8',LANG:'en_US.UTF-8'};
const run=(name,argv)=>execFileSync(join(bin,name),argv,{encoding:'utf8',stdio:'pipe',env});
const sql=query=>run('psql',[...args,'-c',query]).trim();
const id=(prefix,n)=>prefix+String(n).padStart(12,'0');
const uid=n=>id('99999999-9999-4999-8999-',n),sid=n=>id('aaaaaaaa-aaaa-4aaa-8aaa-',n),mid=n=>id('44444444-4444-4444-8444-',n),resource=n=>id('92000000-0000-4000-8000-',n);
const tomorrow=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date(Date.now()+86400000));
const actor=n=>`select set_config('request.jwt.claim.sub','${uid(n)}',false),set_config('request.jwt.claims','${JSON.stringify({session_id:sid(n)})}',false);set role authenticated;`;
const command=value=>`select public.study_room_command('${JSON.stringify({requestId:randomUUID(),...value})}'::jsonb);`;
const book=(rooms,start,end)=>command({action:'reserve',resourceIds:rooms.map(resource),day:tomorrow,start,end,purpose:'other',detail:'Fictional study'});
const execAsync=query=>new Promise((resolve,reject)=>{
 const p=spawn(join(bin,'psql'),[...args,'-c',query],{stdio:['ignore','pipe','pipe'],env});
 let output='';p.stdout.on('data',x=>{output+=x;});p.stderr.on('data',x=>{output+=x;});
 p.on('error',reject);p.on('close',code=>resolve({code,output}));
});
async function until(query,label){
 for(let i=0;i<80;i++){if(sql(query)==='1')return;await new Promise(r=>setTimeout(r,50));}
 throw Error('Timed out waiting: '+label);
}
async function race(first,second){
 const writer=execAsync("set application_name='sr-writer';begin;"+first+'select pg_sleep(1.2);commit;');
 await until("select count(*) from pg_stat_activity where application_name='sr-writer' and wait_event='PgSleep'",'writer holds its transaction');
 const contender=execAsync("set application_name='sr-contender';"+second);
 await until("select count(*) from pg_stat_activity where application_name='sr-contender' and wait_event_type='Lock'",'contender waits');
 return Promise.all([writer,contender]);
}
const confirmed=()=>sql("select count(*) from app_private.study_bookings where state='confirmed'");
let started=false;
try{
 run('initdb',['-D',join(dir,'pg'),'-A','trust','--no-instructions']);
 run('pg_ctl',['-D',join(dir,'pg'),'-l',join(dir,'postgres.log'),'-o',`-k ${dir} -p ${port} -c listen_addresses=''`,'-w','start']);started=true;
 const skip=/contacts_private_owner_pilot|worship_duty_(live_activation|live_setup|operations)/;
 const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&!skip.test(p)).sort().map(p=>'supabase/migrations/'+p);
 for(const path of ['supabase/tests/bootstrap.sql',...migrations,'supabase/seed/fictional_members.sql'])run('psql',[...args,'-q','-f',path]);
 sql(`${[101,102,107].map(n=>`insert into auth.users(id,email,email_confirmed_at) values('${uid(n)}','race-${n}@example.invalid',now());
  insert into auth.sessions(id,user_id,created_at) values('${sid(n)}','${uid(n)}',now()-interval '1 hour');
  insert into app_private.account_links(member_id,auth_user_id,username) values('${mid(n)}','${uid(n)}','race_${n}');`).join('\n')}
  update app_private.app_modules set status='approved',approved_at=now() where module_key='study-rooms';
  update app_private.study_booking_activation set bookings_open=true,first_book_day='2000-01-02',old_last_day='2000-01-01';delete from app_private.study_service_blocks;`);

 let [a,b]=await race(actor(107)+book([1],720,780),actor(102)+book([1],750,810));
 assert.equal(a.code,0,a.output);assert.notEqual(b.code,0);assert.match(b.output,/no longer available/);assert.equal(confirmed(),'1');
 console.log('PASS: two members book overlapping times at once; one booking is saved');

 [a,b]=await race(actor(107)+book([2,11],720,780),actor(102)+book([3,11],720,780));
 assert.equal(a.code,0,a.output);assert.notEqual(b.code,0);assert.equal(confirmed(),'2');
 assert.equal(sql(`select count(*) from app_private.study_slots where resource_id='${resource(3)}'`),'0');
 console.log('PASS: a shared whiteboard refuses the second combined booking, and its room stays free');

 // Without the booking function at all, the table still refuses the second row.
 const slot=()=>`insert into app_private.study_slots(resource_id,book_day,minute,booking_id) select '${resource(1)}','${tomorrow}',900,id from app_private.study_bookings where member_id='${mid(107)}' and resource_id='${resource(1)}';`;
 [a,b]=await race(slot(),slot());
 assert.equal(a.code,0,a.output);assert.notEqual(b.code,0);assert.match(b.output,/duplicate key/);
 console.log('PASS: the slot table itself refuses a second booking of the same half-hour');

 // Priority takeover: two members take the same Other booking at once. One wins; the other is told it changed.
 sql(`update app_private.study_booking_activation set takeover_on=true;delete from app_private.study_slots;delete from app_private.study_booking_resources;`);
 sql(actor(101)+book([1],900,960));
 for(const n of [2,3,4])sql(actor(101)+command({action:'reserve',resourceIds:[resource(n)],day:tomorrow,start:900,end:960,purpose:'contact',detail:'Fictional contact'}));
 const preview=n=>JSON.parse(sql(actor(n)+command({action:'takeover_preview',resourceIds:[resource(1)],day:tomorrow,start:900,end:960,purpose:'contact'})).split('\n').pop());
 const take=(n,p)=>actor(n)+command({action:'takeover',resourceIds:p.resourceIds,day:tomorrow,start:900,end:960,purpose:'contact',detail:'Fictional contact',planToken:p.planToken});
 const [p107,p102]=[preview(107),preview(102)];
 [a,b]=await race(take(107,p107),take(102,p102));
 assert.equal(a.code,0,a.output);assert.notEqual(b.code,0);assert.match(b.output,/cannot give way|changed/);
 assert.equal(sql("select count(*) from app_private.study_bookings where state='cancelled' and cancel_reason='Replaced by a priority booking'"),'1');
 assert.equal(sql("select count(*) from app_private.study_notices where kind='replaced'"),'1');
 console.log('PASS: two members take the same booking at once; one takeover is saved and the bumped member is told once');
}finally{
 if(started)try{run('pg_ctl',['-D',join(dir,'pg'),'-m','immediate','-w','stop']);}catch{/* already stopped */}
 await rm(dir,{recursive:true,force:true});
}
