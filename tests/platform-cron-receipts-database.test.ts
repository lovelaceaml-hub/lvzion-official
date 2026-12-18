import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('cron receipts are restricted to service role, bounded and preserve last success',async()=>{
 const db=new PGlite();
 const record=`select public.lvz_cron_receipt_record('talk-maintenance',$1,$2,$3,$4,$5)`;
 try{
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema app_private; grant usage on schema app_private to service_role;');
  const migration='supabase/migrations/20261218180000_platform_cron_receipts.sql';
  await db.exec(await readFile(existsSync(migration)?migration:'tests/fixtures/platform-cron-receipts.sql','utf8'));
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(db.query(record,['2027-01-01T10:30:00Z','succeeded',1,0,0]),{code:'42501'});
   await assert.rejects(db.query('select * from app_private.platform_cron_receipts'),{code:'42501'});
   await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await db.query(record,['2027-01-01T10:30:00Z','succeeded',1,0,0]);
  await db.query(record,['2027-01-02T10:30:00Z','partial',4,null,1]);
  await db.query(record,['2027-01-01T10:35:00Z','succeeded',2,0,0]);
  const rows=await db.query(`select outcome,completed,failed,waiting,
   last_success_at='2027-01-01 10:35:00Z'::timestamptz as success_kept
   from app_private.platform_cron_receipts`);
  assert.deepEqual(rows.rows,[{outcome:'partial',completed:4,failed:null,waiting:1,success_kept:true}]);
  await assert.rejects(db.query(record,['2027-01-03T10:30:00Z','succeeded',-1,0,0]),{code:'23514'});
  await assert.rejects(db.query(`select public.lvz_cron_receipt_record('unknown','2027-01-01','succeeded',0,0,0)`),{code:'23514'});
 }finally{await db.close();}
});
