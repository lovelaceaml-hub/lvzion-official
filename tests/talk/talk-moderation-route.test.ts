import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';

const reportId='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const postId='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const reporterId='aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
const origin='https://reports.example.invalid';
const scope='/api/talk/reports';
const createdAt='2026-12-18T12:00:00Z';
const closedAt='2026-12-18T13:00:00Z';
const metadata={id:reportId,createdAt,closedAt:null,outcome:null};
const reporter={id:reporterId,name:'Fictional Reporter'};
const sensitive={text:'Fictional reported text',reason:'Fictional reason',canRemove:true,reporter:{...reporter,email:'hidden@example.invalid'},
 conversation:'A different message',attachments:['not part of the case'],author:{id:postId}};

test('Talk moderation routes use current member authority and strictly project report records',async t=>{
 const stub=(source:string)=>'data:text/javascript,'+encodeURIComponent(source);
 const session=stub(`
  export const state={calls:[],actors:[],actor:'member',result:{data:null,error:null}};
  export const memberClient=async()=>{
   state.actors.push(state.actor);
   return state.actor==='anonymous'?null:{rpc:async(...args)=>{state.calls.push(args);return state.result;}};
  };
  export const signInRequired=()=>Response.json({code:'SIGN_IN'},{status:401,headers:{'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'}});
 `);
 const root=new URL('../../',import.meta.url);
 const http=new URL('lib/server/http.ts',root).href;
 const prefix=new URL('app/api/talk/reports/',root).href;
 const handler=new URL('lib/server/talk-moderation.ts',root).href;
 const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL===http){
   if(specifier==='next/server')return next(stub('export const NextResponse=Response;'),context);
   if(specifier==='./config')return next(stub(`export const settings=()=>({origin:${JSON.stringify(origin)}});`),context);
  }
  if(context.parentURL===handler&&specifier==='./member-route')return next(session,context);
  if(specifier==='server-only'&&(context.parentURL===handler||context.parentURL===http))return next(stub('export {};'),context);
  if(specifier.startsWith('.')&&!specifier.endsWith('.ts')&&(context.parentURL?.startsWith(prefix)||context.parentURL===handler||context.parentURL===http))return next(specifier+'.ts',context);
  return next(specifier,context);
 }});
 const previous=process.env.LVZ_TALK_MODERATION_ENABLED;
 t.after(()=>{
  hook.deregister();
  if(previous===undefined)delete process.env.LVZ_TALK_MODERATION_ENABLED;
  else process.env.LVZ_TALK_MODERATION_ENABLED=previous;
 });

 const {state}=await import(session);
 const collection=await import('../../app/api/talk/reports/route.ts');
 const detail=await import('../../app/api/talk/reports/[id]/route.ts');
 const count=await import('../../app/api/talk/reports/count/route.ts');
 const get=(suffix='')=>new Request(origin+scope+suffix);
 const post=(value:unknown,from=origin)=>new Request(origin+scope,{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(value)});
 const context={params:Promise.resolve({id:reportId})};
 const data=(value:unknown)=>{state.result={data:value,error:null};};
 const forbid=()=>{state.result={data:{...metadata,...sensitive},error:{code:'42501',message:'private database reason'}};};
 const assertPrivate=(response:Response)=>{
  assert.equal(response.headers.get('Cache-Control'),'private, no-store, max-age=0');
  assert.equal(response.headers.get('Vary'),'Cookie');
 };

 delete process.env.LVZ_TALK_MODERATION_ENABLED;
 assert.equal((await count.GET(get('/count'))).status,404);
 assert.deepEqual(state.actors,[]);
 process.env.LVZ_TALK_MODERATION_ENABLED='true';
 state.actor='anonymous';
 assert.equal((await collection.GET(get())).status,401);
 assert.equal((await detail.GET(get('/'+reportId),context)).status,401);
 assert.deepEqual(state.calls,[]);

 state.actor='member';
 const submission={messageId:postId,reason:'  Fictional reason  '};
 assert.equal((await collection.POST(post(submission,'https://other.example.invalid'))).status,400);
 assert.equal((await collection.POST(post({...submission,reporterId}))).status,400);
 assert.equal((await collection.POST(post({messageId:postId,reason:' '}))).status,400);
 assert.equal((await collection.POST(post({messageId:postId,reason:'é'.repeat(501)}))).status,400);
 assert.equal((await collection.GET(get('?authorId='+reporterId))).status,400);
 assert.equal((await count.GET(get('/count?spaceId='+postId))).status,400);
 assert.deepEqual(state.calls,[]);
 data({...sensitive,id:reportId});
 for(let attempt=0;attempt<2;attempt++){
  const saved=await collection.POST(post(submission));
  assertPrivate(saved);
  assert.deepEqual(await saved.json(),{id:reportId});
 }
 assert.deepEqual(state.calls.splice(0),Array(2).fill(['talk_report_submit',{p_message_id:postId,p_reason:'Fictional reason'}]));

 state.actor='current moderator';
 data({openCount:1,cases:[{...metadata,...sensitive}],...sensitive});
 const queue=await collection.GET(get());
 assertPrivate(queue);
 assert.deepEqual(await queue.json(),{openCount:1,cases:[metadata]});
 const total=await count.GET(get('/count'));
 assertPrivate(total);
 assert.deepEqual(await total.json(),{openCount:1});
 data({...metadata,...sensitive});
 const opened=await detail.GET(get('/'+reportId),context);
 assertPrivate(opened);
 assert.deepEqual(await opened.json(),{...metadata,text:sensitive.text,reason:sensitive.reason,canRemove:true,reporter});

 // Fresh RPC authorization is required for each detail and resolution, even after a previous successful read.
 for(const actor of ['former moderator','out-of-scope moderator','reported author','owner who authored the post']){
  state.actor=actor;
  forbid();
  const result=await detail.GET(get('/'+reportId),context);
  assert.equal(result.status,403);
  assertPrivate(result);
  assert.equal((await result.json()).code,'REPORT_DENIED');
  const resolution=await detail.POST(post({outcome:'removed',confirmed:true}),context);
  assert.equal(resolution.status,403);
  assert.equal((await resolution.json()).code,'REPORT_DENIED');
 }

 state.actor='owner outside the space';
 state.calls.length=0;
 data({...metadata,...sensitive});
 assert.equal((await (await detail.GET(get('/'+reportId),context)).json()).canRemove,true);
 assert.equal((await detail.POST(post({outcome:'removed'}),context)).status,400);
 assert.equal((await detail.POST(post({outcome:'removed',confirmed:true,messageId:postId}),context)).status,400);
 data({id:reportId,outcome:'removed',...sensitive});
 for(let attempt=0;attempt<2;attempt++){
  const resolved=await detail.POST(post({outcome:'removed',confirmed:true}),context);
  assertPrivate(resolved);
  assert.deepEqual(await resolved.json(),{id:reportId,outcome:'removed'});
 }
 assert.deepEqual(state.calls,[
  ['talk_report_get',{p_report_id:reportId}],
  ['talk_report_resolve',{p_report_id:reportId,p_outcome:'removed',p_confirm:true}],
  ['talk_report_resolve',{p_report_id:reportId,p_outcome:'removed',p_confirm:true}],
 ]);
 data({...metadata,...sensitive,closedAt,outcome:'removed'});
 assert.deepEqual(await (await detail.GET(get('/'+reportId),context)).json(),{id:reportId,createdAt,closedAt,outcome:'removed',reporter});
 state.result={data:null,error:{code:'23505',message:'private conflicting case'}};
 const changed=await detail.POST(post({outcome:'dismissed',confirmed:true}),context);
 assert.equal(changed.status,409);
 assert.equal((await changed.json()).code,'REPORT_CHANGED');

 // Cleanup's read-only outcome can coexist with ordinary closed cases and an open case.
 const mixed=[metadata,
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-000000000004',createdAt,closedAt,outcome:'dismissed'},
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',createdAt,closedAt,outcome:'expired'},
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-000000000006',createdAt,closedAt,outcome:'removed'}];
 data({openCount:1,cases:mixed.map(item=>({...item,...sensitive}))});
 assert.deepEqual(await (await collection.GET(get())).json(),{openCount:1,cases:mixed});
 for(const item of mixed){
  data({...item,...sensitive});
  const got=await detail.GET(get('/'+item.id),{params:Promise.resolve({id:item.id})});
  assert.equal(got.status,200);
  assert.deepEqual(await got.json(),item.outcome===null?
   {...item,reporter,text:sensitive.text,reason:sensitive.reason,canRemove:true}:{...item,reporter});
 }
 const callsBefore=state.calls.length;
 assert.equal((await detail.POST(post({outcome:'expired',confirmed:true}),context)).status,400);
 assert.equal(state.calls.length,callsBefore);

 state.actor='current moderator';
 data({id:reportId,outcome:'dismissed'});
 assert.deepEqual(await (await detail.POST(post({outcome:'dismissed',confirmed:true}),context)).json(),{id:reportId,outcome:'dismissed'});
 data({...metadata,id:postId,...sensitive});
 assert.equal((await detail.GET(get('/'+reportId),context)).status,503);
 state.result={data:null,error:{code:'PGRST202',message:'private SQL detail'}};
 const unavailable=await count.GET(get('/count'));
 assert.equal(unavailable.status,503);
 assert.doesNotMatch(await unavailable.text(),/private SQL/);
});
