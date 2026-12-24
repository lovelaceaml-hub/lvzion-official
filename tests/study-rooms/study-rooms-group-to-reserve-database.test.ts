import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const functions=['study_room_command(jsonb)','study_room_schedule(date)'];
test('a new time needs a group, leaders and managers keep booking, existing bookings stay, and the undo restores the earlier rules',async()=>{
 const db=new PGlite();let passed=0;
 const source=async()=>Promise.all(functions.map(async f=>(await db.query<{d:string}>(`select pg_get_functiondef('app_private.${f}'::regprocedure) d`)).rows[0]!.d));
 const run=async(path:string)=>{
  try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('GROUP PASS:'))passed++;}});}
  catch(e){const error=e as Error&{code?:string};throw Error(path+': '+error.message+' ['+error.code+']');}
 };
 try{
  const rule='20261226020000_study_rooms_group_to_reserve.sql';
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p<=rule&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  await run('supabase/tests/bootstrap.sql');
  for(const p of migrations.slice(0,-1))await run('supabase/migrations/'+p);
  assert.equal(migrations.at(-1),rule);
  const before=await source();
  await run('supabase/migrations/'+rule);
  await run('supabase/seed/fictional_members.sql');
  const file='supabase/tests/study_rooms_group_to_reserve.sql';
  await run(file);
  assert.equal(passed,(await readFile(file,'utf8')).match(/^select pg_temp\.(pass|refused)\(/gm)?.length);
  await run('scripts/rollback/study-rooms-group-to-reserve.sql');
  assert.deepEqual(await source(),before);
 }finally{await db.close();}
});
