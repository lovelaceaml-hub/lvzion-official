import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

test('Talk Activity GET accepts no selectors and returns private member-session responses',async t=>{
 const stub=(source:string)=>'data:text/javascript,'+encodeURIComponent(source);
 const session=stub(`
  export const state={calls:[],signedIn:true,result:{data:{items:[],hasMore:false},error:null}};
  export const memberClient=async()=>state.signedIn?{rpc:async(...args)=>{
   state.calls.push(args);return state.result;
  }}:null;
  export const signInRequired=()=>Response.json({error:'Sign in required.'},{status:401});
 `);
 const route=new URL('../../app/api/talk/activity/route.ts',import.meta.url).href;
 const http=new URL('../../lib/server/http.ts',import.meta.url).href;
 const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL===route){
   if(specifier.endsWith('/gospel-planning/server'))return next(session,context);
   return next(specifier+'.ts',context);
  }
  if(context.parentURL===http){
   if(specifier==='server-only')return next(stub('export {};'),context);
   if(specifier==='next/server')return next(stub('export const NextResponse=Response;'),context);
   if(specifier==='./config')return next(stub('export const settings=()=>({});'),context);
   if(specifier==='../contracts')return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());

 const {state}=await import(session);
 const api=await import('../../app/api/talk/activity/route.ts');
 const get=(query='')=>api.GET(new Request('https://example.invalid/api/talk/activity'+query));
 assert.equal(api.dynamic,'force-dynamic');
 assert.equal((await get('?memberId=fictional')).status,400);
 assert.equal((await get('?limit=1000')).status,400);
 state.signedIn=false;
 assert.equal((await get()).status,401);
 assert.deepEqual(state.calls,[]);

 state.signedIn=true;
 const allowed=await get();
 assert.equal(allowed.status,200);
 assert.equal(allowed.headers.get('Cache-Control'),'private, no-store, max-age=0');
 assert.equal(allowed.headers.get('Vary'),'Cookie');
 assert.deepEqual(await allowed.json(),{items:[],hasMore:false});
 state.result={data:null,error:{code:'42501'}};
 const revoked=await get();
 assert.equal(revoked.status,403);
 assert.equal(revoked.headers.get('Cache-Control'),'private, no-store, max-age=0');
 assert.equal((await revoked.json()).code,'TALK_DENIED');
 assert.deepEqual(state.calls,[['talk_activity'],['talk_activity']]);
});
