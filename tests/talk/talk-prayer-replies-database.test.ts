import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const member = (n: number) => '44444444-4444-4444-8444-' + String(n).padStart(12, '0');
const auth = (n: number) => '99999999-9999-4999-8999-' + String(n).padStart(12, '0');
const session = (n: number) => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');

const groupA = '22222222-2222-4222-8222-000000000001';
const groupB = '22222222-2222-4222-8222-000000000002';
const groupOnly = 102;
const outsideLeader = 103;
const administrator = 104;
const unitLeader = 101;
const author = 107;
const outsider = 108;
const insideLeader = 109;

type CommandResult = {ok: true; id: string; version?: number};
type Reply = {id: string; body: string; canEdit: boolean; canRemove: boolean};
type Thread = {prayerId: string; closed: boolean; canModerate: boolean; replyCount: number; replies: Reply[]};

test('Talk prayer replies require both current audiences and survive Answered and reopen', async () => {
  const db = new PGlite();
  const call = async <T>(actor: number, sql: string, params: unknown[] = [], role = 'authenticated'): Promise<T> =>
    db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [auth(actor), JSON.stringify({session_id: session(actor)})]);
      await tx.exec('set local role ' + role);
      return (await tx.query<{v: T}>(sql, params)).rows[0].v;
    });
  const command = (actor: number, fields: Record<string, unknown>) =>
    call<CommandResult>(actor, 'select public.talk_prayer_command($1) v',
      [JSON.stringify({requestId: randomUUID(), ...fields})]);
  const care = (actor: number, fields: Record<string, unknown>) =>
    call<CommandResult>(actor, 'select public.group_hub_command($1) v',
      [JSON.stringify({requestId: randomUUID(), ...fields})]);
  const view = (actor: number, id: string, before: string | null = null) =>
    call<Thread>(actor, 'select public.talk_prayer_thread($1,$2) v', [id, before]);
  const post = (actor: number, prayerId: string, body: string, extra: Record<string, unknown> = {}) =>
    command(actor, {op: 'reply.post', prayerId, body, ...extra});
  const denied = (fn: () => Promise<unknown>) => assert.rejects(fn, {code: '42501', message: 'TALK_DENIED'});
  const prayerFields = {op: 'care.save', careId: null, expectedVersion: null,
    groupId: groupA, aboutMemberId: null, visibility: 'group', kind: 'prayer',
    title: 'Fictional prayer title', details: 'Fictional parent text'};
  const counts = async () => (await db.query(`
    select (select count(*) from app_private.talk_messages) as messages,
      (select count(*) from app_private.push_outbox) as push,
      (select count(*) from app_private.module_notices) as notices
  `)).rows[0];

  try {
    const migrations = (await readdir('supabase/migrations')).filter(file => file.endsWith('.sql')
      && file !== '20261014224708_contacts_private_owner_pilot_v1.sql'
      && !/worship_duty_(live_activation|live_setup|operations)/.test(file)).sort();
    for (const path of ['supabase/tests/bootstrap.sql', ...migrations.map(file => 'supabase/migrations/' + file),
      'supabase/seed/fictional_members.sql']) {
      try {
        await db.exec(await readFile(path, 'utf8'));
      } catch (error) {
        throw new Error(path + ': ' + (error as Error).message);
      }
    }
    await db.exec(`
      insert into auth.users(id,email,email_confirmed_at)
       select ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'fictional-'||n||'@example.invalid',now()
       from generate_series(101,109)n;
      insert into auth.sessions(id,user_id,created_at)
       select ('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(n::text,12,'0'))::uuid,
        ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,now()
       from generate_series(101,109)n;
      insert into app_private.account_links(member_id,auth_user_id,username)
       select ('44444444-4444-4444-8444-'||lpad(n::text,12,'0'))::uuid,
        ('99999999-9999-4999-8999-'||lpad(n::text,12,'0'))::uuid,'fictional_'||n
       from generate_series(101,109)n;
      update public.member_placements set unit_id=null where member_id='${member(groupOnly)}';
      insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values
       ('${member(outsideLeader)}','group_leader','${groupA}',now()-interval '1 day'),
       ('${member(insideLeader)}','group_leader','${groupA}',now()-interval '1 day'),
       ('${member(outsider)}','group_leader','${groupA}',now()+interval '1 day');
    `);

    const prayer = await care(author, prayerFields);
    const otherPrayer = await care(author, {...prayerFields, title: 'Other fictional prayer'});
    const followUp = await care(author, {...prayerFields, kind: 'call'});
    const privatePrayer = await care(author, {...prayerFields, visibility: 'leaders'});
    const before = await counts();
    const retry = randomUUID();
    const first = await post(groupOnly, prayer.id, 'Fictional reply', {requestId: retry});
    assert.deepEqual(await post(groupOnly, prayer.id, 'Fictional reply', {requestId: retry}), first);
    await assert.rejects(() => post(groupOnly, prayer.id, 'Changed retry', {requestId: retry}), {code: '22023'});
    await assert.rejects(() => post(groupOnly, prayer.id, 'Nested reply', {parentId: first.id}), {code: '22023'});
    await assert.rejects(() => post(groupOnly, prayer.id, 'Forwarded reply', {fileIds: [randomUUID()]}), {code: '22023'});
    await denied(() => post(groupOnly, first.id, 'Reply addressed to another reply'));
    for (const id of [randomUUID(), privatePrayer.id, followUp.id]) await denied(() => view(insideLeader, id));
    for (const actor of [administrator, outsider]) {
      await denied(() => view(actor, prayer.id));
      await denied(() => post(actor, prayer.id, 'Wrong audience'));
    }
    await assert.rejects(() => call(groupOnly, 'select public.talk_prayer_thread($1) v', [prayer.id], 'anon'), {code: '42501'});
    await assert.rejects(() => call(groupOnly, 'select body v from app_private.talk_prayer_replies'), {code: '42501'});
    assert.deepEqual(await counts(), before, 'posting prayer replies creates no ordinary Talk item or notification');
    await denied(() => call(groupOnly, 'select public.talk_thread($1) v', [first.id]));
    assert.equal((await view(groupOnly, prayer.id)).replies[0].canEdit, true);
    assert.equal((await view(author, prayer.id)).replies[0].canRemove, false);
    assert.equal((await view(outsideLeader, prayer.id)).canModerate, true);
    assert.equal((await view(unitLeader, prayer.id)).canModerate, false);
    await denied(() => command(author, {op: 'reply.remove', prayerId: prayer.id, replyId: first.id}));
    await denied(() => command(groupOnly, {op: 'reply.edit', prayerId: otherPrayer.id, replyId: first.id, body: 'Wrong thread'}));
    await denied(() => view(groupOnly, otherPrayer.id, first.id));
    await command(groupOnly, {op: 'reply.edit', prayerId: prayer.id, replyId: first.id, body: 'Edited fictional reply'});
    assert.equal((await view(author, prayer.id)).replies[0].body, 'Edited fictional reply');

    await care(author, {op: 'care.status', careId: prayer.id, expectedVersion: 1, status: 'done'});
    const second = await post(author, prayer.id, 'Fictional reply after Answered');
    assert.equal((await view(groupOnly, prayer.id)).replyCount, 2);
    assert.deepEqual((await view(groupOnly, prayer.id, second.id)).replies.map(r => r.id), [first.id]);
    // Older Done rows fall outside the source workspace window. Reopen restores retained replies.
    await db.query("update app_private.gg_care set done_at=now()-interval '31 days' where id=$1", [prayer.id]);
    await denied(() => view(author, prayer.id));
    await care(author, {op: 'care.status', careId: prayer.id, expectedVersion: 2, status: 'open'});
    assert.equal((await view(groupOnly, prayer.id)).replyCount, 2);
    await denied(() => command(unitLeader, {op: 'thread.close', prayerId: prayer.id, closed: true}));
    await command(outsideLeader, {op: 'thread.close', prayerId: prayer.id, closed: true});
    await assert.rejects(() => post(author, prayer.id, 'Reply on closed thread'), {code: '23514', message: 'TALK_CLOSED'});
    await command(outsideLeader, {op: 'thread.close', prayerId: prayer.id, closed: false});

    // An ended appointment removes cross-group access and moderator powers independently of placement.
    await db.query("update app_private.role_assignments set ended_at=now() where group_id=$1 and role_key='group_leader' and appointed_at<=now()",
      [groupA]);
    await denied(() => view(outsideLeader, prayer.id));
    await denied(() => command(outsideLeader, {op: 'reply.remove', prayerId: prayer.id, replyId: first.id}));
    assert.equal((await view(insideLeader, prayer.id)).canModerate, false);
    await denied(() => command(insideLeader, {op: 'reply.remove', prayerId: prayer.id, replyId: first.id}));
    await db.query("update public.member_placements set group_id=$1,unit_id=null where member_id=$2",
      [groupB, member(unitLeader)]);
    const careView = await call<{care: {id: string}[]}>(unitLeader, 'select public.group_hub_workspace($1) v', [groupA]);
    assert(careView.care.some(row => row.id === prayer.id), 'outside unit leader retains source-scoped access');
    await denied(() => view(unitLeader, prayer.id));
    await denied(() => post(unitLeader, prayer.id, 'Talk is denied despite source access'));

    await db.query('update app_private.account_links set enabled=false where member_id=$1', [member(groupOnly)]);
    await denied(() => view(groupOnly, prayer.id));
    await denied(() => post(groupOnly, prayer.id, 'Fictional reply', {requestId: retry}));
    await db.query('update app_private.account_links set enabled=true where member_id=$1', [member(groupOnly)]);
    await db.query("update public.member_placements set group_id=$1 where member_id=$2", [groupB, member(groupOnly)]);
    await denied(() => view(groupOnly, prayer.id));
    await db.query("update public.member_placements set group_id=$1 where member_id=$2", [groupA, member(groupOnly)]);
    assert.equal((await view(groupOnly, prayer.id)).replyCount, 2);

    let parent = await care(author, {...prayerFields, careId: prayer.id, expectedVersion: 3, visibility: 'leaders'});
    await denied(() => view(author, prayer.id));
    await denied(() => view(groupOnly, prayer.id, second.id));
    await denied(() => post(groupOnly, prayer.id, 'Fictional reply', {requestId: retry}));
    parent = await care(author, {...prayerFields, careId: prayer.id, expectedVersion: parent.version});
    assert.equal((await view(author, prayer.id)).replyCount, 0);
    await denied(() => view(author, prayer.id, second.id));
    await denied(() => post(groupOnly, prayer.id, 'Fictional reply', {requestId: retry}));
    const latest = await post(groupOnly, prayer.id, 'Fictional reply for current audience');
    await db.query("update app_private.talk_prayer_replies set created_at=now()-interval '25 hours' where id=$1", [latest.id]);
    await assert.rejects(() => command(groupOnly, {op: 'reply.edit', prayerId: prayer.id, replyId: latest.id, body: 'Too late'}),
      {code: '23514', message: 'TALK_EDIT_LATE'});

    await db.query("insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values($1,'group_leader',$2,now())",
      [member(outsideLeader), groupA]);
    await command(outsideLeader, {op: 'reply.remove', prayerId: prayer.id, replyId: latest.id});
    assert.equal((await view(author, prayer.id)).replyCount, 0);
    const removed = await db.query<{body: string | null}>(
      'select body from app_private.talk_prayer_replies where id=$1', [latest.id]);
    assert.equal(removed.rows[0].body, null);
    const otherReply = await post(author, otherPrayer.id, 'Fictional reply before kind change');
    await care(author, {...prayerFields, careId: otherPrayer.id, expectedVersion: 1, kind: 'call'});
    await denied(() => view(author, otherPrayer.id, otherReply.id));
    const retained = await post(author, prayer.id, 'Fictional reply before removal');
    await care(author, {op: 'care.remove', careId: prayer.id, expectedVersion: parent.version});
    for (const actor of [author, outsideLeader]) {
      await denied(() => view(actor, prayer.id));
      await denied(() => view(actor, prayer.id, retained.id));
      await denied(() => post(actor, prayer.id, 'Removed parent'));
    }
    // Test physical cleanup through the existing service-only RPC, including closed audiences.
    await db.query("update app_private.talk_prayer_replies set created_at=now()-interval '91 days' where id=any($1::uuid[])",
      [[first.id, latest.id]]);
    await db.query("update app_private.talk_prayer_receipts set created_at=now()-interval '31 days' where request_id=$1", [retry]);
    await assert.rejects(() => call(author, 'select public.talk_maintenance() v'), {code: '42501'});
    await assert.rejects(() => call(author, 'select app_private.talk_prayer_cleanup() v'), {code: '42501'});
    const maintenance = await call<{removedMessages: number; trash: unknown[]}>(
      author, 'select public.talk_maintenance() v', [], 'service_role');
    assert.deepEqual([maintenance.removedMessages, maintenance.trash], [0, []]);
    const remaining = await db.query<{id: string}>(
      'select id from app_private.talk_prayer_replies where id=any($1::uuid[]) order by id',
      [[first.id, latest.id, second.id, retained.id]]);
    assert.deepEqual(remaining.rows.map(row => row.id), [second.id, retained.id].sort());
    assert.equal((await db.query('select 1 from app_private.talk_prayer_receipts where request_id=$1', [retry])).rows.length, 0);
    assert.equal((await db.query('select 1 from app_private.talk_prayer_receipts where target_id=$1', [retained.id])).rows.length, 1);
    assert.deepEqual(await counts(), before, 'all prayer operations leave ordinary Talk and notification rows alone');
  } finally {
    await db.close();
  }
});
