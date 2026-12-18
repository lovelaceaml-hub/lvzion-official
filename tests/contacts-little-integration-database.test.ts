import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {handleAssistantRequest} from '../lib/assistant/handler.ts';
import type {AssistantRoute} from '../lib/assistant/handler.ts';
import type {Ai, AiRequest, AiResponse} from '../lib/assistant/planner.ts';

const pilot = '20261014224708_contacts_private_owner_pilot_v1.sql';
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const owner = 1;
const collaborator = 2;
const member = (n: number) => id(100 + n);
const auth = (n: number) => id(200 + n);
const session = (n: number) => id(300 + n);

const assistantWrites = new Set([
 'assistant_reply_v2', 'assistant_answer_v2', 'assistant_release_v2',
 'assistant_settle_v2', 'assistant_note_v2',
]);
const rpcArgs: Record<string, readonly string[]> = {
 my_membership_id: [],
 contacts_little_agenda_r1: [],
 contacts_command_r3: ['p_id', 'p_version', 'p_request', 'p_op', 'p_data'],
 contacts_little_command_r1: ['p_id', 'p_version', 'p_request', 'p_op', 'p_data'],
 assistant_begin_v2: ['p_chat', 'p_message'],
 assistant_reply_v2: ['p_actor', 'p_chat', 'p_question', 'p_text', 'p_proposal'],
 assistant_answer_v2: ['p_actor', 'p_proposal', 'p_answer'],
 assistant_release_v2: ['p_actor', 'p_chat', 'p_question'],
 assistant_settle_v2: ['p_actor', 'p_proposal', 'p_code'],
 assistant_note_v2: ['p_actor', 'p_proposal', 'p_text'],
};

async function setup(db: PGlite) {
 // The owner-only Contacts migration needs the fictional bootstrap owner before replay.
 const files = (await readdir('supabase/migrations'))
  .filter(name => name.endsWith('.sql') && !/worship_duty_(live_activation|live_setup|operations)/.test(name))
  .sort();
 const boundary = files.indexOf(pilot);
 assert.ok(boundary >= 0);
 await db.exec(await readFile('supabase/tests/bootstrap.sql', 'utf8'));
 for (const name of files.slice(0, boundary)) await db.exec(await readFile('supabase/migrations/' + name, 'utf8'));
 for (const n of [owner, collaborator]) {
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [auth(n), 'little-' + n + '@example.invalid']);
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [session(n), auth(n)]);
  await db.query("insert into public.members(id,display_name,status) values($1,$2,'intake')", [member(n), 'Fictional Member ' + n]);
  await db.query('insert into app_private.account_links(member_id,auth_user_id,username) values($1,$2,$3)', [member(n), auth(n), 'little_' + n]);
 }
 await db.query('insert into app_private.bootstrap_receipts(auth_user_id) values($1)', [auth(owner)]);
 await db.query("insert into app_private.role_assignments(member_id,role_key,appointed_by) values($1,'member_administrator',$1)", [member(owner)]);
 for (const name of files.slice(boundary)) await db.exec(await readFile('supabase/migrations/' + name, 'utf8'));
}

function scriptedProposal(command: Record<string, unknown>, seen?: AiRequest[]): Ai {
 let proposed = false;
 return async input => {
  seen?.push(structuredClone(input));
  if (proposed) return {stop_reason: 'end_turn', content: [{type: 'text', text: 'Review the contact.', citations: null}]};
  proposed = true;
  return {stop_reason: 'tool_use', content: [{
   type: 'tool_use', id: 'fictional-proposal', name: 'propose_change',
   input: {area: 'contacts', summary: 'Save a fictional contact', command},
  }]} as AiResponse;
 };
}

