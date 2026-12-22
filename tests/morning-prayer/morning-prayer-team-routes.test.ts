import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';

const origin='https://morning-prayer.example.invalid';
const root=new URL('../../',import.meta.url);
const prefix=new URL('app/api/morning-prayer/',root).href;
const helpers=new URL('lib/morning-prayer/server.ts',root).href;
const occurrenceId='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const key='bbbbbbbb-bbbb-4bbb-8bbb-000000000002';
const command=(action:object)=>({key,expectedVersion:1,action});
const routes=[
 ['', 'GET','mpg_live_home'],
 ['/access','GET','mpg_owner_roster'],
 ['/access','POST','mpg_owner_access',command({type:'grant'})],
 ['/batch','POST','mpg_bulk_schedule',{key,expectedVersion:1,occurrences:[{}]}],
 ['/command','POST','mpg_live_command',command({type:'confirm_host',occurrenceId})],
 ['/details','POST','mpg_details_command',command({type:'date_details',occurrenceId,eventLabel:'',readingRef:'',readingTitle:'',readingUrl:''})],
 ['/hosting','POST','mpg_hosting_command',command({type:'pause_host',memberId:occurrenceId})],
 ['/import/preview','POST','mpg_import_preview',{rows:[{}]}],
 ['/import','POST','mpg_import_command',command({type:'schedule_import',rows:[{}],checked:true,reviewed:['fixture']})],
 ['/join','POST','mpg_live_join',{occurrenceId}],
 ['/meeting','POST','mpg_meeting_settings',command({type:'set_window',windowMinutes:10})],
 ['/setup','POST','mpg_live_setup',command({type:'setup'})],
] as const;

test('every Morning Prayer API method selects its team on its own RPC builder',async t=>{
 const stub=(source:string)=>'data:text/javascript,'+encodeURIComponent(source);
 const session=stub(`
  export const state={calls:[],auth:0,deny:false,signedIn:true};
  const client={rpc(name,args){
   const headers=[];
   return {
    setHeader(key,val){headers.push([key,val]);return this;},
    then(resolve){state.calls.push({name,args,headers});resolve(state.deny
     ?{data:null,error:{code:'42501'}}
     :{data:{joinUrl:'https://zoom.us/j/12345678',fictional:true},error:null});}
   };
  }};
  export async function requireMember(){state.auth++;if(!state.signedIn)throw Error('signed out');return client;}
 `);
 const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL===helpers&&specifier==='server-only')return next(stub('export {};'),context);
  if(context.parentURL===helpers||context.parentURL?.startsWith(prefix)){
   if(specifier==='next/server')return next(stub('export const NextResponse=Response;'),context);
   if(specifier.endsWith('/lib/server/supabase'))return next(session,context);
   if(specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());
 const {state}=await import(session);

 for(const [suffix,method,rpc,body] of routes){
  await t.test(method+' /api/morning-prayer'+suffix,async()=>{
   const handler=(await import(new URL('.'+suffix+'/route.ts',prefix).href))[method] as (request:Request)=>Promise<Response>;
   const request=(selectors:string[],from=origin)=>{
    const url=new URL(origin+'/api/morning-prayer'+suffix);
    if(!suffix){url.searchParams.set('from','2027-01-01');url.searchParams.set('to','2027-01-31');}
    for(const team of selectors)url.searchParams.append('team',team);
    return new Request(url,{method,headers:{origin:from,'content-type':'application/json','x-lvz-work-mission-team':'untrusted'},
     ...(method==='POST'?{body:JSON.stringify(body)}:{})});
   };
   for(const team of ['brothers','sisters',null]){
    state.calls.length=0;
    const response=await handler(request(team===null?[]:[team]));
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control')??'',/no-store/);
    assert.equal(state.calls.length,1);
    assert.equal(state.calls[0].name,rpc);
    assert.deepEqual(state.calls[0].headers,team===null?[]:[['x-lvz-work-mission-team',team]]);
   }
   state.calls.length=0;
   const auth=state.auth;
   for(const invalid of [[''],['Brothers'],['sisters '],['other'],['brothers','sisters'],['brothers','brothers']]){
    const incoming=request(invalid);
    assert.equal((await handler(incoming)).status,400);
    assert.equal(incoming.bodyUsed,false);
   }
   assert.equal(state.auth,auth);
   assert.deepEqual(state.calls,[]);
   if(method==='POST'){
    assert.equal((await handler(request(['sisters'],'https://elsewhere.example.invalid'))).status,400);
    assert.equal(state.auth,auth);
    assert.deepEqual(state.calls,[]);
   }
   state.signedIn=false;
   try{assert.equal((await handler(request(['sisters']))).status,401);}
   finally{state.signedIn=true;}
   assert.deepEqual(state.calls,[]);
   state.deny=true;
   try{assert.equal((await handler(request(['sisters']))).status,403);}
   finally{state.deny=false;}
   assert.equal(state.calls.length,1,'a denied team never retries unscoped or under a different team');
   assert.deepEqual(state.calls[0].headers,[['x-lvz-work-mission-team','sisters']]);
  });
 }
});

test('a scoped member read rejects missing or mismatched database team identity',async t=>{
 const {workMissionRequests}=await import('../../components/morning-prayer/shared.ts');
 const windowBefore=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{value:{location:{origin}},configurable:true});
 t.after(()=>{
  if(windowBefore)Object.defineProperty(globalThis,'window',windowBefore);
  else Reflect.deleteProperty(globalThis,'window');
 });
 let result:object={team:'sisters',version:2};
 const selected:(string|null)[]=[];
 t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0])=> {
  const url=String(input);
  assert.match(url,/^\/api\/morning-prayer\?from=/);
  const params=new URL(url,origin).searchParams;
  assert.ok(params.getAll('team').length<=1);
  selected.push(params.get('team'));
  return Response.json(result);
 });
 const scope=()=>new AbortController().signal;
 const path='/api/morning-prayer?from=2027-01-01&to=2027-01-07';
 const brothers=workMissionRequests('brothers',scope);
 await assert.rejects(brothers.get(path+'&team=sisters'),/could not be verified/);
 result={version:2};
 await assert.rejects(brothers.get(path),/could not be verified/);
 assert.deepEqual(await workMissionRequests(null,scope).get(path),result);
 result={team:'brothers',version:7};
 assert.deepEqual(await brothers.get(path),result);
 result={team:'sisters',version:19};
 assert.deepEqual(await workMissionRequests('sisters',scope).get(path),result);
 assert.deepEqual(selected,['brothers','brothers',null,'brothers','sisters']);
});
