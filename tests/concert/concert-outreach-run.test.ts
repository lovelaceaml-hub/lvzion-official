import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Socket} from 'node:net';
import {registerHooks} from 'node:module';
import {readFile, readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// The real sender and the real mail code, against a made-up database and a pretend mail server on this computer.
const EVENT = '00000000-0000-4000-8000-00000000c0c0';
type Handed = {to: string; once: string};

function mailServer(handed: Handed[], mode: {down: boolean}) {
  return createServer((socket: Socket) => {
    let data = false, to = '', text = '', rest = '';
    const say = (line: string) => socket.write(line + '\r\n');
    socket.on('error', () => undefined);
    if (mode.down) {say('421 not now'); socket.end(); return;}
    say('220 pretend');
    const answer = (line: string) => {
      if (data && line !== '.') {text += line + '\n'; return;}
      if (data) {
        data = false;
        handed.push({to, once: /^Resend-Idempotency-Key: (.+)$/im.exec(text)?.[1] ?? ''});
      } else if (line.startsWith('RCPT TO:')) to = line.slice(line.indexOf('<') + 1, line.indexOf('>'));
      else if (line === 'DATA') {data = true; text = ''; say('354 go'); return;}
      else if (line === 'QUIT') {say('221 bye'); socket.end(); return;}
      say('250 ok');
    };
    socket.on('data', chunk => {
      const lines = (rest + chunk.toString()).split('\r\n');
      rest = lines.pop() ?? '';
      lines.forEach(answer);
    });
  });
}

test('the sender reaches everyone once, and keeps everyone in line while the mail service is down', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const files = (await readdir('supabase/migrations')).filter(p => p.endsWith('.sql') &&
    p !== '20261014224708_contacts_private_owner_pilot_v1.sql' && !/worship_duty_(live_activation|live_setup|operations)/.test(p)).sort();
  for (const path of ['supabase/tests/bootstrap.sql', ...files.map(p => 'supabase/migrations/' + p)]) await db.exec(await readFile(path, 'utf8'));
  await db.exec(`set session_replication_role=replica;
    insert into app_private.concert_events(id,title,event_date,start_time,venue,details,rsvp_open,status,public_rsvp,created_by,updated_by)
      values ('${EVENT}','Fictional Concert','2027-01-10','16:30','Fictional Hall','',true,'active',true,'${EVENT}','${EVENT}');
    update app_private.app_modules set status='approved',approved_at=now() where module_key='concert';
    insert into app_private.concert_tickets(id,event_id,token_digest,guest_name,email,party_size,status)
      select ('00000000-0000-4000-9000-'||lpad(g::text,12,'0'))::uuid,'${EVENT}',encode(sha256(('t'||g)::bytea),'hex'),'Guest '||g,'guest'||g||'@example.invalid',1,'active'
      from generate_series(1,12) g;
    set session_replication_role=origin;
    create or replace function app_private.concert_outreach_now() returns timestamptz language sql stable set search_path='' as $$ select '2027-01-09T17:00:00Z'::timestamptz $$`);

  const handed: Handed[] = [], mode = {down: true};
  const server = mailServer(handed, mode);
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const env = process.env;
  t.after(() => {process.env = env;});
  process.env = {PATH: env.PATH, LVZ_EMAIL_DELIVERY_ENABLED: 'true', LVZ_SMTP_HOST: '127.0.0.1', LVZ_SMTP_FROM: 'from@example.invalid',
    LVZ_SMTP_PORT: String((server.address() as {port: number}).port), LVZ_CONCERT_TOKEN_SECRET: 'x'.repeat(40)} as unknown as NodeJS.ProcessEnv;

  (globalThis as Record<string, unknown>).lvzOutreachRpc = async (name: string, args: Record<string, unknown> = {}) => {
    const keys = Object.keys(args);
    try {
      await db.exec('set role service_role');
      const {rows} = await db.query<{v: unknown}>(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) as v`, keys.map(k => args[k]));
      return {data: rows[0].v, error: null};
    } catch (error) {return {data: null, error: {code: (error as {code?: string}).code}};}
    finally {await db.exec('reset role');}
  };
  const stub = (code: string) => ({url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true});
  const hooks = registerHooks({resolve(specifier, context, next) {
    if (specifier === 'server-only') return stub('');
    if (/^\.{1,2}\/(server\/)?supabase$/.test(specifier)) return stub('export const authAdminClient=()=>({rpc:(n,a)=>globalThis.lvzOutreachRpc(n,a)});export const requireMember=()=>{};');
    if (/^\.{1,2}\/(server\/)?config$/.test(specifier)) return stub("export const settings=()=>({local:true,production:false,origin:'http://127.0.0.1:3000'});");
    if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier) && context.parentURL?.includes('/lib/') && !context.parentURL.includes('node_modules')) return next(specifier + '.ts', context);
    return next(specifier, context);
  }});
  t.after(() => hooks.deregister());
  const {runConcertOutreach} = await import('../../lib/concert/outreach.ts');
  const now = new Date('2027-01-09T17:00:00Z');

  const down = await runConcertOutreach(now);
  assert.deepEqual(down.results, {reminder: {queued: 12, sent: 0, failed: 0}});
  assert.equal(down.waiting, 12, 'an outage leaves everyone in line');
  assert.equal(handed.length, 0);

  mode.down = false;
  for (let i = 0; i < 20 && handed.length < 12; i++) await runConcertOutreach(now, Date.now() + 250);
  const last = await runConcertOutreach(now);
  assert.equal(last.waiting, 0);
  assert.equal(last.claimingExhausted, true);
  assert.equal(handed.length, 12);
  assert.equal(new Set(handed.map(h => h.to)).size, 12);
  assert.equal(new Set(handed.map(h => h.once)).size, 12);
  assert.ok(handed.every(h => /^outreach\/[0-9a-f-]{36}$/.test(h.once)));
  assert.equal((await db.query<{sent: number}>("select sent from app_private.mail_days where day='2027-01-09'")).rows[0].sent, 12);
});
