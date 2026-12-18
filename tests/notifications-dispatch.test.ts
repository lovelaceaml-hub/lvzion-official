import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

test('dispatch expires reminders, keeps retry tags stable and retries only the report',async t=>{
 const mockUrl='data:text/javascript,'+encodeURIComponent(`
  export const fixture={calls:[],sent:[],batch:[],reportFails:0};
  export const settings=()=>({origin:'https://push.example.invalid'});
  export const authAdminClient=()=>({rpc:async(op,args)=>{
   fixture.calls.push({op,args});
   if(op==='push_claim')return {data:fixture.batch};
   if(fixture.reportFails-->0)throw Error('Fictional report timeout');
   return {data:1};
  }});
  export const sendNotification=async(subscription,payload,options)=>{
   fixture.sent.push({subscription,payload:JSON.parse(payload),options});
  };
 `);
 const source=new URL('../lib/server/push.ts',import.meta.url).href;
 const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL===source){
   if(specifier==='server-only')return next('data:text/javascript,',context);
   if(['web-push','./supabase','./config'].includes(specifier))return next(mockUrl,context);
   if(specifier==='../notifications/contract')return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());

 const {fixture}=await import(mockUrl);
 const {dispatchPush}=await import('../lib/server/push.ts');
 const env={LVZ_PUSH_ENABLED:'true',LVZ_VAPID_PUBLIC_KEY:'fixture-public',LVZ_VAPID_PRIVATE_KEY:'fixture-private'};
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

 fixture.batch=[{...reminder,attempt:undefined}];
 await assert.rejects(dispatchPush(),/Missing claim version or deadline/);
 assert.equal(fixture.sent.length,2,'an older database contract cannot send');

 process.env.LVZ_PUSH_ENABLED='false';
 fixture.calls.length=0;
 assert.deepEqual(await dispatchPush(),{claimed:0,delivered:0,gone:0,failed:0});
 assert.deepEqual(fixture.calls,[]);
});
