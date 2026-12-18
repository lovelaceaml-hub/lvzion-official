import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Morning Prayer ready for 2027: member view, recurring link, hosting rules, date details and import.
// Every migration in order on a disposable PGlite database, a fictional verified owner, fictional members.
const ownerActivated=/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/;
const checks='supabase/tests/morning_prayer_2027.sql';
test('Morning Prayer 2027 rules hold in the database',{timeout:180000},async()=>{
 const db=new PGlite();let passed=0;
 const run=async(path:string)=>{
  try{await db.exec(await readFile(path,'utf8'),{onNotice:n=>{if(n.message?.startsWith('MP PASS:'))passed++;}});}
  catch(e){const err=e as Error&{code?:string};throw Error(path+': '+err.message+' ['+err.code+'] after '+passed+' passes');}
 };
 try{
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
  // Re-applying the newest Morning Prayer migrations changes nothing and does not fail.
  for(const p of migrations.filter(p=>/morning_prayer/.test(p)&&p>'20261218'))await run('supabase/migrations/'+p);
  await run(checks);
  const expected=(await readFile(checks,'utf8')).match(/^select pg_temp\.(pass|denied)\(/gm)?.length??0;
  assert.ok(expected>0);
  assert.equal(passed,expected);
  console.log('Morning Prayer 2027 SQL assertions: '+passed);
 }finally{await db.close();}
});