test('Little Contacts binds confirmation to the reviewed command through the real database', async t => {
 const db = new PGlite();
 const calls: {name: string; args: Record<string, unknown>}[] = [];
 try {
  await setup(db);

  // Only the network client and model are replaced. Proposal state and module writes use the real RPCs.
  const rpc = (actor: number, name: string, args: Record<string, unknown> = {}) => db.transaction(async tx => {
   const keys = rpcArgs[name];
   assert.ok(Object.hasOwn(rpcArgs, name), name);
   await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
    [auth(actor), JSON.stringify({session_id: session(actor)})]);
   await tx.exec(assistantWrites.has(name) ? 'set local role service_role' : 'set local role authenticated');
   const parameters = keys.map(key => {
    const value = args[key];
    return value !== null && (key === 'p_data' || (name === 'assistant_reply_v2' && key === 'p_proposal'))
     ? JSON.stringify(value) : value;
   });
   const placeholders = keys.map((_, index) => '$' + (index + 1)).join(',');
   return (await tx.query<{value: unknown}>('select public.' + name + '(' + placeholders + ') value', parameters)).rows[0].value;
  });

  const request = async (actor: number, route: Extract<AssistantRoute, 'ask' | 'confirm'>, body: Record<string, unknown>, ai: Ai = async () => {
   throw new Error('Confirmation should not call the model');
  }) => {
   const response = await handleAssistantRequest(new Request('https://fictional.example.invalid/api/assistant/' + route, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
   }), route, {
    ai, areas: () => new Set(['contacts']), readBody: req => req.json(),
    authorize: async () => {
     const actorId = await rpc(actor, 'my_membership_id');
     assert.equal(actorId, member(actor));
     return {rpc: async (name, args) => {
      const parameters = assistantWrites.has(name) ? {...args, p_actor: actorId} : args ?? {};
      calls.push({name, args: parameters});
      try {
       return {data: await rpc(actor, name, parameters), error: null};
      } catch (error) {
       return {data: null, error: {code: (error as {code?: string}).code}};
      }
     }};
    },
   });
   return {status: response.status, data: await response.json()};
  };

  const create = (n: number) => ({
   id: id(n), version: 0, requestId: id(n + 100), operation: 'create',
   data: {name: 'Fictional Contact ' + n, phone: '702-555-0115', preferred: 'unknown'},
  });
  const ask = async (command: Record<string, unknown>, chatId?: string, seen?: AiRequest[]) => {
   const result = await request(owner, 'ask', {
    message: 'A fictional Contacts request', page: '/modules/contacts', ...(chatId ? {chatId} : {}),
   }, scriptedProposal(command, seen));
   assert.equal(result.status, 200, JSON.stringify(result.data));
   assert.ok(result.data.proposal, JSON.stringify(result.data));
   return result.data;
  };
  const confirm = (actor: number, proposalId: string, answer = 'yes', extra: Record<string, unknown> = {}) =>
   request(actor, 'confirm', {proposalId, answer, ...extra});
  const count = async (name: string) => (await db.query<{count: number}>(
   'select count(*)::int count from contacts_private.records where display_name=$1', [name])).rows[0].count;
  const writes = () => calls.filter(call => call.name === 'contacts_little_command_r1');

  await t.test('only the owner can confirm and Yes executes the stored command once', async () => {
   const command = create(501);
   const draft = await ask(command);
   const proposalId = draft.proposal.id;
   assert.ok(draft.proposal.changes.some((change: {label: string}) => change.label.includes(command.data.name)));
   assert.ok(draft.proposal.changes.some((change: {label: string}) => change.label.includes(command.data.phone)));
   assert.equal(await count(command.data.name), 0);
   assert.equal(writes().length, 0);
   assert.equal((await confirm(collaborator, proposalId)).status, 404);
   assert.equal((await confirm(owner, proposalId, 'yes', {command: create(502)})).status, 400);
   assert.equal(writes().length, 0);
   assert.equal((await confirm(owner, proposalId)).data.saved, true);
   assert.equal((await confirm(owner, proposalId)).data.saved, true);
   assert.equal(await count(command.data.name), 1);
   assert.equal(writes().length, 1);
   assert.deepEqual(writes()[0].args.p_data, command.data);
   assert.notEqual(writes()[0].args.p_request, command.requestId);
  });

  await t.test('No, superseded questions, expiry and a mismatched stored command write nothing', async () => {
   const before = writes().length;
   const declined = await ask(create(503));
   assert.equal((await confirm(owner, declined.proposal.id, 'no')).data.saved, false);

   const superseded = await ask(create(504));
   await ask(create(505), superseded.chatId);
   assert.equal((await confirm(owner, superseded.proposal.id)).status, 409);

   const expired = await ask(create(506));
   await db.query("update app_private.assistant_proposals set expires_at=now()-interval '1 second' where id=$1", [expired.proposal.id]);
   const late = await confirm(owner, expired.proposal.id);
   assert.equal(late.data.saved, false);
   assert.match(late.data.reply, /expired/);

   const changed = await ask(create(507));
   await db.query(
    "update app_private.assistant_proposals set command=jsonb_set(command,'{command,data,name}',to_jsonb('Different fictional name'::text)) where id=$1",
    [changed.proposal.id]);
   assert.equal((await confirm(owner, changed.proposal.id)).data.saved, false);
   assert.equal(writes().length, before);
   for (const n of [503, 504, 506, 507]) assert.equal(await count(create(n).data.name), 0);
  });

  await t.test('a shared record stays outside Little and a stale Contacts version is refused', async () => {
   const contact = id(510);
   const appCommand = (actor: number, operation: string, version: number, data: Record<string, string>) =>
    rpc(actor, 'contacts_command_r3', {p_id: contact, p_version: version, p_request: crypto.randomUUID(), p_op: operation, p_data: data});
   await appCommand(owner, 'create', 0, {name: 'Fictional Shared Contact', phone: '702-555-0116'});
   await appCommand(owner, 'share', 1, {target: member(collaborator)});
   await appCommand(owner, 'interact', 2, {text: 'Fictional saved note sentinel', visibility: 'author'});
   await appCommand(collaborator, 'schedule', 3, {
    target: member(collaborator), due: new Date(Date.now() + 86400000).toISOString(), text: 'Fictional shared follow-up',
   });
   const logCommand = {p_id: contact, p_version: 4, p_request: crypto.randomUUID(), p_op: 'log', p_data: {kind: 'church'}};
   assert.deepEqual(await rpc(collaborator, 'contacts_little_agenda_r1'), []);
   await assert.rejects(rpc(collaborator, 'contacts_little_command_r1', logCommand), {code: '42501'});

   const owned = id(511), step = id(512);
   await rpc(owner, 'contacts_command_r3', {
    p_id: owned, p_version: 0, p_request: id(513), p_op: 'create', p_data: {name: 'Fictional Owned Contact'},
   });
   await rpc(owner, 'contacts_command_r3', {
    p_id: owned, p_version: 1, p_request: step, p_op: 'schedule',
    p_data: {target: member(owner), due: new Date(Date.now() + 86400000).toISOString(), text: 'Fictional owned follow-up'},
   });
   const agenda = [{id: step, title: 'Private Contacts activity', href: '/modules/contacts', delivery_enabled: false}];
   assert.deepEqual(await rpc(owner, 'contacts_little_agenda_r1'), agenda);

   const seen: AiRequest[] = [];
   const stale = await ask(create(515), undefined, seen);
   const opening = JSON.parse(String(seen[0].messages[0].content));
   assert.deepEqual(JSON.parse(opening.pageData), agenda);
   assert.doesNotMatch(JSON.stringify(seen), /saved note sentinel|shared follow-up|owned follow-up|Fictional Shared Contact|Fictional Owned Contact|702-555-0116/);
   await appCommand(owner, 'edit', 4, {name: 'Fictional newer contact revision'});
   await assert.rejects(rpc(owner, 'contacts_little_command_r1', logCommand), {code: '40001'});

   const target = await db.query<{id: string}>(
    "select command->'validated'->'args'->>'p_id' id from app_private.assistant_proposals where id=$1",
    [stale.proposal.id]);
   await rpc(owner, 'contacts_command_r3', {
    p_id: target.rows[0].id, p_version: 0, p_request: id(516), p_op: 'create',
    p_data: {name: 'Fictional competing contact'},
   });
   const result = await confirm(owner, stale.proposal.id);
   assert.equal(result.data.saved, false);
   assert.match(result.data.reply, /changed since/);
   assert.equal(await count('Fictional competing contact'), 1);
   assert.equal(await count(create(515).data.name), 0);
   const activity = await db.query<{count: number}>('select count(*)::int count from contacts_private.activities where contact_id=$1', [contact]);
   assert.equal(activity.rows[0].count, 0);
  });
 } finally {
  await db.close();
 }
});
