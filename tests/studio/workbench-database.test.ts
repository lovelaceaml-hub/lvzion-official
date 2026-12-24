import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const owner = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', member = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const ownerSession = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', memberSession = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const draft = 'cccccccc-cccc-4ccc-8ccc-000000000001', version = 'cccccccc-cccc-4ccc-8ccc-000000000002', request = 'cccccccc-cccc-4ccc-8ccc-000000000003';

test('The Studio workbench store is closed to everyone but the owner', async t => {
 const db = new PGlite();
 try {
  const migrations = (await readdir('supabase/migrations')).filter(file =>
   file.endsWith('.sql') && !/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/.test(file)).sort();
  for (const path of ['supabase/tests/bootstrap.sql', ...migrations.map(file => 'supabase/migrations/' + file)]) {
   try { await db.exec(await readFile(path, 'utf8')); } catch (error) { throw new Error(path, {cause: error}); }
  }
  await db.exec(`
   insert into auth.users(id,email,email_confirmed_at) values ('${owner}','owner@example.invalid',now()), ('${member}','member@example.invalid',now());
   insert into auth.sessions(id,user_id) values ('${ownerSession}','${owner}'), ('${memberSession}','${member}');
   update app_private.enrollment_settings set enabled=true,allowed_email_domains=array['example.invalid'],owner_email='owner@example.invalid';`);
  const as = async (role: 'authenticated' | 'anon' | 'service_role', user = '', session = '') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [user, JSON.stringify({session_id: session})]);
   await db.exec('set role ' + role);
  };
  const list = async () => (await db.query<{v: {id: string; kind: string; title: string; archived: boolean}[]}>('select public.studio_workbench() v')).rows[0].v;
  const save = (id: string, kind: string, title: string, body: unknown = {page: '/members', changes: []}) => db.query('select public.studio_workbench_save($1,$2,$3,$4)', [id, kind, title, JSON.stringify(body)]);
  const archive = (id: string, on: boolean) => db.query('select public.studio_workbench_archive($1,$2)', [id, on]);
  const closed = async () => {
   for (const call of [list, () => save(draft, 'draft', 'No'), () => archive(draft, true), () => db.query('select * from app_private.studio_items'), () => db.query('select app_private.studio_require_owner()')])
    await assert.rejects(call, {code: '42501'});
  };
  await t.test('signed out, the server role and ordinary members are refused', async () => {
   await as('anon'); await closed();
   await as('service_role', owner, ownerSession); await closed();
   await as('authenticated', member, memberSession);
   await db.query("select public.complete_self_service_enrollment('Ordinary Example')");
   await closed();
  });
  await as('authenticated', owner, ownerSession);
  await db.query("select public.complete_self_service_enrollment('Owner Example')").catch(() => undefined);
  await t.test('the owner keeps drafts, versions and requests', async () => {
   assert.deepEqual(await list(), []);
   await save(draft, 'draft', 'First'); await save(draft, 'draft', ' Second ');
   await save(version, 'version', 'Kept'); await save(request, 'request', 'Sent');
   assert.deepEqual((await list()).map(i => [i.kind, i.title]).sort(), [['draft', 'Second'], ['request', 'Sent'], ['version', 'Kept']]);
  });
  await t.test('a version and a request never change, and nothing is deleted', async () => {
   await assert.rejects(() => save(version, 'version', 'Changed'), {code: '23505'});
   await assert.rejects(() => save(request, 'draft', 'Changed'), {code: '23505'});
   await assert.rejects(() => save(draft, 'version', 'Changed'), {code: '23505'});
   await archive(version, true);
   assert.equal((await list()).find(i => i.id === version)?.archived, true);
   await archive(version, false);
   assert.equal((await list()).find(i => i.id === version)?.archived, false);
   await assert.rejects(() => db.query('delete from app_private.studio_items'), {code: '42501'});
  });
  await t.test('the store refuses other kinds, empty names and oversized work', async () => {
   await assert.rejects(() => save('cccccccc-cccc-4ccc-8ccc-000000000009', 'live', 'No'), {code: '23514'});
   await assert.rejects(() => save('cccccccc-cccc-4ccc-8ccc-000000000009', 'draft', ' '), {code: '23514'});
   await assert.rejects(() => save('cccccccc-cccc-4ccc-8ccc-000000000009', 'draft', 'Big', {x: 'a'.repeat(131073)}), {code: '23514'});
  });
  await t.test('the undo script removes the store and nothing else', async () => {
   await db.exec('reset role');
   await db.exec(await readFile('scripts/rollback/studio-workbench.sql', 'utf8'));
   const left = await db.query<{n: number}>("select (select count(*) from pg_proc where proname like 'studio_workbench%' or proname='studio_require_owner')::int + (select count(*) from pg_class where relname='studio_items')::int n");
   assert.equal(left.rows[0].n, 0);
   assert.equal((await db.query("select 1 from pg_proc where proname='studio_owner_summary'")).rows.length, 1);
  });
 } finally { await db.close(); }
});
