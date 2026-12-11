import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAssistantRequest} from '../lib/assistant/handler.ts';
import type {RpcClient} from '../lib/assistant/handler.ts';
import {CONFIRM,interpret,parseModel} from '../lib/assistant/planner.ts';
import type {Workspace} from '../lib/worship-duty/api-contract.ts';
// Fictional data only. No network, database or model is used.
const me='44444444-4444-4444-8444-000000000101',other='44444444-4444-4444-8444-000000000102';
const svc='dddddddd-dddd-4ddd-8ddd-000000000001',chatId='cccccccc-cccc-4ccc-8ccc-000000000001',proposalId='bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const soon=new Date(Date.now()+7*86400000).toISOString(),soonEnd=new Date(Date.now()+7*86400000+7200000).toISOString();
const workspace=(manage:string[]=[]):Workspace=>({memberId:me,timezone:'America/Los_Angeles',now:new Date().toISOString(),manageDepartments:manage as Workspace['manageDepartments'],
 services:[{id:svc,worship:'Sabbath Day',period:'Morning',startsAt:soon,endsAt:soonEnd,status:'published',version:3,canPlan:false,assignments:[
  {dutyId:'usher_1',filled:true,isMine:true,memberId:me,name:'Ana Example',availabilityConflict:false},
  {dutyId:'presider',filled:true,isMine:false,memberId:null,name:'Assigned member',availabilityConflict:null}]}],
 requests:[],daysOff:[],availabilityVersion:0,programs:[]});
