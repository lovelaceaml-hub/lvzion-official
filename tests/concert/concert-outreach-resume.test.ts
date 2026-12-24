import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {resumeOutreach, smtpOutreachDisposition, type OutreachResolution} from '../../lib/concert/outreach-resume.ts';

test('only explicit SMTP recipient or DATA rejection establishes disposition',()=>{
  assert.equal(smtpOutreachDisposition({responseCode:451,command:'DATA'}),'transient_rejection');
  assert.equal(smtpOutreachDisposition({responseCode:550,command:'RCPT TO'}),'terminal_failure');
  assert.equal(smtpOutreachDisposition({responseCode:421,command:'CONN'}),'uncertain');
  assert.equal(smtpOutreachDisposition({responseCode:450,command:'DATA',response:'450 You have reached your daily email sending quota.'}),'quota');
  assert.equal(smtpOutreachDisposition({responseCode:550,command:'RCPT TO',response:'550 daily_quota_exceeded'}),'quota');
  assert.equal(smtpOutreachDisposition({responseCode:552,command:'RCPT TO',response:'552 mailbox over quota'}),'terminal_failure');
  assert.equal(smtpOutreachDisposition({responseCode:550,command:'MAIL FROM',response:'550 Domain not verified'}),'transient_rejection');
  assert.equal(smtpOutreachDisposition(new Error('socket closed after DATA')),'uncertain');
});

test('database-backed 137-row run resumes only unsent work after loss of accept acknowledgment', async()=>{
 const db=new PGlite();
 const event='00000000-0000-0000-0000-010101010101';
 type Row={id:string;email:string;attempt:number};
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema app_private; grant usage on schema app_private to service_role;
    create table app_private.concert_outreach(id uuid primary key, event_id uuid not null, kind text not null,
      recipient text not null, payload jsonb not null default '{}', status text not null default 'pending'
       check(status in ('pending','sending','sent','failed')), attempts integer not null default 0,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  `);
  await db.exec(await readFile('supabase/migrations/20261130180000_concert_outreach_retry_next_run.sql','utf8'));
  // Reproduce the existing wrapper and service-only grants from the base schema.
  await db.exec(`create function public.concert_outreach_claim(p_event_id uuid,p_kind text,p_limit integer)
      returns jsonb language sql security invoker set search_path='' as
      'select app_private.concert_outreach_claim(p_event_id,p_kind,p_limit)';
    revoke all on function public.concert_outreach_claim(uuid,text,integer),app_private.concert_outreach_claim(uuid,text,integer) from public;
    grant execute on function public.concert_outreach_claim(uuid,text,integer),app_private.concert_outreach_claim(uuid,text,integer) to service_role;`);
  await db.query(`insert into app_private.concert_outreach(id,event_id,kind,recipient)
    select ('00000000-0000-0000-0000-'||lpad(g::text,12,'0'))::uuid,$1,'thank_you',g||'@example.invalid'
    from generate_series(1,137) g`, [event]);
  await db.exec(await readFile('supabase/migrations/20261218220404_concert_outreach_safe_resume.sql','utf8'));
  for(const role of ['anon','authenticated']) {
   await db.exec('set role '+role);
   await assert.rejects(db.query('select public.concert_outreach_waiting($1,$2)',[event,'thank_you']),{code:'42501'});
   await assert.rejects(db.query("select public.concert_outreach_resolve($1,1,'accepted')",[event]),{code:'42501'});
   await db.exec('reset role');
  }
  await db.exec('set role service_role');
  async function claimOne() {
   const result=await db.query<{rows:Row[]}>("select public.concert_outreach_claim($1,'thank_you',1) as rows",[event]);
   return result.rows[0].rows[0];
  }
  async function resolve(row:Row,outcome:OutreachResolution) {
   const result=await db.query<{ok:boolean}>('select public.concert_outreach_resolve($1,$2,$3) as ok',[row.id,row.attempt,outcome]);
   assert.equal(result.rows[0].ok,true);
  }
  async function waiting() {
   const result=await db.query<{n:number}>("select public.concert_outreach_waiting($1,'thank_you') as n",[event]);
   return result.rows[0].n;
  }
  let ticks=0;
  const providerAccepted=new Set<string>();
  async function accept(row:Row) {
   assert.equal(providerAccepted.has(row.id),false,'must not call provider for a previously accepted row');
   providerAccepted.add(row.id);
   ticks++;
   return true;
  }
  const io={claimOne,resolve,deliver:accept,waiting};
  assert.deepEqual(await resumeOutreach(io,65,()=>ticks),{sent:65,failed:0,waiting:72});
  // Provider accepted #66, but process died before the matching DB update.
  const lostReply=await claimOne();
  await accept(lostReply);
  // Provider emitted no definite acceptance/rejection for #67, so the run stops safely.
  assert.deepEqual(await resumeOutreach({...io,deliver:async()=>{throw Error('synthetic disconnect');}},100,()=>ticks),{sent:0,failed:1,waiting:72});
  await db.exec('reset role');
  await db.exec("update app_private.concert_outreach set updated_at=now()-interval '25 hours' where status='sending'");
  await db.exec('set role service_role');
  // On the authorized catch-up, a known temporary refusal waits and a permanent refusal stays terminal.
  assert.deepEqual(await resumeOutreach({...io,deliver:async row=>{
   if (row.email==='68@example.invalid') throw {responseCode:451,command:'RCPT TO'};
   if (row.email==='69@example.invalid') throw {responseCode:550,command:'RCPT TO'};
   return accept(row);
  }},1000,()=>ticks),{sent:68,failed:2,waiting:4});
  assert.equal(providerAccepted.size,134);
  assert.equal((await claimOne()),undefined,'held, terminal and recent transient failure are not immediately retried');
  await db.exec('reset role');
  await db.exec("update app_private.concert_outreach set updated_at=now()-interval '2 hours' where status='failed'");
  await db.exec('set role service_role');
  // This tests claim eligibility only; no extension of the application send window.
  const safe=await claimOne();
  assert.equal(safe.email,'68@example.invalid');
  assert.equal(safe.attempt,2);
  await resolve(safe,'accepted');
  assert.equal(await claimOne(),undefined);
  assert.equal(await waiting(),3);
 } finally {await db.close();}
});
