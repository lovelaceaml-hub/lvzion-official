import test from 'node:test';
import assert from 'node:assert/strict';
import {handleBoardRequest,boardError,READS,WRITES} from '../../lib/worship-duty/board-handler.ts';
// The HTTP layer only routes to whitelisted database functions; it never adds an actor.
type Call={name:string;args?:Record<string,unknown>};
const client=(calls:Call[],reply:{data?:unknown;error?:{code?:string;message?:string}|null}={data:{ok:1},error:null})=>({rpc:(name:string,args?:Record<string,unknown>)=>{calls.push({name,args});return Promise.resolve({data:reply.data??null,error:reply.error??null});}});
const run=async(req:Request,calls:Call[],reply?:Parameters<typeof client>[1],body:Record<string,unknown>={})=>{const r=await handleBoardRequest(req,{authorize:async()=>client(calls,reply),readBody:async()=>body});return{status:r.status,data:await r.json()};};
test('reads go only to named functions with checked parameters',async()=>{
 const calls:Call[]=[];
 assert.equal((await run(new Request('https://lvz.app/api/worship-duty/board?read=catalog'),calls)).status,200);
 assert.deepEqual(calls[0],{name:'worship_catalog',args:{}});
 assert.equal((await run(new Request('https://lvz.app/api/worship-duty/board?read=services&from=2027-01-01&to=2027-01-31'),calls)).status,200);
 assert.deepEqual(calls[1].args,{p_from:'2027-01-01',p_to:'2027-01-31'});
 for(const bad of ['?read=nope','?read=catalog&x=1','?read=services&from=1&to=2','?read=catalog&read=catalog'])assert.equal((await run(new Request('https://lvz.app/x'+bad),calls)).status,400);
 assert.equal(calls.length,2);
 assert.ok(Object.keys(READS).every(k=>['catalog','services'].includes(k)||k.length>0));
});
test('writes need a known group and operation and never carry an actor field past the database check',async()=>{
 const calls:Call[]=[];
 const post=(body:Record<string,unknown>)=>run(new Request('https://lvz.app/api/worship-duty/board',{method:'POST'}),calls,undefined,body);
 assert.equal((await post({group:'services',command:{op:'cancel',serviceId:'x',expectedVersion:1}})).status,200);
 assert.equal(calls[0].name,'church_services_command');
 assert.equal((await post({group:'services',command:{op:'drop'}})).status,400);
 assert.equal((await post({group:'nope',command:{op:'add'}})).status,400);
 assert.equal((await post({group:'catalog',command:{op:'duty_add'},actorId:'x'})).status,400);
 assert.equal(calls.length,1);
 assert.ok(WRITES.catalog.ops.includes('duty_update'));
});
test('database refusals become plain answers without leaking internals',()=>{
 assert.equal(boardError({code:'42501'}).status,403);
 assert.equal(boardError({code:'40001'}).status,409);
 assert.equal(boardError({code:'22023',message:'That time does not exist or repeats in Las Vegas'}).message,'That time does not exist or repeats in Las Vegas');
 assert.equal(boardError({code:'22P02',message:'invalid input syntax for type uuid: "x"'}).message,'That change is not allowed.');
 assert.equal(boardError({code:'XX000',message:'boom'}).status,503);
});
test('board and swap options reads check their dates, ids and duty keys',async()=>{
 const calls:Call[]=[];
 const get=(q:string)=>run(new Request('https://lvz.app/api/worship-duty/board'+q),calls);
 assert.equal((await get('?read=board&from=2027-01-01&to=2027-02-28')).status,200);
 assert.deepEqual(calls.at(-1),{name:'worship_board',args:{p_from:'2027-01-01',p_to:'2027-02-28'}});
 assert.equal((await get('?read=swapOptions&serviceId=22222222-2222-4222-8222-000000000001&dutyId=usher_door')).status,200);
 assert.deepEqual(calls.at(-1),{name:'worship_swap_options',args:{p_service:'22222222-2222-4222-8222-000000000001',p_duty:'usher_door'}});
 for(const bad of ['?read=board&from=2027-01-01','?read=swapOptions&serviceId=x&dutyId=usher_door','?read=swapOptions&serviceId=22222222-2222-4222-8222-000000000001&dutyId=Usher Door'])assert.equal((await get(bad)).status,400);
 assert.equal(calls.length,2);
});
test('swap commands pass only the named board operations',async()=>{
 const calls:Call[]=[];
 const post=(body:Record<string,unknown>)=>run(new Request('https://lvz.app/api/worship-duty/board',{method:'POST'}),calls,undefined,body);
 for(const op of ['swap_ask','swap_answer','swap_withdraw','swap_decide','settings'])assert.equal((await post({group:'board',command:{op}})).status,200);
 assert.ok(calls.every(c=>c.name==='worship_board_command'));
 assert.equal((await post({group:'board',command:{op:'swap_force'}})).status,400);
 assert.equal((await post({group:'cover',command:{op:'offer',serviceId:'x',dutyId:'usher_door'}})).status,200);
 assert.equal(calls.at(-1)!.name,'worship_cover_command');
});
test('the plan read checks its department and dates; manage and batch pass only their operations',async()=>{
 const calls:Call[]=[];
 const get=(q:string)=>run(new Request('https://lvz.app/api/worship-duty/board'+q),calls);
 assert.equal((await get("?read=plan&department=Children's%20Teachers&from=2027-01-01&to=2027-01-31")).status,200);
 assert.deepEqual(calls.at(-1),{name:'worship_plan_data',args:{p_department:"Children's Teachers",p_from:'2027-01-01',p_to:'2027-01-31'}});
 for(const bad of ['?read=plan&department=x&from=2027-01-01&to=2027-01-31','?read=plan&department=Usher%20Sisters&from=1&to=2','?read=plan&department=%3Cb%3E&from=2027-01-01&to=2027-01-31'])assert.equal((await get(bad)).status,400);
 const post=(body:Record<string,unknown>)=>run(new Request('https://lvz.app/api/worship-duty/board',{method:'POST'}),calls,undefined,body);
 for(const op of ['qualify','manual','default','pair'])assert.equal((await post({group:'manage',command:{op}})).status,200);
 assert.equal(calls.at(-1)!.name,'worship_manage_command');
 assert.equal((await post({group:'batch',command:{op:'batch',changes:[]}})).status,200);
 assert.equal(calls.at(-1)!.name,'worship_batch');
 assert.equal((await post({group:'manage',command:{op:'grant'}})).status,400);
});
