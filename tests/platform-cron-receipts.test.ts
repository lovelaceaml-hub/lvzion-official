import test from 'node:test';
import assert from 'node:assert/strict';
import {concertCronOutcome,talkCronOutcome} from '../lib/cron-outcomes.ts';

test('outreach distinguishes no event, failure, partial work and a completed call',()=>{
 assert.equal(concertCronOutcome('closed',true,0),'succeeded');
 assert.equal(concertCronOutcome('unavailable',true,0),'failed');
 assert.equal(concertCronOutcome('ready',false,0),'partial');
 assert.equal(concertCronOutcome('ready',true,1),'partial');
 assert.equal(concertCronOutcome('ready',true,0),'succeeded');
});
test('uncleared Talk files and a full page are partial',()=>{
 assert.equal(talkCronOutcome(0),'succeeded');
 assert.equal(talkCronOutcome(1),'partial');
 assert.equal(talkCronOutcome(0,true),'partial');
});

test('private receipt writes preserve job responses and execute each job once',async t=>{
 const {registerHooks}=await import('node:module');
 const fixtureUrl='data:text/javascript,'+encodeURIComponent(`
  export const fixture={calls:[],receipts:[],receiptError:true,talkError:false,concertError:false};
  export const NextResponse=Response;
  export const cronAuthorized=header=>header==='Bearer '+'x'.repeat(32);
  export const json=(value,status=200)=>Response.json(value,{status});
  export const removeTalkObjects=async()=>false;
  export const authAdminClient=()=>({rpc(name,args){
   fixture.calls.push(name);
   if(name==='lvz_cron_receipt_record'){
    fixture.receipts.push(args);
    return {abortSignal:async()=>({error:fixture.receiptError?new Error('fictional internal receipt failure'):null})};
   }
   return {error:fixture.talkError,data:{removedMessages:2,abandonedUploads:1,trash:['fictional/private/file']}};
  }});
  export const runConcertOutreach=async()=>{
   fixture.calls.push('concert-job');
   if(fixture.concertError)throw new Error('fictional internal outreach failure');
   return {event:'ready',due:['reminder'],results:{reminder:{queued:3,sent:2,failed:1}},claimingExhausted:false};
  };
 `);
 const hook=registerHooks({resolve(specifier,context,next){
  const source=context.parentURL??'';
  if(source.includes('/app/api/talk/maintenance/')||source.includes('/app/api/concert/outreach/')||source.endsWith('/lib/server/cron-receipt.ts')){
   if(specifier==='server-only')return next('data:text/javascript,',context);
   if(/^(?:next\/server)$|\/(?:supabase|talk|outreach|routes)$/.test(specifier))return next(fixtureUrl,context);
   if(/\/(?:cron-receipt|cron-outcomes)$/.test(specifier))return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());
 const secret=process.env.CRON_SECRET;
 process.env.CRON_SECRET='x'.repeat(32);
 t.after(()=>{if(secret===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=secret;});
 const warn=t.mock.method(console,'warn',()=>{});
 const {fixture}=await import(fixtureUrl);
 const talk=await import('../app/api/talk/maintenance/route.ts');
 const concert=await import('../app/api/concert/outreach/route.ts');
 const denied=new Request('https://fixture.invalid/');
 const request=new Request('https://fixture.invalid/',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}});
 assert.equal((await talk.GET(denied)).status,401);
 assert.equal((await concert.GET(denied)).status,401);
 assert.deepEqual(fixture.calls,[]);

 const talkResponse=await talk.GET(request);
 assert.equal(talkResponse.status,200);
 assert.deepEqual(await talkResponse.json(),{removedMessages:2,abandonedUploads:1,filesRemoved:0,filesWaiting:1});
 const concertResponse=await concert.GET(request);
 assert.equal(concertResponse.status,200);
 assert.deepEqual(await concertResponse.json(),{event:'ready',due:['reminder'],results:{reminder:{queued:3,sent:2,failed:1}}});
 assert.deepEqual(fixture.calls,['talk_maintenance','lvz_cron_receipt_record','concert-job','lvz_cron_receipt_record']);
 const counts=(receipt:Record<string,unknown>)=>{
  const {p_started_at:startedAt,...fields}=receipt;
  assert.equal(typeof startedAt,'string');
  return fields;
 };
 assert.deepEqual(fixture.receipts.map(counts),[
  {p_job:'talk-maintenance',p_outcome:'partial',p_completed:0,p_failed:null,p_waiting:1},
  {p_job:'concert-outreach',p_outcome:'partial',p_completed:2,p_failed:1,p_waiting:null}
 ]);
 assert.deepEqual(warn.mock.calls.map(call=>call.arguments),[
  ['lvz-cron-receipt-write-failed',{job:'talk-maintenance',outcome:'partial'}],
  ['lvz-cron-receipt-write-failed',{job:'concert-outreach',outcome:'partial'}]
 ]);

 fixture.receiptError=false;
 fixture.talkError=true;
 fixture.concertError=true;
 for(const [handler,error] of [[talk.GET,'Talk clean up failed.'],[concert.GET,'Outreach run failed.']] as const){
  const response=await handler(request);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error});
 }
 assert.deepEqual(fixture.receipts.slice(2).map(counts),[
  {p_job:'talk-maintenance',p_outcome:'failed',p_completed:null,p_failed:null,p_waiting:null},
  {p_job:'concert-outreach',p_outcome:'failed',p_completed:null,p_failed:null,p_waiting:null}
 ]);
});
