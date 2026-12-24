import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSignedIn,mondayOf,signedInChecks} from '../scripts/check-signed-in.mjs';
import {isRead,route,settle,tracker} from '../scripts/check-signed-in-screens.mjs';

const day='2026-12-23',base={origin:'https://site.example',cookie:'c=1',day,retryMs:0};
const good=path=>path.startsWith('/api/studio/')||path.startsWith('/api/study-rooms/use')?Response.json({error:'Owner only.'},{status:403}):path==='/api/search'?Response.json({people:[],announcements:[],posts:[],services:[],songs:[]}):path.startsWith('/api/')?Response.json({name:'Private Person'}):new Response('<p>Private Person</p>',{headers:{'content-type':'text/html; charset=utf-8'}});
const pathOf=url=>url.slice(base.origin.length);

test('a healthy site passes and every request is a read with the session',async()=>{
 const seen=[];
 const report=await checkSignedIn({...base,fetcher:async(url,options)=>{if(pathOf(url)==='/api/search')assert.deepEqual([options.method,options.headers.origin,options.body],['POST',base.origin,'{"q":"an"}']);
  else seen.push(options);return good(pathOf(url));}});
 assert.equal(report.passed,true);
 assert.equal(report.results.length,signedInChecks(day).length);
 assert.ok(seen.every(o=>o.method==='GET'&&o.redirect==='manual'&&o.headers.cookie==='c=1'));
});

test('each kind of failure is named and nothing from a response is reported',async()=>{
 const broken={
  '/members':()=>new Response(null,{status:307,headers:{location:'/sign-in?who=Private'}}),
  '/api/members':()=>Response.json({error:'Private Person'},{status:503}),
  '/api/talk':()=>new Response('Private Person',{headers:{'content-type':'application/json'}}),
  '/api/worship-duty':()=>new Response('',{status:403,headers:{'x-vercel-mitigated':'challenge'}}),
  '/api/notifications':()=>new Response('Private Person',{headers:{'content-type':'text/html'}}),
  '/talk':()=>{throw new Error('Private Person');},
 };
 const report=await checkSignedIn({...base,fetcher:async url=>(broken[pathOf(url)]??(()=>good(pathOf(url))))()});
 const result=name=>report.results.find(r=>r.name===name).result;
 assert.equal(report.passed,false);
 assert.equal(result('Home'),'redirected');
 assert.equal(result('Member record'),'status');
 assert.equal(result('Talk data'),'unreadable data');
 assert.equal(result('Worship Duty data'),'refused by bot protection');
 assert.equal(result('Notifications data'),'content type');
 assert.equal(result('Talk'),'unreachable');
 assert.equal(report.results.filter(r=>r.result!=='pass').length,6);
 assert.doesNotMatch(JSON.stringify(report),/Private/);
});

test('an owner tool that opens for the test login fails the check',async()=>{
 const report=await checkSignedIn({...base,fetcher:async url=>pathOf(url)==='/api/studio/workbench'?Response.json({items:['Private Person']}):good(pathOf(url))});
 assert.equal(report.passed,false);
 assert.deepEqual(report.results.filter(r=>r.result!=='pass').map(({name,status,result})=>({name,status,result})),[{name:'Studio drafts stay closed',status:200,result:'open to a member'}]);
 assert.doesNotMatch(JSON.stringify(report),/Private/);
});

test('search that finds a member for the test login fails the check',async()=>{
 const report=await checkSignedIn({...base,fetcher:async url=>pathOf(url)==='/api/search'?Response.json({people:[{name:'Private Person'}],announcements:[],posts:[],services:[],songs:[]}):good(pathOf(url))});
 assert.deepEqual(report.results.filter(r=>r.result!=='pass').map(({name,result})=>({name,result})),[{name:'Search shows no member or chat',result:'shows more than it should'}]);
 assert.doesNotMatch(JSON.stringify(report),/Private/);
});

test('one dropped connection is retried',async()=>{
 let dropped=false;
 const report=await checkSignedIn({...base,fetcher:async url=>{if(!dropped){dropped=true;throw new Error('reset');}return good(pathOf(url));}});
 assert.equal(report.passed,true);
});

