import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

const groupA = '22222222-2222-4222-8222-000000000001';
const groupB = '22222222-2222-4222-8222-000000000002';
const member = (n: number) => '44444444-4444-4444-8444-' + String(n).padStart(12, '0');
const auth = (n: number) => '99999999-9999-4999-8999-' + String(n).padStart(12, '0');
const session = (n: number) => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const owner = 107;
const partner = 102;
const outsider = 108;
const scopedUnitLeader = 101;
const otherGroupLeader = 103;
const technicalAdmin = 104;
const thirdContributor = 105;

type Day = {date: string; count: number};
type PersonalDay = Day & {version: number};
type Totals<T> = {daily: T[]; total: number; activeDays: number};
type Person = Totals<Day> & {memberId: string; name: string};
type Summary = {prayerId: string; today: string; personal: Totals<PersonalDay>; group: Totals<Day>; people?: Person[]};
type CommandResult = {id: string; version?: number};

test('Our Group prayer counts replace daily totals and preserve current Care privacy', async () => {
  const db = new PGlite();
  const call = async <T>(actor: number, sql: string, params: unknown[] = [], role = 'authenticated'): Promise<T> =>
    db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [auth(actor), JSON.stringify({session_id: session(actor)})]);
      await tx.exec("set local time zone 'Pacific/Kiritimati'");
      await tx.exec('set local role ' + role);
      return (await tx.query<{v: T}>(sql, params)).rows[0].v;
    });
  const read = (actor: number, prayer: string) =>
    call<Summary>(actor, 'select public.group_prayer_counts($1) v', [prayer]);
  const set = (actor: number, prayer: string, date: string, count: number, version: number, requestId = randomUUID()) =>
    call<PersonalDay>(actor, 'select public.group_prayer_count_set($1,$2,$3,$4,$5) v',
      [prayer, date, count, version, requestId]);
  const care = (actor: number, fields: Record<string, unknown>) =>
    call<CommandResult>(actor, 'select public.group_hub_command($1) v',
      [JSON.stringify({requestId: randomUUID(), ...fields})]);
  const talkPost = (prayerId: string) =>
    call<CommandResult>(partner, 'select public.talk_prayer_command($1) v',
      [JSON.stringify({requestId: randomUUID(), op: 'reply.post', prayerId, body: 'Fictional Talk reply'})]);
  const denied = (fn: () => Promise<unknown>) => assert.rejects(fn, {code: '42501', message: 'GG_DENIED'});
  const invalid = (fn: () => Promise<unknown>) => assert.rejects(fn, {code: '22023', message: 'GG_INVALID'});
  const stale = (fn: () => Promise<unknown>) => assert.rejects(fn, {code: '40001', message: 'GG_STALE'});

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
    for (const actor of [owner, partner, outsider, scopedUnitLeader, otherGroupLeader, technicalAdmin, thirdContributor]) {
      await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',
        [auth(actor), 'fictional-' + actor + '@example.invalid']);
      await db.query('insert into auth.sessions(id,user_id,created_at) values($1,$2,now())', [session(actor), auth(actor)]);
      await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)',
        [member(actor), auth(actor), 'fictional_' + actor]);
    }
    await db.query('update public.member_placements set unit_id=null where member_id=$1', [member(partner)]);
    const fields = {op: 'care.save', careId: null, expectedVersion: null, groupId: groupA,
      aboutMemberId: null, visibility: 'group', kind: 'prayer', title: 'Fictional topic', details: null};
    const topic = (await care(owner, fields)).id;
    const secondTopic = (await care(owner, {...fields, title: 'Another fictional topic'})).id;
    const leadersTopic = (await care(owner, {...fields, visibility: 'leaders'})).id;
    const otherKind = (await care(owner, {...fields, kind: 'call'})).id;
    await db.query(`
      update app_private.gg_care
      set created_at=(app_private.gg_today()-6+time '23:45') at time zone 'America/Los_Angeles'
      where id=$1
    `, [topic]);
    const dt = (await db.query<{today: string; first: string; later: string; early: string; future: string; utc: string}>(`
      select app_private.gg_today()::text today,(app_private.gg_today()-6)::text first,
       (app_private.gg_today()-3)::text later,(app_private.gg_today()-7)::text early,
       (app_private.gg_today()+1)::text future,(created_at at time zone 'UTC')::date::text utc
      from app_private.gg_care where id=$1
    `, [topic])).rows[0];

    await care(partner, {op: 'care.pray', careId: topic, on: true});
    const empty = {daily: [], total: 0, activeDays: 0};
    assert.deepEqual(await read(owner, topic), {prayerId: topic, today: dt.today, personal: empty, group: empty, people: []});
    assert.notEqual(dt.first, dt.utc, 'the fixture crosses UTC midnight but stays on the earlier Las Vegas day');
    await invalid(() => set(owner, topic, dt.early, 1, 0));
    await invalid(() => set(owner, topic, dt.future, 1, 0));
    await invalid(() => set(owner, topic, 'infinity', 1, 0));
    await invalid(() => set(owner, topic, dt.first, -1, 0));
    await invalid(() => set(owner, topic, dt.first, 1, -1));
    await assert.rejects(() => set(owner, topic, dt.first, 1.5, 0), {code: '22P02'});
    for (const id of [leadersTopic, otherKind, randomUUID()]) {
      await denied(() => read(owner, id));
      await denied(() => set(owner, id, dt.today, 1, 0));
    }
    await denied(() => read(outsider, topic));
    await denied(() => set(outsider, topic, dt.today, 0, 0));
    await assert.rejects(() => call(owner, 'select public.group_prayer_counts($1) v', [topic], 'anon'), {code: '42501'});
    await assert.rejects(() => call(owner, 'select 1 v from app_private.gg_prayer_counts'), {code: '42501'});
    await assert.rejects(() => call(owner, 'select 1 v from app_private.gg_prayer_count_receipts'), {code: '42501'});

    const request = randomUUID();
    const initial = await set(owner, topic, dt.first, 2, 0, request);
    assert.deepEqual(initial, {date: dt.first, count: 2, version: 1});
    assert.deepEqual(await set(owner, topic, dt.first, 2, 0, request), initial);
    await invalid(() => set(owner, topic, dt.first, 3, 0, request));
    await invalid(() => set(owner, secondTopic, dt.today, 2, 0, request));
    await stale(() => set(owner, topic, dt.first, 3, 0));
    assert.equal((await set(owner, topic, dt.first, 4, 1)).version, 2);
    await set(partner, topic, dt.first, 3, 0);
    await set(partner, topic, dt.later, 5, 0);
    assert.deepEqual((await read(owner, topic)).personal,
      {daily: [{date: dt.first, count: 4, version: 2}], total: 4, activeDays: 1});
    assert.deepEqual((await read(owner, topic)).group,
      {daily: [{date: dt.first, count: 7}, {date: dt.later, count: 5}], total: 12, activeDays: 2});
    assert.deepEqual((await read(partner, topic)).personal,
      {daily: [{date: dt.first, count: 3, version: 1}, {date: dt.later, count: 5, version: 1}], total: 8, activeDays: 2});
    assert.deepEqual((await read(owner, secondTopic)).group, empty);
    // Group members see named daily contributions with stable IDs for matching display names.
    await db.query("update public.members set display_name='Jordan Fictional' where id=any($1::uuid[])",
      [[member(owner), member(partner)]]);
    await db.query("update public.members set display_name='Alex Fictional' where id=$1", [member(thirdContributor)]);
    await set(thirdContributor, topic, dt.first, 1, 0);
    const named = [
      {memberId: member(thirdContributor), name: 'Alex Fictional', daily: [{date: dt.first, count: 1}], total: 1, activeDays: 1},
      {memberId: member(partner), name: 'Jordan Fictional', daily: [{date: dt.first, count: 3}, {date: dt.later, count: 5}], total: 8, activeDays: 2},
      {memberId: member(owner), name: 'Jordan Fictional', daily: [{date: dt.first, count: 4}], total: 4, activeDays: 1},
    ];
    for (const actor of [owner, partner, scopedUnitLeader]) assert.deepEqual((await read(actor, topic)).people, named);
    assert.equal((await read(owner, topic)).group.total, 13);
    assert.equal((await read(owner, topic)).group.activeDays, 2, 'shared dates count once');
    await denied(() => read(otherGroupLeader, topic));
    await denied(() => read(technicalAdmin, topic));

    // A current group appointment grants access independently of placement and still never grants edits to another member's counts.
    await db.query("insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values($1,'group_leader',$2,now()-interval '1 day')",
      [member(otherGroupLeader), groupA]);
    assert.deepEqual((await read(otherGroupLeader, topic)).people, named);
    await stale(() => set(otherGroupLeader, topic, dt.first, 0, 1));
    await assert.rejects(() => call(otherGroupLeader, 'update app_private.gg_prayer_counts set count=0 returning count v'),
      {code: '42501'});
    await db.query("update app_private.role_assignments set ended_at=now() where member_id=$1 and group_id=$2",
      [member(otherGroupLeader), groupA]);
    await denied(() => read(otherGroupLeader, topic));
    assert.deepEqual((await read(owner, topic)).people, named);

    // An outside unit leader may still read this source row but lacks group-wide named access.
    await db.query("update public.member_placements set group_id=$1,unit_id=null where member_id=$2",
      [groupB, member(scopedUnitLeader)]);
    const scoped = await read(scopedUnitLeader, topic);
    assert.equal(scoped.group.total, 13);
    assert.equal(Object.hasOwn(scoped, 'people'), false);
    await set(thirdContributor, topic, dt.first, 0, 1);
    assert.deepEqual((await read(partner, topic)).people, named.slice(1), 'zero drops the person when they have no positive dates left');


    const attempts = await Promise.allSettled([
      set(owner, topic, dt.today, 6, 0),
      set(owner, topic, dt.today, 7, 0),
    ]);
    const winner = attempts.find(result => result.status === 'fulfilled');
    const loser = attempts.find(result => result.status === 'rejected');
    assert.equal(winner?.value.version, 1);
    assert.equal(loser?.reason.code, '40001');
    await set(owner, topic, dt.today, 0, 1);
    await stale(() => set(owner, topic, dt.today, 8, 0));
    assert.deepEqual((await read(owner, topic)).personal.daily.at(-1), {date: dt.today, count: 0, version: 2});
    assert.equal((await read(owner, topic)).group.activeDays, 2);

    const firstReply = await talkPost(topic);
    await care(owner, {op: 'care.status', careId: topic, expectedVersion: 1, status: 'done'});
    const answeredReply = await talkPost(topic);
    assert.notEqual(firstReply.id, answeredReply.id);
    await set(owner, topic, dt.today, 1, 2);
    assert.equal((await read(owner, topic)).group.activeDays, 3);
    await care(owner, {op: 'care.status', careId: topic, expectedVersion: 2, status: 'open'});
    assert.equal((await read(owner, topic)).group.total, 13);

    await db.query('update public.member_placements set group_id=$1 where member_id=$2', [groupB, member(partner)]);
    await denied(() => read(partner, topic));
    const afterDeparture = await read(owner, topic);
    assert.deepEqual(afterDeparture.people?.map(person => person.memberId), [member(owner)]);
    assert.equal(afterDeparture.group.total, 13, 'departure removes the name from the list and preserves contributions in group totals');
    await denied(() => set(partner, topic, dt.first, 1, 1));
    await denied(() => set(partner, topic, dt.today, 0, 0));
    await stale(() => set(partner, topic, dt.first, 0, 0));
    const withdrawal = randomUUID();
    const cleared = await set(partner, topic, dt.first, 0, 1, withdrawal);
    assert.deepEqual(cleared, {date: dt.first, count: 0, version: 2});
    assert.deepEqual(await set(partner, topic, dt.first, 0, 1, withdrawal), cleared);
    assert.equal((await read(owner, topic)).group.total, 10);

    const narrowed = await care(owner, {...fields, careId: topic, expectedVersion: 3, visibility: 'leaders'});
    await denied(() => read(owner, topic));
    await denied(() => set(owner, topic, dt.first, 1, 2));
    await db.query('update app_private.account_links set enabled=false where member_id=$1', [member(partner)]);
    await denied(() => set(partner, topic, dt.later, 0, 1));
    await db.query('update app_private.account_links set enabled=true where member_id=$1', [member(partner)]);
    await set(partner, topic, dt.later, 0, 1);
    const restored = await care(owner, {...fields, careId: topic, expectedVersion: narrowed.version});
    assert.deepEqual((await read(owner, topic)).group,
      {daily: [{date: dt.first, count: 4}, {date: dt.today, count: 1}], total: 5, activeDays: 2});

    await care(owner, {op: 'care.remove', careId: topic, expectedVersion: restored.version});
    await denied(() => read(owner, topic));
    await denied(() => set(owner, topic, dt.first, 1, 2));
    assert.equal((await set(owner, topic, dt.first, 0, 2)).version, 3);
  } finally {
    await db.close();
  }
});
