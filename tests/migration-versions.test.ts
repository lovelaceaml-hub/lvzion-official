import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';

// Supabase records a migration by its version, so two files with the same version would clash on release.
// On 2026-12-18 two branches picked the same version twice; this keeps that from reaching main again.
test('every migration has its own version',()=>{
 const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql'));
 const seen=new Map<string,string>();
 for(const f of files){
  const version=/^(\d{14})_[a-z0-9_]+\.sql$/.exec(f)?.[1];
  assert.ok(version,`${f} should be named <14-digit version>_<name>.sql`);
  assert.ok(!seen.has(version),`${f} and ${seen.get(version)} share version ${version}`);
  seen.set(version,f);
 }
});
