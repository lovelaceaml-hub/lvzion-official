import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

// The made-up member that Studio and the Live check sign in as (docs/PLATFORM.md, Signed-in check): it must see what a
// placed member sees, and nobody else may see it, count it or give it anything. Fictional people only.
const id = (n: number) => `bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12, '0')}`;
const session = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const CHECK = 'signed-in-check@check.lvz.invalid', NAMES = /Test member|Test group|test-member@|test_member/;

test('The test member sees a member’s app and is left out of everyone else’s', async t => {
 const db = new PGlite();
 try {
  const migrations = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql') && !/contacts_private_owner_pilot_v1|worship_duty_(live_activation|live_setup|operations)/.test(f)).sort();
  for (const path of ['supabase/tests/bootstrap.sql', ...migrations.map(f => 'supabase/migrations/' + f)]) {
   try { await db.exec(await readFile(path, 'utf8')); } catch (error) { throw new Error(path, {cause: error}); }
  }
  await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${id(1)}','owner@example.invalid',now());insert into auth.sessions(id,user_id) values('${session(1)}','${id(1)}');
   update app_private.enrollment_settings set enabled=true,allowed_email_domains=array['example.invalid','check.lvz.invalid'],owner_email='owner@example.invalid';`);
  const as = async (n: number | null, role = 'authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [n ? id(n) : '', JSON.stringify(n ? {session_id: session(n)} : {})]);
   if (n) await db.exec('set role ' + role);
  };
  await as(1); await db.query("select public.complete_self_service_enrollment('Owner Example')"); await as(null);
  await db.exec(await readFile('supabase/seed/fictional_members.sql', 'utf8'));
  // People who can sign in: a unit leader, a group leader, pastoral staff and an ordinary placed member; then the Live check login.
  const people: Record<string, number> = {'unit leader': 101, 'group leader': 103, 'pastoral staff': 105, 'placed member': 107};
  for (const n of Object.values(people)) await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${id(n)}','p${n}@example.invalid',now());insert into auth.sessions(id,user_id) values('${session(n)}','${id(n)}');
   insert into app_private.account_links(member_id,auth_user_id,username) values('44444444-4444-4444-8444-${String(n).padStart(12, '0')}','${id(n)}','person${n}');`);
  await db.exec(`alter table auth.users add column if not exists instance_id uuid,add column if not exists aud text,add column if not exists role text,add column if not exists encrypted_password text,add column if not exists confirmation_token text,add column if not exists recovery_token text,add column if not exists email_change_token_new text,add column if not exists email_change text,add column if not exists raw_app_meta_data jsonb,add column if not exists raw_user_meta_data jsonb,add column if not exists created_at timestamptz,add column if not exists updated_at timestamptz;
   create table if not exists auth.identities(provider_id text,user_id uuid,identity_data jsonb,provider text,created_at timestamptz,updated_at timestamptz);
   insert into auth.users(id,email,email_confirmed_at,encrypted_password) values('${id(50)}','${CHECK}',now(),'made-up hash');
   update app_private.app_modules set status='approved',approved_at=coalesce(approved_at,now()) where module_key<>'guidance-teachers';`);

  // Every read a signed-in person can ask for without arguments, plus the member picks that take one.
  const reads = (await db.query<{f: string}>(`select p.proname f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f'
   and p.pronargs-p.pronargdefaults=0 and p.provolatile<>'v' and p.prorettype<>'trigger'::regtype and has_function_privilege('authenticated',p.oid,'execute') order by 1`)).rows.map(r => `select public.${r.f}() v`)
   .concat("select public.onboarding_drive('worship-duty') v");
  assert.ok(reads.length > 20, `only ${reads.length} reads found`);
  const everything = async () => {
   const seen: Record<string, string> = {};
   for (const [who, n] of [['owner', 1], ...Object.entries(people)] as [string, number][]) for (const sql of reads) {
    await as(n);
    let text; try { text = JSON.stringify((await db.query(sql)).rows); } catch (error) { text = 'refused ' + (error as {code?: string}).code; }
    seen[`${who}: ${sql}`] = text.replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d[^"]*/g, 'time');
   }
   await as(null);
   const n = async (sql: string) => JSON.stringify((await db.query(sql)).rows);
   seen.active = await n("select status,count(*) from public.members where status in ('active','intake','inactive') group by 1 order by 1");
   seen.duties = await n("select count(*) from public.members m,app_private.worship_duties d where app_private.worship_eligible(m.id,d.id)");
   seen.import = await n('select app_private.worship_import_people()');
   await db.exec('begin'); await db.query("select app_private.ml_queue_notices(now())"); await db.query("select app_private.push_queue_reminders()").catch(() => db.exec('rollback;begin'));
   seen.notices = await n('select kind,count(*) from app_private.module_notices group by 1 order by 1'); await db.exec('rollback');
   return seen;
  };
  const before = await everything();
  assert.ok(Object.values(before).filter(v => !v.startsWith('refused')).length > 40, 'most reads must answer, or this proves nothing');
  await db.exec(await readFile('scripts/test-member.sql', 'utf8'));
  const made = (await db.query<{m: string; g: string; u: string}>("select m.id m,p.group_id g,l.auth_user_id u from public.members m join public.member_placements p on p.member_id=m.id join app_private.account_links l on l.member_id=m.id where m.status='test'")).rows[0];

  await t.test('everyone else’s lists, counts, duty choices and notices are exactly as before', async () => {
   const after = await everything();
   for (const [name, value] of Object.entries(after)) {
    // The owner's activity list holds the one line that says the member was made.
    if (name === 'owner: select public.member_workspace() v') { const cut = (s: string) => { const v = JSON.parse(s)[0].v; delete v.audit; return v; }; assert.deepEqual(cut(value), cut(before[name])); assert.doesNotMatch(JSON.stringify(cut(value)), NAMES); continue; }
    assert.equal(value, before[name], name); assert.doesNotMatch(value, NAMES, name);
   }
  });
  const signIn = async () => {
   await db.exec('reset role');
   await db.query('insert into auth.sessions(id,user_id) values($1,$2) on conflict do nothing', [session(60), made.u]);
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [made.u, JSON.stringify({session_id: session(60)})]);
   await db.exec('set role authenticated');
  };
  const own = async <T>(sql: string) => (await db.query<{v: T}>(sql)).rows[0].v;
  await t.test('it sees a placed member’s app, with its own group and no one else’s', async () => {
   await signIn();
   const w = await own<{self: Record<string, unknown>; enrollment: {state: string}; permissions: Record<string, boolean>; groups: {name: string}[]; managedMembers: unknown[]; directory: unknown[]}>('select public.member_workspace() v');
   assert.equal(w.enrollment.state, 'assigned'); assert.deepEqual(w.groups.map(g => g.name), ['Test group']); assert.equal(w.self.groupId, made.g);
   assert.deepEqual([w.permissions.organization, w.permissions.memberManagement, w.permissions.technical, w.managedMembers.length, w.directory.length], [false, false, false, 0, 0]);
   const group = await own<{me: {placed: boolean; groupName: string; groupLeader: boolean}}>('select public.group_goals_workspace(null) v');
   assert.deepEqual([group.me.placed, group.me.groupName, group.me.groupLeader], [true, 'Test group', false]);
   await assert.rejects(() => own(`select public.group_goals_workspace('22222222-2222-4222-8222-000000000001') v`), {code: '42501'});
   const talk = JSON.stringify(await own('select public.talk_inbox() v'));
   assert.match(talk, /Test group/); assert.doesNotMatch(talk, /Demo Group/);
   for (const owned of ['select public.studio_owner_summary() v', 'select public.studio_workbench() v', 'select public.member_duplicates() v', 'select public.signup_matches() v']) await assert.rejects(() => own(owned), {code: '42501'});
   assert.doesNotMatch(JSON.stringify(w), /Ava|Ben |Cara|Devin|Eira|Finn|Gina|Hugo|Isla/);
  });
  await t.test('it cannot be made a leader, manager or volunteer, moved, or turned into a real member', async () => {
   await as(null);
   for (const sql of [
    `insert into app_private.role_assignments(member_id,role_key,group_id) values('${made.m}','group_leader','${made.g}')`,
    `insert into app_private.module_access_grants(member_id,module_id,permission,reason) select '${made.m}',id,'manager','No' from app_private.app_modules limit 1`,
    `insert into public.department_memberships(member_id,department_id,started_at) values('${made.m}','66666666-6666-4666-8666-000000000001',now())`,
    `update public.member_placements set group_id='22222222-2222-4222-8222-000000000001' where member_id='${made.m}'`,
    `update public.member_placements set group_id='${made.g}' where member_id='44444444-4444-4444-8444-000000000107'`,
    `update public.members set status='active' where id='${made.m}'`,
    `update public.church_groups set is_active=true where id='${made.g}'`]) await assert.rejects(() => db.query(sql), {code: '23514'}, sql);
  });
  await t.test('the first undo step ends its sign-in, and the second leaves nothing behind', async () => {
   const undo = await readFile('scripts/rollback/test-member-data.sql', 'utf8');
   await db.exec(undo);
   await signIn(); await assert.rejects(() => own('select public.member_workspace() v'), {code: '42501'}); await as(null);
   await assert.rejects(async () => db.exec(await readFile('scripts/rollback/test-member.sql', 'utf8'))); await db.exec('rollback');
   await db.exec('delete from auth.sessions where user_id=\'' + made.u + '\'');
   await db.exec(undo.split('\n').filter(line => /^-- ( |do )/.test(line)).map(line => line.slice(3)).join('\n'));
   await db.exec(await readFile('scripts/rollback/test-member.sql', 'utf8'));
   const after = await everything();
   for (const name of Object.keys(before)) if (name !== 'owner: select public.member_workspace() v') assert.equal(after[name], before[name], name);
  });
 } finally { await db.close(); }
});
