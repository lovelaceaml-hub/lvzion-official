import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {ownRooms} from '../lib/continuous-display/rooms.ts';

test('grace, privacy, lobby TV and owner settings hold in the database',async()=>{
 const db=new PGlite();let passed=0,tv='';
 try{
  const migrations=(await readdir('supabase/migrations')).filter(p=>p.endsWith('.sql')&&p!=='20261014224708_contacts_private_owner_pilot_v1.sql'&&!/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort().map(p=>'supabase/migrations/'+p);
  for(const path of ['supabase/tests/bootstrap.sql',...migrations,'supabase/seed/fictional_members.sql','supabase/tests/study_rooms_ready.sql']){
   if(path.startsWith('supabase/tests/study_'))await db.exec('update app_private.study_booking_activation set bookings_open=true,first_book_day=\'2000-01-02\',old_last_day=\'2000-01-01\' where id');
   try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('READY PASS:'))passed++;if(n.message?.startsWith('READY TV: '))tv=n.message.slice(10);}});}
   catch(e){const error=e as Error&{code?:string};throw Error(path+': '+error.message+' ['+error.code+']');}
  }
  assert(passed>=37,'Expected 37+ assertions; got '+passed);
  const value=JSON.parse(tv),rooms=ownRooms(value,value.date);
  assert.equal(rooms.bookings.length,4);
  assert.throws(()=>ownRooms(value,'2026-01-01'),/Unexpected/);
 }finally{await db.close();}
});
