import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

test('dispatch expires reminders, keeps retry tags stable and retries only the report',async t=>{
 const mockUrl='data:text/javascript,'+encodeURIComponent(`
  export const NextResponse=Response;
  export const fixture={calls:[],sent:[],batch:[],reportFails:0,talkClaimError:false,talkPayload:null};
  export const settings=()=>({origin:'https://push.example.invalid'});
  export const authAdminClient=()=>({rpc:async(op,args)=>{
   fixture.calls.push({op,args});
   if(op==='push_claim_for_delivery'&&fixture.talkClaimError)return {error:{code:'PGRST202'}};
   if(op==='push_claim'||op==='push_claim_for_delivery')return {data:fixture.batch};
   if(op==='push_talk_payload')return {data:fixture.talkPayload};
   if(fixture.reportFails-->0)throw Error('Fictional report timeout');
   return {data:1};
  }});
  export const sendNotification=async(subscription,payload,options)=>{
   fixture.sent.push({subscription,payload:JSON.parse(payload),options});
  };
 `);
 const source=new URL('../../lib/server/push.ts',import.meta.url).href;
 const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.endsWith('/app/api/notifications/dispatch/route.ts')){
   if(specifier==='next/server')return next(mockUrl,context);
   if(specifier.endsWith('/server/push'))return next(specifier+'.ts',context);
  }
  if(context.parentURL===source){
   if(specifier==='server-only')return next('data:text/javascript,',context);
   if(['web-push','./supabase','./config'].includes(specifier))return next(mockUrl,context);
   if(specifier==='../notifications/contract')return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());

 const {fixture}=await import(mockUrl);
 const {dispatchPush}=await import('../../lib/server/push.ts');
 const env={LVZ_PUSH_ENABLED:'true',LVZ_TALK_PUSH_ENABLED:'false',LVZ_VAPID_PUBLIC_KEY:'fixture-public',LVZ_VAPID_PRIVATE_KEY:'fixture-private'};
 for(const [key,value] of Object.entries(env)){
  const previous=process.env[key];
  t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
  process.env[key]=value;
 }
 const now=Date.parse('2026-12-19T07:59:45Z');
 t.mock.method(Date,'now',()=>now);
 const reminder={id:'fixture',attempt:1,expiresAt:now+15_000,kind:'reminders',title:'Worship Duty',
  body:'Your fictional duty is tomorrow.',url:'/modules/worship-duty',
  subscriptions:[{id:'fixture-phone',endpoint:'https://fcm.googleapis.com/fcm/send/fictional-phone'}]};
 fixture.batch=[reminder,{...reminder,id:'expired',expiresAt:now}];
 fixture.reportFails=1;
 assert.deepEqual(await dispatchPush(),{claimed:2,delivered:1,gone:0,failed:0});
 assert.equal(fixture.sent.length,1,'retrying the acknowledgment must not send again');
 assert.deepEqual(fixture.calls.map((call:{op:string})=>call.op),['push_claim','push_report','push_report']);
 assert.deepEqual(fixture.calls[1].args,fixture.calls[2].args);
 assert.deepEqual(fixture.calls[2].args.p_results.map((outcome:{expired:boolean})=>outcome.expired),[false,true]);

 const first=fixture.sent[0];
 assert.equal(first.options.TTL,15);
 assert.equal(first.payload.expiresAt,reminder.expiresAt);
 assert.match(first.options.topic,/^[A-Za-z0-9_-]{32}$/);
 assert.equal(first.payload.tag,'lvz-fixture');

 fixture.batch=[{...reminder,attempt:2}];
 await dispatchPush();
 assert.equal(fixture.sent[1].options.topic,first.options.topic);
 assert.equal(fixture.sent[1].payload.tag,first.payload.tag);

 const beforeDenied=fixture.sent.length;
 fixture.batch=[{...reminder,subscriptions:[
  {id:'unsupported-host',endpoint:'https://push.example.invalid/fictional'},
  {id:'unsupported-port',endpoint:'https://fcm.googleapis.com:8443/fictional'}
 ]}];
 assert.deepEqual(await dispatchPush(),{claimed:1,delivered:0,gone:2,failed:0});
 assert.equal(fixture.sent.length,beforeDenied,'invalid destinations never reach the mock transport');

 fixture.batch=[{...reminder,attempt:undefined}];
 await assert.rejects(dispatchPush(),/Missing claim version or deadline/);
 assert.equal(fixture.sent.length,2,'an older database contract cannot send');

 const talk={...reminder,id:'talk',kind:'announcements',title:'Talk',body:'Queued text',talk:true};
 fixture.batch=[talk];
 const beforeTalk=fixture.sent.length;
 await dispatchPush();
 assert.equal(fixture.sent.length,beforeTalk,'Talk gate off delivers nothing');

 process.env.LVZ_TALK_PUSH_ENABLED='true';
 fixture.talkClaimError=true;
 fixture.batch=[{...talk,talk:undefined},{...reminder,id:'non-talk'}];
 delete fixture.batch[0].talk; // The legacy contract has no discriminator.
 await dispatchPush();
 assert.equal(fixture.sent.length,beforeTalk+1,'missing sender schema still allows ordinary non-Talk delivery');
 assert.equal(fixture.sent.at(-1).payload.tag,'lvz-non-talk');

 fixture.talkClaimError=false;
 fixture.batch=[talk];
 await dispatchPush();
 assert.equal(fixture.sent.length,beforeTalk+1,'the live check can suppress a claim');
 fixture.talkPayload={body:'You have an update in Talk.',subscriptions:['fixture-phone']};
 await dispatchPush();
 assert.equal(fixture.sent.at(-1).payload.body,'You have an update in Talk.');
 fixture.talkPayload={body:'Current permitted fictional text',subscriptions:['fixture-phone']};
 await dispatchPush();
 assert.equal(fixture.sent.at(-1).payload.body,'Current permitted fictional text');
 fixture.talkPayload={body:'Current permitted fictional text',subscriptions:[]};
 const beforeRevoked=fixture.sent.length;
 await dispatchPush();
 assert.equal(fixture.sent.length,beforeRevoked,'no current device means no provider submission');

 process.env.LVZ_PUSH_ENABLED='false';
 fixture.calls.length=0;
 assert.deepEqual(await dispatchPush(),{claimed:0,delivered:0,gone:0,failed:0});
 assert.deepEqual(fixture.calls,[]);

 const endpoint=await import('../../app/api/notifications/dispatch/route.ts');
 const legacy='fictional-legacy'.repeat(3),dedicated='fictional-dedicated'.repeat(3);
 for(const key of ['CRON_SECRET','LVZ_PUSH_DISPATCH_SECRET']){
  const previous=process.env[key];
  t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous;});
 }
 const request=(secret:string)=>new Request('https://push.example.invalid/api/notifications/dispatch',{
  method:'POST',headers:{authorization:'Bearer '+secret}
 });
 process.env.CRON_SECRET=legacy;
 delete process.env.LVZ_PUSH_DISPATCH_SECRET;
 assert.equal((await endpoint.POST(request(legacy))).status,200,'legacy only when the dedicated setting is absent');

 process.env.LVZ_PUSH_DISPATCH_SECRET=dedicated;
 assert.equal((await endpoint.POST(request(legacy))).status,401,'the legacy credential cannot authorize a configured sender');
 assert.equal((await endpoint.POST(request(dedicated))).status,200);
 for(const invalid of ['', 'short', dedicated+' with a space',dedicated+'\n',dedicated+'sécret']){
  process.env.LVZ_PUSH_DISPATCH_SECRET=invalid;
  assert.equal((await endpoint.POST(request(legacy))).status,401,'an invalid configured value cannot fall back');
  assert.equal((await endpoint.POST(request(dedicated))).status,401);
 }
 assert.deepEqual(fixture.calls,[],'authentication checks with sending off never reach the database');

});
