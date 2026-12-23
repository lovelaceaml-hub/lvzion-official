import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('sign-in limits and suggested matches hold in the database',async()=>{
 const db=new PGlite();let passed=0;
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort().map(p=>'supabase/migrations/'+p);
  // The migration runs twice: applying it again changes nothing and does not fail.
  const latest='supabase/migrations/20261225010000_first_sign_in.sql';
  for(const path of ['supabase/tests/bootstrap.sql',...migrations,latest,'supabase/seed/fictional_members.sql','supabase/tests/first_sign_in.sql']){
   try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('FIRST PASS:'))passed++;}});}
   catch(e){const error=e as Error&{code?:string};throw Error(path+': '+error.message+' ['+error.code+'] after '+passed+' passes');}
  }
  assert.equal(passed,(await readFile('supabase/tests/first_sign_in.sql','utf8')).match(/^select pg_temp\.(pass|says)\(/gm)?.length);
 }finally{await db.close();}
});
