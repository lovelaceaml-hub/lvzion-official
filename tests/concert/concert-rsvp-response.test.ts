import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

test('public RSVP opens a new ticket and gives a neutral acknowledgment for a repeat', async t => {
 const origin = 'https://concert.example.invalid';
 const newId = '10000000-0000-4000-8000-000000000001';
 const savedId = '10000000-0000-4000-8000-000000000002';
 const eventId = '10000000-0000-4000-8000-000000000003';
 const token = 'x'.repeat(43);
 const ticketPath = '/concert/ticket/' + token;

 // Load the route with fictional infrastructure. Its actual POST, parser and response branches run.
 const stateUrl = 'data:text/javascript,' + encodeURIComponent(
  'export const state={created:true,emailed:true,human:true,limits:0,writes:0,refreshes:0,receipts:[]};',
 );
 const stubs: Record<string, string> = {
  'next/server': 'export function after() { throw Error("Unexpected callback"); }',
  'concert/sheet-sync': 'export function scheduleConcertSheetSync() { state.refreshes++; }',
  'concert/registration-server': 'export function deliverConcertMail() { throw Error("Unexpected host receipt"); }',
  'server/http': 'export const body = request => request.json();',
  'server/bot-protection': 'export function verifyHuman() { if (!state.human) throw Error("No proof"); }',
  'server/supabase': 'export const authAdminClient = () => ({rpc:async () => { state.limits++; return {data:true}; }});',
  'server/config': 'export const settings = () => ({rateSecret:"fictional limiter secret"});',
  'concert/server': `
    export const newTicket = () => ({id:${JSON.stringify(newId)},digest:'fictional digest'});
    export const digest = value => value;
    export const ticketTokenFor = () => ${JSON.stringify(token)};
    export const ticketUrl = () => ${JSON.stringify(origin + ticketPath)};
  `,
  'concert/routes': `
    export const failure = error => Response.json({error:error.message,code:error.code},{status:error.status});
    export const json = payload => Response.json(payload);
    export async function call(_admin, name) {
      if (name !== "concert_register_guest_party") throw Error("Unexpected RPC");
      state.writes++;
      return {created:state.created,ticketId:state.created?${JSON.stringify(newId)}:${JSON.stringify(savedId)}};
    }
    export async function sendTicket(id, options) {
      if (options?.automatic !== true) throw Error("Expected the automatic-receipt cutoff");
      state.receipts.push(id); return state.emailed;
    }
  `,
 };
 const routeUrl = new URL('../../app/api/concert/rsvp/route.ts', import.meta.url).href;
 const hook = registerHooks({
  resolve(specifier, context, resolve) {
   if (context.parentURL !== routeUrl) return resolve(specifier, context);
   const key = specifier.replace('../../../../lib/', '');
   const source = stubs[key];
   if (!source) return resolve(specifier.startsWith('.') ? specifier + '.ts' : specifier, context);
   return resolve('data:text/javascript,' + encodeURIComponent(`import {state} from ${JSON.stringify(stateUrl)};\n${source}`), context);
  },
 });
 t.after(() => hook.deregister());
 const {state} = await import(stateUrl);
 const {POST} = await import('../../app/api/concert/rsvp/route.ts');
 const submit = () => POST(new Request(origin + '/api/concert/rsvp', {
  method:'POST', headers:{'Content-Type':'application/json'},
  body:JSON.stringify({eventId,name:'Fictional Guest',email:'guest@example.invalid',inviterName:'Fictional Host',partySize:1,attendeeNames:[]}),
 }));

 const created = await submit();
 assert.equal(created.status, 200);
 assert.deepEqual(await created.json(), {ok:true,emailed:true,ticketUrl:origin + ticketPath,ticketPath});

 state.created = false;
 for (const emailed of [true, false]) {
  state.emailed = emailed;
  const repeated = await submit();
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), {ok:true});
 }
 assert.equal(state.refreshes, 1);
 assert.deepEqual(state.receipts, [newId,savedId,savedId]);

 state.human = false;
 const rejected = await submit();
 assert.equal(rejected.status, 403);
 assert.equal((await rejected.json()).code, 'verification');
 assert.equal(state.limits, 3);
 assert.equal(state.writes, 3);
 assert.deepEqual(state.receipts, [newId,savedId,savedId]);
});
