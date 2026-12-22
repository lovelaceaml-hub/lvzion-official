import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ContractError,audienceLabel,audienceOptions,commandFailure,newRequestId,parseCommand,parseWorkspace,toFeed} from '../../lib/announcements/contract.ts';

import {readAnnouncementsWorkspace} from '../../lib/announcements/workspace.ts';

const req='11111111-1111-4111-8111-111111111111';
const post=(extra:Record<string,unknown>={})=>({op:'post',requestId:req,title:'  Choir practice moved ',body:'',link:null,public:true,endsOn:null,...extra});

test('Announcements contract: posts are trimmed and checked',()=>{
 assert.deepEqual(parseCommand(post()),{op:'post',requestId:req,title:'Choir practice moved',body:null,link:null,audience:{kind:'everyone',id:null},
  public:true,onTv:false,pinned:false,startsOn:null,endsOn:null});
 assert.equal((parseCommand(post({link:'https://lvz.app/x',endsOn:'2026-12-31'})) as {link:string}).link,'https://lvz.app/x');
 for(const bad of [post({title:'  '}),post({title:'x'.repeat(121)}),post({body:'x'.repeat(1001)}),post({link:'http://lvz.app'}),post({link:'javascript:alert(1)'}),
  post({public:'yes'}),post({endsOn:'2026-02-30'}),post({extra:1}),post({requestId:'nope'}),{op:'archive',requestId:req}])
  assert.throws(()=>parseCommand(bad),ContractError);
 assert.deepEqual(parseCommand({op:'remove',requestId:req,id:req.toUpperCase()}),{op:'remove',requestId:req,id:req});
});

