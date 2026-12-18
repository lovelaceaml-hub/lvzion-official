import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

// Our Group retry log keeps only a fingerprint (migration 20261218010000_our_group_receipt_digest).
// Real migrations and the fictional seed only; never connects to Supabase or any hosted service.
const target='20261218010000_our_group_receipt_digest.sql';
const mid=(n:number)=>'44444444-4444-4444-8444-'+String(n).padStart(12,'0');
const groupA='22222222-2222-4222-8222-000000000001';
const GINA=107;

test('Our Group receipts: typed text purged, fingerprint kept, retries still safe',async()=>{
 const db=new PGlite();let checks=0;
 const ok=(v:unknown,msg?:string)=>{assert(v,msg);checks++;};
 const eq=(a:unknown,b:unknown,msg?:string)=>{assert.deepEqual(a,b,msg);checks++;};
 const call=async<T>(fn:string,command:Record<string,unknown>):Promise<T>=>db.transaction(async tx=>{
  await tx.query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
   ['99999999-9999-4999-8999-'+String(GINA).padStart(12,'0'),JSON.stringify({session_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(GINA).padStart(12,'0')})]);
  await tx.exec('set local role authenticated');
  return (await tx.query<{v:T}>(`select public.${fn}($1::jsonb) v`,[JSON.stringify(command)])).rows[0].v;
 });
 const day=async()=>(await db.query<{d:string}>("select to_char(app_private.gg_today(),'YYYY-MM-DD') d")).rows[0].d;
 const secret='Fictional private note 7Q';
 try{
  const all=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  ok(all.includes(target),'migration present');
  const before=all.filter(p=>p<target),after=all.filter(p=>p>target);
  for(const path of ['supabase/tests/bootstrap.sql',...before.map(p=>'supabase/migrations/'+p),'supabase/seed/fictional_members.sql']){
   try{await db.exec(await readFile(path,'utf8'));}catch(e){throw Error(path+': '+(e as Error).message);}
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) values('99999999-9999-4999-8999-${String(GINA).padStart(12,'0')}','gg-${GINA}@example.invalid',now()-interval '1 day');
   insert into auth.sessions(id,user_id,created_at) values('aaaaaaaa-aaaa-4aaa-8aaa-${String(GINA).padStart(12,'0')}','99999999-9999-4999-8999-${String(GINA).padStart(12,'0')}',now()-interval '1 hour');
   insert into app_private.account_links(member_id,auth_user_id,username) values('${mid(GINA)}','99999999-9999-4999-8999-${String(GINA).padStart(12,'0')}','gg_${GINA}');`);

  // Before: both command functions store the full typed text.
  const logCmd={op:'log.save',requestId:randomUUID(),logId:null,expectedVersion:null,date:await day(),preachingTimes:1,preachingMinutes:30,peoplePreached:2,studies:0,fruits:0,note:secret};
  const careCmd={op:'care.save',requestId:randomUUID(),careId:null,expectedVersion:null,groupId:groupA,kind:'prayer',aboutMemberId:null,title:'Fictional care title',details:secret,visibility:'group'};
  const logResult=await call<{id:string}>('group_goals_command',logCmd);
  const careResult=await call<{id:string}>('group_hub_command',careCmd);
  const stored=await db.query<{n:number}>(`select count(*)::int n from app_private.gg_receipts where command::text like '%${secret}%'`);
  eq(stored.rows[0].n,2,'old log keeps typed text');

  for(const p of [target,...after]) await db.exec(await readFile('supabase/migrations/'+p,'utf8'));

  // After: no command column, no typed text anywhere in the table, a fingerprint per receipt.
  const cols=await db.query<{column_name:string}>("select column_name from information_schema.columns where table_schema='app_private' and table_name='gg_receipts' order by column_name");
  eq(cols.rows.map(r=>r.column_name),['actor_id','command_digest','created_at','request_id','result']);
  const leak=await db.query<{n:number}>(`select count(*)::int n from app_private.gg_receipts r where r::text like '%${secret}%' or r::text like '%Fictional care title%'`);
  eq(leak.rows[0].n,0,'typed text purged');
  const digests=await db.query<{n:number}>("select count(*)::int n from app_private.gg_receipts where command_digest ~ '^[0-9a-f]{64}$'");
  eq(digests.rows[0].n,2);

  // A retry of an old request still returns the first answer; changed content under the same id is refused.
  eq(await call('group_goals_command',logCmd),logResult,'old retry matches');
  eq(await call('group_hub_command',careCmd),careResult,'old hub retry matches');
  await assert.rejects(call('group_goals_command',{...logCmd,note:'changed'}),(e:unknown)=>(e as {code?:string}).code==='22023');checks++;
  await assert.rejects(call('group_hub_command',{...careCmd,details:'changed'}),(e:unknown)=>(e as {code?:string}).code==='22023');checks++;

  // New commands store only the fingerprint and behave the same on retry.
  const fresh={...careCmd,requestId:randomUUID(),title:'Second fictional title'};
  const freshResult=await call<{id:string}>('group_hub_command',fresh);
  eq(await call('group_hub_command',fresh),freshResult,'new retry matches');
  await assert.rejects(call('group_hub_command',{...fresh,title:'Other'}),(e:unknown)=>(e as {code?:string}).code==='22023');checks++;
  const row=await db.query<{d:string}>('select command_digest d from app_private.gg_receipts where request_id=$1',[fresh.requestId]);
  const expected=await db.query<{d:string}>("select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') d",[JSON.stringify(fresh)]);
  eq(row.rows[0].d,expected.rows[0].d);
  const items=await db.query<{n:number}>('select count(*)::int n from app_private.gg_care');
  eq(items.rows[0].n,2,'the care items themselves are untouched');

  // The functions no longer mention the dropped column, and members still cannot read the table.
  const defs=await db.query<{n:number}>("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app_private' and p.proname in ('group_goals_command','group_hub_command') and p.prosrc like '%rc.command_digest%' and p.prosrc not like '%rc.command<>%'");
  eq(defs.rows[0].n,2);
  await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query('select * from app_private.gg_receipts');}));checks++;
  ok(checks>=14);
 }finally{await db.close();}
});
