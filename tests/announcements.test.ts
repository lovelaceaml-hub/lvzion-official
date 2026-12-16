import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ContractError,commandFailure,parseCommand,parseWorkspace,toFeed} from '../lib/announcements/contract.ts';

const req='11111111-1111-4111-8111-111111111111';
const post=(extra:Record<string,unknown>={})=>({op:'post',requestId:req,title:'  Choir practice moved ',body:'',link:null,public:true,endsOn:null,...extra});

test('Announcements contract: posts are trimmed and checked',()=>{
 assert.deepEqual(parseCommand(post()),{op:'post',requestId:req,title:'Choir practice moved',body:null,link:null,public:true,endsOn:null});
 assert.equal((parseCommand(post({link:'https://lvz.app/x',endsOn:'2026-12-31'})) as {link:string}).link,'https://lvz.app/x');
 for(const bad of [post({title:'  '}),post({title:'x'.repeat(121)}),post({body:'x'.repeat(1001)}),post({link:'http://lvz.app'}),post({link:'javascript:alert(1)'}),
  post({public:'yes'}),post({endsOn:'2026-02-30'}),post({extra:1}),post({requestId:'nope'}),{op:'archive',requestId:req}])
  assert.throws(()=>parseCommand(bad),ContractError);
 assert.deepEqual(parseCommand({op:'remove',requestId:req,id:req.toUpperCase()}),{op:'remove',requestId:req,id:req});
});

test('Announcements contract: the public feed keeps only safe fields',()=>{
 const feed=toFeed({today:'2026-12-16',items:[{id:'a',title:'T',body:null,link:null,endsOn:null,postedAt:'2026-12-16T00:00:00Z',authorId:'secret',public:true}]});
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