type Call={name:string;args?:Record<string,unknown>};
function fakeDb(opts:{ws?:Workspace;remaining?:number;limit?:boolean}={}){
 const calls:Call[]=[];let remaining=opts.remaining??29;
 const client:RpcClient={rpc:async(name,args)=>{calls.push({name,args});
  switch(name){
  case 'assistant_begin':if(opts.limit)return{data:null,error:{code:'LVZ29'}};return{data:{chatId,remaining,history:[{role:'member',text:String(args?.p_message),at:new Date().toISOString()}]},error:null};
  case 'assistant_release':remaining++;return{data:{remaining},error:null};
  case 'worship_workspace_v2':return{data:opts.ws??workspace(),error:null};
  case 'worship_lookup':return{data:{kind:'candidates',serviceId:svc,dutyId:(args?.p_query as {dutyId:string}).dutyId,version:3,hasMore:false,candidates:[{id:other,name:'Ben Example',eligible:true,reason:'available',manualOnly:false,paired:false}]},error:null};
  case 'assistant_reply':return{data:{proposalId:args?.p_proposal?proposalId:null,remaining},error:null};
  case 'assistant_answer':return{data:args?.p_answer==='yes'?{saved:true,status:'accepted',summary:'Request a change',remaining}:{saved:false,status:'declined',remaining},error:null};
  case 'assistant_note':return{data:null,error:null};
  case 'assistant_chat_list':return{data:{recent:[{id:chatId,title:'Today',updatedAt:new Date().toISOString()}],archived:[{id:proposalId,title:'Old',updatedAt:new Date(Date.now()-5*86400000).toISOString()}],remaining},error:null};
  default:return{data:null,error:{code:'XX000'}};
  }}};
 return{client,calls};
}
const post=(path:string,body:unknown)=>new Request('https://lvz.app/api/assistant/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const deps=(client:RpcClient,ai:(s:string,u:string)=>Promise<unknown>)=>({authorize:async()=>client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai});
const model=(o:Record<string,unknown>)=>async()=>({answer:'',action:'answer',serviceId:'',dutyId:'',day:'',unavailable:false,memberName:'',...o});

test('ask returns a pending proposal and writes nothing to the schedule',async()=>{
 const {client,calls}=fakeDb();
 const res=await handleAssistantRequest(post('ask',{message:'Take me off usher please'}),'ask',deps(client,model({action:'request',serviceId:svc,dutyId:'usher_1',answer:'I will ask your leader. Do you want to confirm this action?'})));
 assert.equal(res.status,200);const body=await res.json();
 assert.equal(body.chatId,chatId);assert.equal(body.proposal.id,proposalId);assert.equal(body.remaining,29);
 assert.ok(body.reply.endsWith(CONFIRM));assert.equal(body.reply.split(CONFIRM).length,2,'confirmation asked exactly once');
 assert.deepEqual(body.proposal.changes.map((c:{kind:string})=>c.kind),['request']);
 assert.equal(calls.some(c=>/worship_command|worship_batch|assistant_answer/.test(c.name)),false);
 const stored=calls.find(c=>c.name==='assistant_reply')!.args!.p_proposal as {command:Record<string,unknown>};
 assert.deepEqual(stored.command,{op:'request',serviceId:svc,dutyId:'usher_1',expectedVersion:3});
});
test('confirm: Yes saves through the database, No saves nothing',async()=>{
 const yes=fakeDb();const r1=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(yes.client,model({})))).json();
 assert.equal(r1.saved,true);assert.deepEqual(yes.calls.map(c=>c.name),['assistant_answer','assistant_note']);
 const no=fakeDb();const r2=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'no'}),'confirm',deps(no.client,model({})))).json();
 assert.equal(r2.saved,false);assert.equal(r2.reply,'Okay, nothing was changed.');
 assert.equal(no.calls[0].args!.p_answer,'no');
 const bad=fakeDb();const r3=await handleAssistantRequest(post('confirm',{proposalId,answer:'maybe'}),'confirm',deps(bad.client,model({})));
 assert.equal(r3.status,400);assert.equal(bad.calls.length,0);
});
test("the model cannot propose changes outside the member's permissions",async()=>{
 const ws=workspace();const lookup=async()=>[];
 // Someone else's duty.
 const notMine=await interpret(parseModel({action:'request',serviceId:svc,dutyId:'presider',answer:'Sure'}),ws,lookup);
 assert.equal(notMine.proposal,undefined);assert.ok(!notMine.reply.includes(CONFIRM));
 // Assigning in a department the member does not lead.
 const assign=await interpret(parseModel({action:'assign',serviceId:svc,dutyId:'presider',memberName:'Ben Example'}),ws,lookup);
 assert.equal(assign.proposal,undefined);
 // A made-up service id.
 const fake=await interpret(parseModel({action:'request',serviceId:'dddddddd-dddd-4ddd-8ddd-000000000999',dutyId:'usher_1'}),ws,lookup);
 assert.equal(fake.proposal,undefined);
 // A plain answer never carries a confirmation question.
 const plain=await interpret(parseModel({action:'answer',answer:'Done! Do you want to confirm this action?'}),ws,lookup);
 assert.ok(!plain.reply.includes(CONFIRM));
 // A leader of Worship may assign an eligible member found through the permission-checked lookup.
 const leader=await interpret(parseModel({action:'assign',serviceId:svc,dutyId:'presider',memberName:'ben example'}),workspace(['Worship']),async()=>[{id:other,name:'Ben Example',eligible:true,reason:'available',manualOnly:false,paired:false}]);
 assert.deepEqual(leader.proposal?.command,{op:'assign',serviceId:svc,dutyId:'presider',memberId:other,expectedVersion:3});
});
test('the 31st question is refused with 429 and a friendly message',async()=>{
 const {client}=fakeDb({limit:true});let asked=false;
 const res=await handleAssistantRequest(post('ask',{message:'one more'}),'ask',deps(client,async()=>{asked=true;return{};}));
 assert.equal(res.status,429);const body=await res.json();
 assert.equal(body.code,'limit');assert.equal(body.remaining,0);assert.match(body.error,/30 questions/);assert.equal(asked,false);
});
test('an AI failure gives the question back and saves nothing',async()=>{
 const {client,calls}=fakeDb();
 const res=await handleAssistantRequest(post('ask',{message:'hello'}),'ask',deps(client,async()=>{throw new Error('down');}));
 assert.equal(res.status,503);assert.ok(calls.some(c=>c.name==='assistant_release'));assert.equal(calls.some(c=>c.name==='assistant_reply'),false);
});
test('chat list returns recent and archived with remaining',async()=>{
 const {client}=fakeDb();
 const res=await handleAssistantRequest(new Request('https://lvz.app/api/assistant/chats'),'chats',deps(client,model({})));
 const body=await res.json();assert.equal(body.recent.length,1);assert.equal(body.archived.length,1);assert.equal(body.remaining,29);
});
test('wrong methods, query strings and bad input are refused before any database call',async()=>{
 const {client,calls}=fakeDb();const d=deps(client,model({}));
 assert.equal((await handleAssistantRequest(new Request('https://lvz.app/api/assistant/ask'),'ask',d)).status,405);
 assert.equal((await handleAssistantRequest(post('ask',{message:''}),'ask',d)).status,400);
 assert.equal((await handleAssistantRequest(post('ask',{message:'x',extra:1}),'ask',d)).status,400);
 assert.equal((await handleAssistantRequest(post('ask',{message:'x',chatId:'nope'}),'ask',d)).status,400);
 assert.equal(calls.filter(c=>c.name==='assistant_begin').length,0);
});
