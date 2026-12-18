import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const prayerId='c0000000-0000-4000-8000-000000000001';
const replyId='c0000000-0000-4000-8000-000000000002';
const requestId='c0000000-0000-4000-8000-000000000003';
const origin='https://example.invalid';
const date='2026-12-18';

test('Prayer routes use the member session and expose only the agreed counts and reply contract',async t=>{
 const stub=(source:string)=>'data:text/javascript,'+encodeURIComponent(source);
 const countsRoute=new URL('../../app/api/group-goals/prayers/[id]/counts/route.ts',import.meta.url).href;
 const repliesRoute=new URL('../../app/api/group-goals/prayers/[id]/replies/route.ts',import.meta.url).href;
 const gate=new URL('../../lib/server/group-prayers.ts',import.meta.url).href;
 const previousFlag=process.env.LVZ_GROUP_PRAYERS_ENABLED;
 delete process.env.LVZ_GROUP_PRAYERS_ENABLED;
 t.after(()=>{
  if(previousFlag===undefined)delete process.env.LVZ_GROUP_PRAYERS_ENABLED;
  else process.env.LVZ_GROUP_PRAYERS_ENABLED=previousFlag;
 });
 const http=new URL('../../lib/server/http.ts',import.meta.url).href;
 const session=stub(`
  import {reply} from ${JSON.stringify(http)};
  export const state={calls:[],signedIn:true,result:{data:null,error:null}};
  export const memberClient=async()=>state.signedIn?{rpc:async(...args)=>{
   state.calls.push(args);return state.result;
  }}:null;
  export const signInRequired=()=>reply({code:'SIGN_IN',error:'Sign in required.'},401);
 `);
 const hook=registerHooks({resolve(specifier,context,next){
  const parent=context.parentURL&&decodeURIComponent(context.parentURL);
  if(parent===decodeURIComponent(countsRoute)||parent===decodeURIComponent(repliesRoute)){
   if(specifier.endsWith('/server/member-route'))return next(session,context);
   return next(specifier+'.ts',context);
  }
  if(parent===gate&&specifier==='server-only')return next(stub('export {};'),context);
  if(context.parentURL===http){
   if(specifier==='server-only')return next(stub('export {};'),context);
   if(specifier==='next/server')return next(stub('export const NextResponse=Response;'),context);
   if(specifier==='./config')return next(stub(`export const settings=()=>({origin:${JSON.stringify(origin)}});`),context);
   if(specifier==='../contracts')return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());

 const {state}=await import(session);
 const counts=await import('../../app/api/group-goals/prayers/[id]/counts/route.ts');
 const replies=await import('../../app/api/group-goals/prayers/[id]/replies/route.ts');
 const context={params:Promise.resolve({id:prayerId})};
 const get=(part:string,query='')=>new Request(origin+'/api/group-goals/prayers/'+prayerId+'/'+part+query);
 const post=(part:string,payload:unknown,requestOrigin=origin,query='',contentType='application/json')=>new Request(
  get(part,query),{method:'POST',headers:{origin:requestOrigin,'content-type':contentType},body:JSON.stringify(payload)});
 const privateResponse=(result:Response)=>{
  assert.equal(result.headers.get('Cache-Control'),'private, no-store, max-age=0');
  assert.equal(result.headers.get('Vary'),'Cookie');
 };
 const show=(data:unknown)=>{state.result={data,error:null};};
 const fail=(message:string,code?:string)=>{state.result={data:null,error:{message,code}};};
 const input={date,count:0,expectedVersion:2,requestId};
 const postReply={op:'reply.post',requestId,body:'  Fictional reply\nsecond line  '};

 assert.equal(counts.dynamic,'force-dynamic');
 assert.equal(replies.dynamic,'force-dynamic');
 for(const response of [await counts.GET(get('counts'),context),await counts.POST(post('counts',input),context),
  await replies.GET(get('replies'),context),await replies.POST(post('replies',postReply),context)]){
  assert.equal(response.status,404);
  privateResponse(response);
 }
 assert.deepEqual(state.calls,[]);
 process.env.LVZ_GROUP_PRAYERS_ENABLED='true';
 state.signedIn=false;
 for(const response of [await counts.GET(get('counts'),context),await counts.POST(post('counts',input),context),
  await replies.GET(get('replies'),context),await replies.POST(post('replies',postReply),context)]){
  assert.equal(response.status,401);
  privateResponse(response);
 }
 state.signedIn=true;
 const badId={params:Promise.resolve({id:'not-an-id'})};
 assert.equal((await counts.GET(get('counts'),badId)).status,400);
 assert.equal((await replies.GET(get('replies'),badId)).status,400);
 assert.equal((await counts.GET(get('counts','?memberId=fictional'),context)).status,400);
 assert.equal((await replies.GET(get('replies','?before=bad'),context)).status,400);
 assert.equal((await replies.GET(get('replies',`?before=${replyId}&before=${replyId}`),context)).status,400);
 assert.equal((await replies.GET(get('replies','?group=fictional'),context)).status,400);
 for(const invalid of [{...input,memberId:'fictional'},{...input,prayerId:replyId},{...input,count:-1},
  {...input,count:1.1},{...input,count:'1'},{...input,count:2147483648},{...input,date:'2026-02-30'},
  {...input,date:'2026-12-18T00:00:00Z'},{...input,expectedVersion:-1},{...input,expectedVersion:null},{...input,requestId:'bad'}]){
  assert.equal((await counts.POST(post('counts',invalid),context)).status,400);
 }
 for(const invalid of [{...postReply,prayerId:replyId},{...postReply,fileIds:[]},{...postReply,body:'   '},
  {...postReply,body:'x'.repeat(2001)},{...postReply,body:'one\ttwo'},
  {op:'reply.edit',requestId,body:'Missing reply ID'}, {op:'thread.close',requestId,closed:'true'}]){
  assert.equal((await replies.POST(post('replies',invalid),context)).status,400);
 }
 assert.equal((await counts.POST(post('counts',input,'https://other.invalid'),context)).status,400);
 assert.equal((await replies.POST(post('replies',postReply,origin,'','text/plain'),context)).status,400);
 assert.equal((await replies.POST(post('replies',postReply,origin,'?before='+replyId),context)).status,400);
 assert.equal((await replies.POST(post('replies',{...postReply,body:'x'.repeat(9000)}),context)).status,400);
 assert.deepEqual(state.calls,[]);

 const personal={daily:[{date,count:0,version:3}],total:0,activeDays:0};
 const group={daily:[{date,count:2}],total:2,activeDays:1};
 show({prayerId,today:date,personal,group:{...group,daily:[{...group.daily[0],memberId:'not exposed'}],
  members:['not exposed']},debug:'not exposed'});
 const snapshot=await counts.GET(get('counts'),context);
 assert.equal(snapshot.status,200);
 privateResponse(snapshot);
 assert.deepEqual(await snapshot.json(),{prayerId,today:date,personal,group});
 assert.deepEqual(state.calls.pop(),['group_prayer_counts',{p_prayer:prayerId}]);

 const contributor={memberId:replyId,name:'Fictional Member',daily:[{date,count:2}],total:2,activeDays:1};
 show({prayerId,today:date,personal,group,people:[{...contributor,internal:'not exposed'}]});
 const named=await counts.GET(get('counts'),context);
 privateResponse(named);
 assert.deepEqual(await named.json(),{prayerId,today:date,personal,group,people:[contributor]});
 show({prayerId,today:date,personal,group,people:[]});
 assert.deepEqual(await (await counts.GET(get('counts'),context)).json(),{prayerId,today:date,personal,group,people:[]});
 assert.deepEqual(state.calls.splice(0),Array.from({length:2},()=>['group_prayer_counts',{p_prayer:prayerId}]));

 // Zero is sent through the normal member RPC with only the caller's versioned day in the response.
 show({date,count:0,version:3,groupId:'not exposed',prayerId,memberId:'not exposed'});
 const cleared=await counts.POST(post('counts',input),context);
 assert.equal(cleared.status,200);
 privateResponse(cleared);
 assert.deepEqual(await cleared.json(),{date,count:0,version:3});
 assert.deepEqual(state.calls.pop(),['group_prayer_count_set',{p_prayer:prayerId,p_date:date,p_count:0,p_expected_version:2,p_request_id:requestId}]);

 show({date,count:1,version:1});
 assert.equal((await counts.POST(post('counts',{...input,count:1,expectedVersion:0}),context)).status,200);
 assert.equal(state.calls.pop()?.[1].p_expected_version,0);
 fail('GG_STALE','40001');
 const stale=await counts.POST(post('counts',input),context);
 assert.equal(stale.status,409);
 privateResponse(stale);
 assert.equal((await stale.json()).code,'GG_STALE');
 state.calls.pop();
 fail('Internal information','42501');
 const denied=await counts.GET(get('counts'),context);
 assert.equal(denied.status,403);
 privateResponse(denied);
 assert.equal((await denied.json()).code,'GG_DENIED');
 state.calls.pop();
 show({prayerId:replyId,today:date,personal,group});
 assert.equal((await counts.GET(get('counts'),context)).status,503);
 state.calls.pop();

 const reply={id:replyId,author:'Fictional Author',body:'A reply',createdAt:date+'T18:00:00Z',editedAt:null,canEdit:false,canRemove:false};
 const thread={prayerId,closed:false,canModerate:false,replyCount:1,replies:[reply]};
 show({...thread,replies:[{...reply,authorId:'not exposed'}]});
 const page=await replies.GET(get('replies','?before='+replyId),context);
 assert.equal(page.status,200);
 privateResponse(page);
 assert.deepEqual(await page.json(),thread);
 assert.deepEqual(state.calls.pop(),['talk_prayer_thread',{p_prayer:prayerId,p_before:replyId}]);
 assert.equal((await replies.GET(get('replies'),context)).status,200);
 assert.deepEqual(state.calls.pop(),['talk_prayer_thread',{p_prayer:prayerId,p_before:null}]);

 show({ok:true,id:replyId,internal:'not exposed'});
 for(const [command,expected] of [
  [postReply,{...postReply,body:'Fictional reply\nsecond line'}],
  [{op:'reply.edit',requestId,replyId,body:'Edited'},{op:'reply.edit',requestId,replyId,body:'Edited'}],
  [{op:'reply.remove',requestId,replyId},{op:'reply.remove',requestId,replyId}],
  [{op:'thread.close',requestId,closed:false},{op:'thread.close',requestId,closed:false}],
 ]){
  const saved=await replies.POST(post('replies',command),context);
  assert.equal(saved.status,200);
  privateResponse(saved);
  assert.deepEqual(await saved.json(),{ok:true,id:replyId});
  assert.deepEqual(state.calls.pop(),['talk_prayer_command',{p_command:{...expected,prayerId}}]);
 }

 fail('TALK_CLOSED','23514');
 const closed=await replies.POST(post('replies',postReply),context);
 assert.equal(closed.status,409);
 assert.equal((await closed.json()).code,'TALK_CLOSED');
 state.calls.pop();
 fail('TALK_DENIED','42501');
 assert.equal((await replies.GET(get('replies'),context)).status,403);
 state.calls.pop();
 show(null);
 assert.equal((await replies.POST(post('replies',postReply),context)).status,503);
});
