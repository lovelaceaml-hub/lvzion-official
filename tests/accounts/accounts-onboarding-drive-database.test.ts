import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('onboarding match list, avatar initials and the owner safeguard hold in the database',async()=>{
 const db=new PGlite();let passed=0;
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort().map(p=>'supabase/migrations/'+p);
  const latest='supabase/migrations/20261218020000_accounts_onboarding_drive.sql';
  const placement='supabase/migrations/20261224041000_onboarding_match_placement.sql';
  // Replay the original definitions, then restore the current projection before checking it.
  for(const path of ['supabase/tests/bootstrap.sql',...migrations,latest,placement,'supabase/seed/fictional_members.sql','supabase/tests/accounts_onboarding_drive.sql']){
   try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('DRIVE PASS:'))passed++;}});}
   catch(e){const error=e as Error&{code?:string};throw Error(path+': '+error.message+' ['+error.code+'] after '+passed+' passes');}
  }
  assert.equal(passed,(await readFile('supabase/tests/accounts_onboarding_drive.sql','utf8')).match(/^select pg_temp\.(pass|denied)\(/gm)?.length);
 }finally{await db.close();}
});
