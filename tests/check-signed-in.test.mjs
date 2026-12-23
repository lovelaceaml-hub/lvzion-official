import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSignedIn,mondayOf,signedInChecks} from '../scripts/check-signed-in.mjs';
import {isRead,settle} from '../scripts/check-signed-in-screens.mjs';

const day='2026-12-23',base={origin:'https://site.example',cookie:'c=1',day,retryMs:0};
const good=path=>path.startsWith('/api/')?Response.json({name:'Private Person'}):new Response('<p>Private Person</p>',{headers:{'content-type':'text/html; charset=utf-8'}});
const pathOf=url=>url.slice(base.origin.length);

test('a healthy site passes and every request is a read with the session',async()=>{
 const seen=[];
 const report=await checkSignedIn({...base,fetcher:async(url,options)=>{seen.push(options);return good(pathOf(url));}});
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
 assert.equal(result('Talk'),'unreachable or too slow');
 assert.equal(report.results.filter(r=>r.result!=='pass').length,6);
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
 assert.deepEqual(report.results.filter(r=>r.result!=='pass'),[{name:'Worship Duty data',status:500,result:'status'}]);
});

test('an answer cut off part way is tried once more',async()=>{
 let cut=false;
 const report=await checkSignedIn({...base,fetcher:async url=>{
  if(pathOf(url)==='/api/talk'&&!cut){cut=true;return new Response('{"half":',{headers:{'content-type':'application/json'}});}
  return good(pathOf(url));
 }});
 assert.equal(report.passed,true);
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