test('Announcements contract: audiences, pinning and a first day',()=>{
 const group={kind:'group',id:req};
 assert.deepEqual((parseCommand(post({public:false,audience:group,pinned:true,startsOn:'2026-12-20',endsOn:'2026-12-27'})) as {audience:unknown}).audience,group);
 for(const bad of [post({audience:group}),post({public:false,onTv:true,audience:group}),post({audience:{kind:'public',id:null}}),post({audience:{kind:'unit'}}),
  post({audience:{kind:'everyone',id:req}}),post({audience:{kind:'group',id:req,name:'x'}}),post({onTv:'yes'}),post({pinned:1}),
  post({startsOn:'2026-12-20',endsOn:'2026-12-19'}),post({startsOn:'2026-13-01'})])
  assert.throws(()=>parseCommand(bad),ContractError);
 assert.deepEqual(parseCommand({op:'pin',requestId:req,id:req,pinned:false}),{op:'pin',requestId:req,id:req,pinned:false});
 assert.throws(()=>parseCommand({op:'pin',requestId:req,id:req}),ContractError);
 assert.deepEqual(parseCommand({op:'release',requestId:req,id:req}),{op:'release',requestId:req,id:req});
 assert.throws(()=>parseCommand({op:'release',requestId:req,id:req,public:true}),ContractError);
 assert.match(newRequestId(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('Announcements contract: labels and audience choices',()=>{
 const w=parseWorkspace({today:'2026-12-18',canPost:true,canPostEveryone:false,groups:[{id:'g',name:'Group B',units:[{id:'u',name:'Unit 1'}]}],departments:[],
  items:[{id:'1',title:'T',audience:{kind:'unit',id:'u',name:'Unit 1'},public:false,createdAt:'x'},{id:'2',title:'P',audience:{kind:'bogus'},public:true,createdAt:'x'}]});
 assert.deepEqual(audienceOptions(w),[{value:'group:g',label:'Group B'},{value:'unit:u',label:'Group B · Unit 1'}]);
 assert.deepEqual(w.items.map(audienceLabel),['Unit 1','Everyone and public']);
 assert.equal(audienceOptions({...w,canPostEveryone:true})[0].value,'everyone:');
});

test('Announcements contract: the public feed keeps only safe fields',()=>{
 const feed=toFeed({today:'2026-12-16',items:[{id:'a',title:'T',body:null,link:null,endsOn:null,postedAt:'2026-12-16T00:00:00Z',authorId:'secret',canAcknowledge:true,acknowledged:true,acknowledgmentCount:7,public:true}]});
 assert.deepEqual(feed,{version:1,today:'2026-12-16',items:[{id:'a',title:'T',body:null,link:null,endsOn:null,postedAt:'2026-12-16T00:00:00Z'}]});
 assert.equal(parseWorkspace({today:'2026-12-16',canPost:'true',items:[]}).canPost,false);
});

test('Announcements contract: database errors map to plain messages',()=>{
 assert.equal(commandFailure({code:'42501'}).status,403);
 assert.equal(commandFailure({code:'23514'}).status,400);
 assert.equal(commandFailure({code:'P0002'}).status,404);
 assert.equal(commandFailure({code:'XX000'}).status,503);
});

test('Announcements: the public feed route reads through the server only and sends no member detail',async()=>{
 const route=await readFile('app/api/announcements/feed/route.ts','utf8');
 assert.match(route,/authAdminClient\(\)\.rpc\('public_announcements'\)/);
 assert.match(route,/toFeed\(/);
 const sql=await readFile('supabase/migrations/20261216140000_announcements.sql','utf8');
 assert.match(sql,/grant execute on function app_private\.public_announcements\(\),public\.public_announcements\(\) to service_role;/);
 assert.doesNotMatch(sql,/public_announcements\(\)[^;]*to (anon|authenticated)/);
});

test('Announcements: the TV list is server only, and nothing new starts public by default',async()=>{
 const sql=await readFile('supabase/migrations/20261218204700_announcements_audiences.sql','utf8');
 assert.match(sql,/alter column public set default false/);
 assert.match(sql,/grant execute on function app_private\.tv_announcements\(\),public\.tv_announcements\(\) to service_role;/);
 assert.doesNotMatch(sql,/tv_announcements\(\)[^;]*to (anon|authenticated)/);
 assert.match(await readFile('lib/announcements/tv.ts','utf8'),/^import 'server-only';/);
 await assert.rejects(readFile('app/api/announcements/tv/route.ts','utf8'),'no public route reads the TV list');
 const screen=await readFile('components/announcements/workspace.tsx','utf8');
 assert.doesNotMatch(screen,/public:true/,'the form never starts public');
 assert.doesNotMatch(screen,/window\.confirm/,'remove uses the app sheet');
 assert.doesNotMatch(screen,/crypto\.randomUUID/,'request ids use the fallback');
 assert.match(await readFile('app/api/announcements/command/route.ts','utf8'),/command\.op==='release'\?'announcements_release':'announcements_command'/);
 const hold=await readFile('supabase/migrations/20261219013000_announcements_hold.sql','utf8');
 assert.match(hold,/public_text_needs_hold/);
 assert.equal((hold.match(/and public_review='clear'/g)??[]).length,2,'both outside lists skip held notices');
});


test('Got it command identifies only the announcement and repeated requests have the same natural key',()=>{
 const parsed=parseCommand({op:'acknowledge',id:req.toUpperCase()});
 assert.deepEqual(parsed,{op:'acknowledge',id:req});
 for(const bad of [{op:'acknowledge',id:'bad'},{op:'acknowledge',id:req,memberId:req},
  {op:'acknowledge',id:req,acknowledgmentCount:4}]){
  assert.throws(()=>parseCommand(bad),ContractError);
 }
});

test('Got it workspace exposes counts only in a manager workspace and preserves old responses',()=>{
 const item={id:req,canAcknowledge:true,acknowledged:true,acknowledgmentCount:0,readerIds:[req]};
 const member=parseWorkspace({items:[item]}).items[0];
 assert.equal(member.acknowledged,true);
 assert.equal(member.acknowledgmentCount,undefined);
 assert.equal('readerIds' in member,false);
 const manager=parseWorkspace({canPostEveryone:true,items:[item,{...item,canAcknowledge:false,acknowledgmentCount:2}]}).items;
 assert.deepEqual(manager.map(i=>[i.canAcknowledge,i.acknowledged,i.acknowledgmentCount]),[[true,true,0],[false,false,2]]);
 const legacy=parseWorkspace({canPostEveryone:true,items:[{id:req}]}).items[0];
 assert.deepEqual([legacy.canAcknowledge,legacy.acknowledged,legacy.acknowledgmentCount],[false,false,undefined]);
});

test('The acknowledgment workspace uses the legacy read only when the RPC is missing',async()=>{
 const old={data:{items:[]},error:null};
 for(const code of ['PGRST202','42883','42501','XX000',null]){
  const calls:string[]=[];
  const result=await readAnnouncementsWorkspace(async name=>{
   calls.push(name);
   return name==='announcements_workspace'?old:{data:null,error:code?{code}:null};
  },true);
  const missing=code==='PGRST202'||code==='42883';
  assert.deepEqual(calls,missing?['announcements_acknowledgment_workspace','announcements_workspace']:['announcements_acknowledgment_workspace']);
  assert.deepEqual(result,missing?old:{data:null,error:code?{code}:null});
 }
 const calls:string[]=[];
 assert.deepEqual(await readAnnouncementsWorkspace(async name=>{calls.push(name);return old;},false),old);
 assert.deepEqual(calls,['announcements_workspace']);
});
