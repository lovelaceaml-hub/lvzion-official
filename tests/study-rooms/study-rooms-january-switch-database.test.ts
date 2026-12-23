// The approved January 1, 2027 switch, rehearsed on its real dates with fictional records.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('the January 1 switch holds on its real dates',async()=>{
 const db=new PGlite();let passed=0;
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort().map(p=>'supabase/migrations/'+p);
  const file='supabase/tests/study_rooms_january_switch.sql';
  for(const path of ['supabase/tests/bootstrap.sql',...migrations,'supabase/seed/fictional_members.sql',file]){
   try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('JANUARY PASS:'))passed++;}});}
   catch(e){const error=e as Error&{code?:string};throw Error(path+': '+error.message+' ['+error.code+']');}
  }
  assert.equal(passed,(await readFile(file,'utf8')).match(/^select pg_temp\.(pass|refused)\(/gm)?.length);
 }finally{await db.close();}
});
