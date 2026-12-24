import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {resumeOutreach, type OutreachResolution} from '../../lib/concert/outreach-resume.ts';

// Made-up people only. Nothing here can reach a mail service.
const MIGRATION = '20261225090000_mass_email_finishes.sql';
const EVENT = '00000000-0000-4000-8000-00000000c0c0';
type Row = {id: string; email: string; attempt: number; payload: {tickets?: {name: string}[]}};

// Every earlier migration, loaded once and copied for each test.
const earlier = (async () => {
  const db = new PGlite();
  const files = (await readdir('supabase/migrations')).filter(p => p.endsWith('.sql') && p < MIGRATION &&
    p !== '20261014224708_contacts_private_owner_pilot_v1.sql' && !/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for (const path of ['supabase/tests/bootstrap.sql', ...files.map(p => 'supabase/migrations/' + p)]) await db.exec(await readFile(path, 'utf8'));
  const copy = await db.dumpDataDir('none');
  await db.close();
  return copy;
})();
async function database(before?: (db: PGlite) => Promise<void>) {
  const db = new PGlite({loadDataDir: await earlier});
  await before?.(db);
  await db.exec(await readFile('supabase/migrations/' + MIGRATION, 'utf8'));
  return db;
}
async function concert(db: PGlite, date: string) {
  await db.exec('set session_replication_role=replica'); // No member is needed behind the made-up concert.
  await db.query(`insert into app_private.concert_events(id,title,event_date,start_time,venue,details,rsvp_open,status,public_rsvp,created_by,updated_by)
    values ($1,'Fictional Concert',$2,'16:30','Fictional Hall','',true,'active',true,$1,$1)`, [EVENT, date]);
  await db.exec("update app_private.app_modules set status='approved',approved_at=now() where module_key='concert'");
  await db.exec('set session_replication_role=origin');
}
async function tickets(db: PGlite, from: number, to: number) {
  await db.exec('set session_replication_role=replica'); // Also for a concert that is over.
  await db.query(`insert into app_private.concert_tickets(id,event_id,token_digest,guest_name,email,party_size,status)
    select ('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,$1,encode(sha256(('t'||g)::bytea),'hex'),'Guest '||g,'guest'||g||'@example.invalid',1,'active'
    from generate_series($2::int,$3::int) g`, [EVENT, from, to]);
  await db.exec('set session_replication_role=origin');
}
function clock(db: PGlite) {
  return async (iso: string) => {
    await db.exec(`create or replace function app_private.concert_outreach_now() returns timestamptz language sql stable set search_path='' as $$ select '${iso}'::timestamptz $$`);
  };
}
const value = async <T>(db: PGlite, sql: string, args: unknown[] = []) => Object.values((await db.query<Record<string, T>>(sql, args)).rows[0])[0];

/** One run of the sender against a pretend mail service that accepts `perRun` emails before the 45 seconds are over. */
function sender(db: PGlite, inbox: string[], refuse: (email: string) => unknown = () => undefined, perRun = 60) {
  return async (kind = 'reminder') => {
    await value(db, 'select public.concert_outreach_queue($1,$2)', [EVENT, kind]);
    let ticks = 0;
    return resumeOutreach<Row>({
      async claimOne() {return (await value<Row[]>(db, 'select public.concert_outreach_claim($1,$2,1)', [EVENT, kind]))[0];},
      async deliver(row) {
        ticks++;
        const error = refuse(row.email);
        if (error) throw error;
        inbox.push(row.email);
        return true;
      },
      async resolve(row, outcome: OutreachResolution) {
        assert.equal(await value(db, 'select public.concert_outreach_resolve($1,$2,$3)', [row.id, row.attempt, outcome]), true);
      },
      waiting: () => value<number>(db, 'select public.concert_outreach_waiting($1,$2)', [EVENT, kind]),
    }, perRun, () => ticks);
  };
}
const needsRun = (db: PGlite) => value<boolean>(db, 'select app_private.concert_outreach_needs_run()');
const due = (db: PGlite) => value<string[]>(db, 'select public.concert_outreach_due($1)', [EVENT]);
const counts = async (db: PGlite) => Object.fromEntries((await db.query<{status: string; n: number}>(
  'select status,count(*)::int n from app_private.concert_outreach group by 1')).rows.map(r => [r.status, r.n]));

test('220 reminders all go out, once each, inside 80 a day', async () => {
  const db = await database();
  try {
    const at = clock(db), inbox: string[] = [], run = sender(db, inbox);
    await concert(db, '2027-06-20'); // a Sunday
    await tickets(db, 1, 220);
    await at('2027-06-16T17:00:00Z');
    assert.deepEqual(await due(db), ['nudge']);
    // 220 people need three quota days, and one spare: the list opens on Thursday.
    const perDay = new Map<string, number>();
    let runs = 0;
    for (let t = Date.parse('2027-06-17T00:00:00Z'); t < Date.parse('2027-06-21T06:00:00Z'); t += 5 * 60_000) {
      const iso = new Date(t).toISOString();
      await at(iso);
      if (!await needsRun(db)) continue;
      runs++;
      const before = inbox.length;
      await run();
      const hour = Number(new Date(t).toLocaleString('en-US', {timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23'}));
      if (inbox.length > before) assert.ok(hour >= 9 && hour < 20, iso);
      perDay.set(iso.slice(0, 10), (perDay.get(iso.slice(0, 10)) ?? 0) + inbox.length - before);
    }
    assert.equal(inbox.length, 220);
    assert.equal(new Set(inbox).size, 220, 'nobody gets it twice');
    assert.ok([...perDay.values()].every(n => n <= 80), JSON.stringify([...perDay]));
    assert.ok(runs < 60, 'the sender rests when there is nothing to send: ' + runs);
    assert.deepEqual(await counts(db), {sent: 220});
  } finally {await db.close();}
});

test('sign-in links and tickets keep their share, and a used-up plan loses nobody', async () => {
  const db = await database();
  try {
    const at = clock(db), inbox: string[] = [];
    await concert(db, '2027-01-10');
    await tickets(db, 1, 100);
    await at('2027-01-09T17:00:00Z');
    assert.deepEqual(await due(db), ['reminder']);
    for (let i = 0; i < 50; i++) await db.exec('select public.lvz_mail_sent()');
    assert.deepEqual(await sender(db, inbox)(), {sent: 30, failed: 0, waiting: 70});
    assert.equal(await needsRun(db), false, 'no room left today');
    // The quota day turns at 4 PM in Las Vegas. This time the provider says no after 10.
    await at('2027-01-10T00:05:00Z');
    let accepted = 0;
    const full = sender(db, inbox, () => ++accepted > 10 ? {responseCode: 450, command: 'DATA', response: '450 daily_quota_exceeded'} : undefined);
    assert.deepEqual(await full(), {sent: 10, failed: 0, waiting: 60});
    assert.equal(await needsRun(db), false);
    assert.deepEqual(await sender(db, inbox)(), {sent: 0, failed: 0, waiting: 60}, 'mass email rests until the next day');
    assert.equal(await value(db, "select max(attempts) from app_private.concert_outreach where status='pending'"), 0, 'the refused try does not count');
    assert.equal(new Set(inbox).size, 40);
  } finally {await db.close();}
});

test('trouble pauses the list instead of using people up', async () => {
  const db = await database();
  try {
    const at = clock(db), inbox: string[] = [];
    await concert(db, '2027-01-10');
    await tickets(db, 1, 50);
    await at('2027-01-09T17:00:00Z');
    // The line goes dead after the first email was handed over: nobody can know, so that person is never sent a second one.
    assert.deepEqual(await sender(db, inbox, () => new Error('socket closed'))(), {sent: 0, failed: 1, waiting: 50});
    await at('2027-01-09T17:05:00Z');
    assert.equal(await needsRun(db), false);
    await at('2027-01-09T18:05:00Z');
    assert.equal(await needsRun(db), true);
    const busy = () => ({responseCode: 451, command: 'RCPT TO', response: '451 try later'});
    assert.deepEqual(await sender(db, inbox, busy)(), {sent: 0, failed: 3, waiting: 50}, 'stops after three refusals in a row');
    assert.deepEqual(await sender(db, inbox)(), {sent: 0, failed: 0, waiting: 50});
    await at('2027-01-09T19:10:00Z');
    assert.deepEqual(await sender(db, inbox)(), {sent: 49, failed: 0, waiting: 1});
    assert.equal(new Set(inbox).size, 49);
    assert.deepEqual(await counts(db), {sent: 49, sending: 1});
  } finally {await db.close();}
});

test('waiting people are kept up to date, and late registrants are not reminded an hour after their ticket', async () => {
  const db = await database();
  try {
    const at = clock(db), queue = () => value<number>(db, "select public.concert_outreach_queue($1,'reminder')", [EVENT]);
    await concert(db, '2027-01-10');
    await tickets(db, 1, 3);
    await at('2027-01-09T17:00:00Z');
    assert.equal(await queue(), 3);
    await db.exec("update app_private.concert_tickets set status='cancelled' where email='guest1@example.invalid'");
    await db.exec("update app_private.concert_tickets set guest_name='New Name' where email='guest2@example.invalid'");
    await tickets(db, 4, 4);
    await at('2027-01-09T22:00:00Z');
    assert.equal(await queue(), 0);
    assert.deepEqual(await counts(db), {pending: 2, cancelled: 1});
    assert.equal(await value(db, "select payload->>'name' from app_private.concert_outreach where recipient='guest2@example.invalid'"), 'New Name');
    await db.exec("update app_private.concert_tickets set status='active' where email='guest1@example.invalid'");
    await at('2027-01-10T17:00:00Z');
    assert.equal(await queue(), 1);
    assert.deepEqual(await counts(db), {pending: 4});
    // Doors close at the start time.
    await at('2027-01-11T00:31:00Z');
    assert.deepEqual(await due(db), []);
    assert.deepEqual(await value(db, "select public.concert_outreach_claim($1,'reminder',50)", [EVENT]), []);
  } finally {await db.close();}
});

test('each message keeps its days', async () => {
  const db = await database();
  try {
    const at = clock(db);
    await concert(db, '2026-12-06');
    await tickets(db, 1, 30);
    for (const [iso, kinds] of [
      ['2026-12-02T16:59:00Z', []], ['2026-12-02T17:00:00Z', ['nudge']], ['2026-12-03T17:00:00Z', ['nudge']],
      // The second one goes out Friday only (Anthony, 2026-12-03), and never at night.
      ['2026-12-04T17:00:00Z', ['second_nudge']], ['2026-12-05T05:00:00Z', []],
      ['2026-12-05T17:00:00Z', ['reminder']], ['2026-12-06T17:00:00Z', ['reminder']], ['2026-12-07T00:30:00Z', []],
      ['2026-12-07T17:00:00Z', ['thank_you']], ['2026-12-13T17:00:00Z', ['thank_you']], ['2026-12-14T17:00:00Z', []],
    ] as const) {
      await at(iso);
      assert.deepEqual(await due(db), kinds, iso);
    }
  } finally {await db.close();}
});

test('leftover reminders of a past concert are kept, closed and can never go out, also after an undo', async () => {
  const db = await database(async old => {
    await concert(old, '2026-01-04');
    await tickets(old, 1, 220);
    await old.query(`insert into app_private.concert_outreach(event_id,kind,recipient,payload,status,attempts)
      select $1,'reminder','guest'||g||'@example.invalid','{}',case when g<=120 then 'sent' else 'pending' end,case when g<=120 then 1 else 0 end
      from generate_series(1,220) g`, [EVENT]);
  });
  const never = async () => {
    for (const kind of ['reminder', 'thank_you']) {
      await value(db, 'select public.concert_outreach_queue($1,$2)', [EVENT, kind]);
      assert.deepEqual(await value(db, 'select public.concert_outreach_claim($1,$2,50)', [EVENT, kind]), []);
    }
  };
  try {
    assert.deepEqual(await counts(db), {sent: 120, closed: 100});
    await never();
    assert.equal(await needsRun(db), false);
    // Even if someone moves the old concert to tomorrow, a closed reminder stays closed.
    const at = clock(db);
    await db.exec("update app_private.concert_events set event_date='2027-01-10'");
    await at('2027-01-09T17:00:00Z');
    await never();
    assert.deepEqual(await counts(db), {sent: 120, closed: 100});
    await db.exec(await readFile('scripts/rollback/mass-email-finishes.sql', 'utf8'));
    assert.deepEqual(await value(db, "select public.concert_outreach_claim($1,'reminder',50)", [EVENT]), []);
    assert.deepEqual(await counts(db), {sent: 120, closed: 100});
  } finally {await db.close();}
});

test('only the server sends, and only concert managers see the counts', async () => {
  const db = await database();
  try {
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      for (const sql of ['select public.lvz_mail_sent()', `select public.concert_outreach_due('${EVENT}')`, 'select public.concert_outreach_close()',
        'select public.concert_outreach_summary()', 'select * from app_private.mail_days', 'select app_private.concert_outreach_needs_run()']) {
        await assert.rejects(db.query(sql), {code: '42501'}, role + ': ' + sql);
      }
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    await db.exec('select public.lvz_mail_sent()');
    assert.equal(await value(db, 'select public.concert_outreach_close()'), 0);
    await db.exec('reset role');
  } finally {await db.close();}
});

test('the database calls the sender only while someone is waiting', async () => {
  const db = await database();
  try {
    // Stand-ins for the hosted scheduler, web calls and secret store.
    await db.exec(`create schema cron; create schema net; create schema vault;
      create table cron.job(jobid serial, jobname text, schedule text, command text);
      create function cron.schedule(text,text,text) returns void language sql as 'insert into cron.job(jobname,schedule,command) values($1,$2,$3)';
      create function cron.unschedule(p int) returns void language sql as 'delete from cron.job where jobid=p';
      create table net.calls(url text, headers jsonb);
      create function net.http_get(url text, headers jsonb, timeout_milliseconds int) returns void language sql as 'insert into net.calls values(url,headers)';
      create table vault.decrypted_secrets(name text, decrypted_secret text);`);
    const migration = await readFile('supabase/migrations/' + MIGRATION, 'utf8');
    await db.exec(migration.slice(migration.indexOf('do $outer$'), migration.indexOf("notify pgrst")).replace('< 2 then', '< 0 then'));
    const at = clock(db), wake = async () => {await db.exec('select app_private.concert_outreach_wake()'); return value<number>(db, 'select count(*)::int from net.calls');};
    await concert(db, '2027-01-10');
    await tickets(db, 1, 5);
    await at('2027-01-09T17:01:00Z');
    assert.equal(await wake(), 0, 'without the stored secrets nothing is called');
    await db.exec("insert into vault.decrypted_secrets values('lvz_push_dispatch_url','https://fixture.invalid/api/notifications/dispatch'),('lvz_push_dispatch_secret','fictional')");
    assert.equal(await wake(), 1);
    assert.deepEqual((await db.query('select url,headers from net.calls')).rows, [{url: 'https://fixture.invalid/api/concert/outreach',
      headers: {Authorization: 'Bearer fictional'}}]);
    await sender(db, [])();
    await at('2027-01-09T17:15:00Z');
    assert.equal(await wake(), 1, 'everyone has it, so nothing is called');
    await db.exec(await readFile('scripts/rollback/mass-email-finishes.sql', 'utf8'));
    assert.equal(await value(db, 'select count(*)::int from cron.job'), 0);
  } finally {await db.close();}
});