test('a data read that fails once fails the check, even if a second try would pass',async()=>{
 let failed=false,asked=0;
 const report=await checkSignedIn({...base,fetcher:async url=>{
  if(pathOf(url)!=='/api/worship-duty')return good(pathOf(url));
  asked++;if(!failed){failed=true;return Response.json({error:'Private Person'},{status:500});}return good(pathOf(url));
 }});
 assert.equal(report.passed,false);assert.equal(asked,1);
 assert.deepEqual(report.results.filter(r=>r.result!=='pass').map(({name,status,result})=>({name,status,result})),[{name:'Worship Duty data',status:500,result:'status'}]);
});

test('an answer cut off part way is tried once more',async()=>{
 let cut=false;
 const report=await checkSignedIn({...base,fetcher:async url=>{
  if(pathOf(url)==='/api/talk'&&!cut){cut=true;return new Response('{"half":',{headers:{'content-type':'application/json'}});}
  return good(pathOf(url));
 }});
 assert.equal(report.passed,true);
});

test('a read slower than the limit fails only when it is slow twice',async()=>{
 const run=async slowTimes=>{
  let now=0,left=slowTimes;
  return checkSignedIn({...base,clock:()=>now,fetcher:async url=>{if(pathOf(url)==='/api/talk'&&left>0){left--;now+=5000;}return good(pathOf(url));}});
 };
 assert.equal((await run(1)).passed,true);
 const twice=await run(2);
 assert.equal(twice.passed,false);
 assert.deepEqual(twice.results.filter(r=>r.result!=='pass').map(r=>[r.name,r.result]),[['Talk data','slow']]);
});

test('no answer in 15 seconds fails without a second try',async()=>{
 let now=0,asked=0;
 const report=await checkSignedIn({...base,clock:()=>now,fetcher:async url=>{
  if(pathOf(url)!=='/api/talk')return good(pathOf(url));
  asked++;if(asked===1){now+=15000;throw new Error('timeout');}return good(pathOf(url));
 }});
 assert.equal(report.passed,false);assert.equal(asked,1);
 assert.equal(report.results.find(r=>r.name==='Talk data').result,'no answer in 15 seconds');
});

test('the board is asked for as data, for about a month',()=>{
 const board=signedInChecks(day).find(c=>c.name==='Worship Duty board data');
 assert.equal(board.path,'/api/worship-duty/board?read=board&from=2026-12-23&to=2027-01-26');
});

test('a screen reports slow data and data that never finished',()=>{
 const reads=tracker(4000);reads.took(300);assert.deepEqual(reads.problems(0),[]);
 reads.took(4001);assert.deepEqual(reads.problems(0),['slow data']);
 assert.deepEqual(tracker(4000).problems(2),['data still loading']);
 const screen=(...problems)=>({name:'Home',problems});
 assert.deepEqual(settle(screen('data still loading (/api/talk)','slow data'),screen()).problems,['data still loading (/api/talk)']);
 assert.equal(route('https://site.example/api/talk/4d2f0c1a-1111-4222-8333-123456789abc/file/12345?who=Private'),'/api/talk/id/file/n');
});

test('a screen keeps a server error from its first try',()=>{
 const screen=(...problems)=>({name:'Home',problems});
 assert.deepEqual(settle(screen('server error','no heading'),screen()).problems,['server error']);
 assert.deepEqual(settle(screen('no heading'),screen()).problems,[]);
 assert.deepEqual(settle(screen('server error'),screen('server error','signed out')).problems,['server error','signed out']);
});

test('Preaching weeks start on Monday and Talk conversations are never opened',()=>{
 assert.equal(mondayOf('2026-12-23'),'2026-12-21');
 assert.equal(mondayOf('2026-12-21'),'2026-12-21');
 assert.equal(mondayOf('2026-12-27'),'2026-12-21');
 assert.ok(signedInChecks(day).every(c=>!/^\/talk\/./.test(c.path)));
});

test('the browser lets through reads and the Contacts read addresses only',()=>{
 const o='https://site.example',post=path=>isRead('POST',o+path,o);
 assert.ok(isRead('GET',o+'/members',o));
 assert.ok(post('/api/contacts/list')&&post('/api/contacts/today'));
 for(const path of ['/api/contacts/command','/api/contacts/settings','/api/contacts/list/x','/api/talk/command','/api/study-rooms'])assert.equal(post(path),false,path);
 assert.equal(isRead('POST','https://other.example/api/contacts/list',o),false);
 for(const method of ['PUT','PATCH','DELETE'])assert.equal(isRead(method,o+'/api/contacts/list',o),false);
});
