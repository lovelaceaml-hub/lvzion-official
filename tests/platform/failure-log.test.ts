import test from 'node:test';
import assert from 'node:assert/strict';
import {logFailure,recordingFetch,requestFailure,safeCode,scrubMessage,supabaseTarget} from '../../lib/failure-log.ts';

function sink(){
 const lines:{level:string;text:string}[]=[];
 return{lines,error:(...a:unknown[])=>{lines.push({level:'error',text:a.join(' ')});},warn:(...a:unknown[])=>{lines.push({level:'warn',text:a.join(' ')});}};
}
const json=(body:unknown,status:number)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

// The code is read off to the side, so a recorded line appears a moment after the answer.
const settle=()=>new Promise(resolve=>setTimeout(resolve,10));

test('a scrubbed message keeps no email, link, id, token, quoted text or long number',()=>{
 const raw='Key (email)=(sister.kim@example.com) failed for "Sister Kim" at https://x.supabase.co/a?token=abc id 3f2b8c1e-1111-4222-8333-444455556666 eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.payload phone 7025551234';
 const cleaned=scrubMessage(raw)??'';
 for(const secret of ['sister.kim','example.com','Sister Kim','supabase.co','token=abc','3f2b8c1e','eyJhbGci','7025551234'])assert.ok(!cleaned.includes(secret),secret);
 assert.ok(cleaned.length<=160);
 assert.equal(scrubMessage(''),undefined);assert.equal(scrubMessage(42),undefined);
 assert.equal(scrubMessage('x'.repeat(500)+' '+'word '.repeat(100))!.length,160);
});

test('only short machine codes count as codes',()=>{
 assert.equal(safeCode('42501'),'42501');assert.equal(safeCode('TALK_DENIED'),'TALK_DENIED');
 assert.equal(safeCode('Sister Kim could not be saved'),undefined);assert.equal(safeCode('a@b.co'),undefined);assert.equal(safeCode(7),undefined);
});

test('a Supabase address is reduced to the service and what was asked, never its query or file path',()=>{
 assert.deepEqual(supabaseTarget('https://p.supabase.co/rest/v1/rpc/talk_unread?x=1'),{service:'rest',target:'rpc/talk_unread'});
 assert.deepEqual(supabaseTarget(new URL('https://p.supabase.co/rest/v1/members?id=eq.3f2b8c1e-1111-4222-8333-444455556666')),{service:'rest',target:'members'});
 assert.deepEqual(supabaseTarget(new Request('https://p.supabase.co/auth/v1/token?grant_type=password')),{service:'auth',target:'token'});
 assert.deepEqual(supabaseTarget('https://p.supabase.co/storage/v1/object/sign/talk-files/family-photo.jpg?token=abc'),{service:'storage'});
 assert.deepEqual(supabaseTarget('not an address'),{service:'unknown'});
});

test('a failed database call is recorded once and its answer reaches the caller untouched',async()=>{
 const out=sink();
 const body={code:'42P01',message:'relation "private_people" does not exist',details:'sister.kim@example.com'};
 const fetcher=recordingFetch(async()=>json(body,500),out);
 const response=await fetcher('https://p.supabase.co/rest/v1/rpc/member_workspace',{method:'POST'});
 assert.equal(response.status,500);assert.deepEqual(await response.json(),body);await settle();
 assert.equal(out.lines.length,1);assert.equal(out.lines[0].level,'error');
 assert.deepEqual(JSON.parse(out.lines[0].text.replace('lvz-failure ','')),{source:'supabase',service:'rest',target:'rpc/member_workspace',status:500,code:'42P01'});
 assert.ok(!out.lines[0].text.includes('private_people')&&!out.lines[0].text.includes('example.com'));
});

test('a refusal is a warning, an Auth refusal and a success are silent, an Auth outage is an error',async()=>{
 const out=sink();
 await recordingFetch(async()=>json({code:'42501',message:'TALK_DENIED'},403),out)('https://p.supabase.co/rest/v1/rpc/talk_inbox');await settle();
 assert.equal(out.lines.length,1);assert.equal(out.lines[0].level,'warn');assert.match(out.lines[0].text,/"code":"42501"/);
 await recordingFetch(async()=>json({error_code:'invalid_credentials',msg:'Invalid login credentials'},400),out)('https://p.supabase.co/auth/v1/token?grant_type=password');
 await recordingFetch(async()=>json([{id:1}],200),out)('https://p.supabase.co/rest/v1/members');
 assert.equal(out.lines.length,1);
 await recordingFetch(async()=>new Response('upstream gone',{status:502}),out)('https://p.supabase.co/auth/v1/user');await settle();
 assert.equal(out.lines.length,2);assert.equal(out.lines[1].level,'error');assert.match(out.lines[1].text,/"service":"auth","target":"user","status":502/);
});

test('a network failure is recorded and still thrown; an abandoned read is not a failure',async()=>{
 const out=sink();
 await assert.rejects(recordingFetch(async()=>{throw new TypeError('fetch failed');},out)('https://p.supabase.co/rest/v1/rpc/talk_unread'),/fetch failed/);
 assert.equal(out.lines.length,1);assert.match(out.lines[0].text,/"code":"NETWORK"/);
 const aborted=new Error('aborted');aborted.name='AbortError';
 await assert.rejects(recordingFetch(async()=>{throw aborted;},out)('https://p.supabase.co/rest/v1/rpc/talk_unread'));await settle();
 assert.equal(out.lines.length,1);
});

test('a failed answer whose body never arrives is handed to the caller at once',async()=>{
 const out=sink();
 const stalled=new Response(new ReadableStream({start(){/* never sends or closes */}}),{status:500});
 const response=await Promise.race([recordingFetch(async()=>stalled,out)('https://p.supabase.co/rest/v1/rpc/member_workspace'),
  new Promise<null>(resolve=>setTimeout(()=>resolve(null),500))]);
 assert.equal(response?.status,500);
});

test('a request error keeps the route pattern and the kind of error, not its words or the address that was asked',()=>{
 const error=Object.assign(new Error('Could not load ticket for guest@example.com'),{digest:'1234567890'});
 const record=requestFailure(error,{method:'GET',path:'/concert/ticket/secret-token-value?x=1'} as {method:string},{routePath:'/concert/ticket/[token]',routeType:'render'});
 assert.deepEqual(record,{source:'request',route:'/concert/ticket/[token]',routeType:'render',method:'GET',name:'Error',digest:'1234567890',code:undefined,message:undefined});
 assert.ok(!JSON.stringify(record).includes('secret-token-value'));
 assert.equal(requestFailure('plain text',{}, {}).message,undefined);
 // Words an app error carries could quote a person, so only the runtime's own messages are kept.
 assert.equal(requestFailure(new Error('Could not link Ben Example, phone 702-555-0147'),{},{}).message,undefined);
 assert.equal(requestFailure(new TypeError("Cannot read properties of undefined (reading 'name')"),{},{}).message,'Cannot read properties of undefined (reading [text])');
});

test('recording never throws, and undefined fields are left out',()=>{
 const out=sink();
 logFailure({source:'reply',status:503,code:undefined},out);
 assert.equal(out.lines[0].text,'lvz-failure {"source":"reply","status":503}');
 logFailure({source:'reply',status:503},{error(){throw new Error('log pipe closed');},warn(){}});
});
