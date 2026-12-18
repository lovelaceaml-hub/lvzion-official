import assert from 'node:assert/strict';
import {test} from 'node:test';
import type Anthropic from '@anthropic-ai/sdk';
import {AREAS} from '../../lib/assistant/areas.ts';
import {handleAssistantRequest,type RpcClient} from '../../lib/assistant/handler.ts';
import type {Ai,AiRequest} from '../../lib/assistant/planner.ts';

const chat='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const proposal='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const suppliedId='aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
const suppliedRequest='aaaaaaaa-aaaa-4aaa-8aaa-000000000004';
const areas=new Set(AREAS.map(area=>area.id));
const create={id:suppliedId,requestId:suppliedRequest,operation:'create',data:{name:'Demo Contact',phone:'555-0100'}};

function fakeAssistant({commitBeforeResponseLoss=true}={}){
 const calls:{name:string;args?:Record<string,unknown>}[]=[];
 let saved:Record<string,unknown>|undefined;
 let submitted:Record<string,unknown>|undefined;
 let committed:Record<string,unknown>|undefined;
 let state='pending';
 let showReceipt=false;
 const ok=(data:unknown)=>({data,error:null});
 const client:RpcClient={rpc:async(name,args)=>{
  calls.push({name,args});
  switch(name){
  case 'assistant_begin_v2':return ok({chatId:chat,questionId:'1',history:[],remaining:29});
  case 'contacts_little_agenda_r1':return ok([]);
  case 'assistant_reply_v2':
   saved=args?.p_proposal as Record<string,unknown>|undefined;
   return ok({proposalId:saved?proposal:null,remaining:29});
  case 'assistant_answer_v2':{
   if(args?.p_proposal!==proposal||!saved)return {data:null,error:{code:'LVZ04'}};
   const wasPending=state==='pending';
   if(wasPending)state=args?.p_answer==='yes'?'running':'declined';
   return ok({...saved,status:state,claimed:wasPending&&state==='running',repeated:!wasPending,remaining:29});
  }
  case 'contacts_little_command_r1':
   assert.equal(submitted,undefined,'the same confirmation must never issue a second write');
   submitted=args;
   if(commitBeforeResponseLoss)committed=args;
   throw new Error('Fictional dropped response');
  case 'contacts_little_receipt_r1':
   assert.deepEqual(args,submitted,'only the stored command should be looked up');
   return ok(showReceipt&&committed!==undefined);
  case 'assistant_settle_v2':
   assert.equal(args?.p_code,null);
   state='accepted';return ok({status:state,remaining:29});
  case 'assistant_note_v2':return ok(null);
  default:throw new Error(`Unexpected RPC ${name}`);
  }
 }};
 const post=(route:'ask'|'confirm',input:unknown,ai:Ai)=>handleAssistantRequest(new Request(`https://lvz.app/api/assistant/${route}`,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
 }),route,{authorize:async()=>client,readBody:async request=>await request.json() as Record<string,unknown>,ai,areas:()=>areas});
 const ask=(command:unknown,seen:AiRequest[]=[])=>post('ask',{message:'Help with Contacts',page:'/modules/contacts'},async request=>{
  seen.push(structuredClone(request));
  if(request.messages.length===1)return {stop_reason:'tool_use',content:[{
   type:'tool_use',name:'propose_change',id:'create-demo',
   input:{area:'contacts',summary:'The model supplied this summary',command},
  }] as unknown as Anthropic.ContentBlock[]};
  return {stop_reason:'end_turn',content:[{type:'text',text:'I prepared a change.',citations:null}]};
 });
 const confirm=(answer:'yes'|'no'='yes')=>post('confirm',{proposalId:proposal,answer},async()=>{throw new Error('Confirmation does not use a model');});
 return {calls,ask,confirm,isCommitted:()=>committed!==undefined,setReceiptVisible:()=>{showReceipt=true;}};
}

test('Contacts uses a server-owned record ID and a named card with effective defaults',async()=>{
 const assistant=fakeAssistant();
 const body=await(await assistant.ask(create)).json();
 const labels=body.proposal.changes.map((change:{label:string})=>change.label);
 assert.deepEqual(labels,['Add Demo Contact to Contacts','Preferred contact method: No preference','Phone: 555-0100']);
 const rpc=assistant.calls.find(call=>call.name==='assistant_reply_v2')!;
 const stored=rpc.args!.p_proposal as {command:{validated:{args:Record<string,unknown>}}};
 const args=stored.command.validated.args;
 assert.match(String(args.p_id),/^[a-f\d-]{36}$/);
 assert.notEqual(args.p_id,suppliedId);
 assert.notEqual(args.p_request,suppliedRequest);
 assert.deepEqual(args.p_data,{name:'Demo Contact',phone:'555-0100',preferred:'unknown'});
 assert.doesNotMatch(JSON.stringify(body),new RegExp(String(args.p_id)));
 assert.equal((await(await assistant.confirm('no')).json()).saved,false);
 assert.equal(assistant.calls.some(call=>call.name==='contacts_little_command_r1'),false);
});

test('Contacts directs existing-contact actions back to the app before any card is stored',async()=>{
 for(const [operation,data] of [
  ['interact',{text:'Author-only example',visibility:'author'}],
  ['interact',{text:'Shared example',visibility:'collaborators'}],
  ['log',{kind:'study'}],
  ['schedule',{target:suppliedRequest,due:'2026-12-22T18:00:00.000Z',text:'Example follow-up'}],
  ['complete',{target:suppliedRequest}],
 ]){
  const assistant=fakeAssistant(),seen:AiRequest[]=[];
  const response=await assistant.ask({id:suppliedId,version:4,operation,data},seen);
  assert.equal((await response.json()).proposal,undefined);
  assert.match(JSON.stringify(seen[1].messages.at(-1)),/Open the contact in Contacts/);
  assert.equal(assistant.calls.some(call=>call.name==='contacts_little_command_r1'),false);
 }
});

test('a matching Contacts receipt settles a lost response without reissuing the write',async()=>{
 const assistant=fakeAssistant();
 await assistant.ask(create);
 assert.equal((await assistant.confirm()).status,503);
 assert.equal((await assistant.confirm()).status,503,'a missing receipt leaves the outcome unverified');
 assert.equal(assistant.calls.some(call=>call.name==='assistant_settle_v2'),false);
 assistant.setReceiptVisible();
 const confirmed=await(await assistant.confirm()).json();
 assert.equal(confirmed.saved,true);
 assert.equal(confirmed.reply,'Saved in Contacts.');
 assert.equal((await(await assistant.confirm()).json()).saved,true,'subsequent replies return the settled outcome');
 assert.equal(assistant.calls.filter(call=>call.name==='contacts_little_command_r1').length,1);
 assert.equal(assistant.calls.filter(call=>call.name==='assistant_settle_v2').length,1);
 assert.equal(assistant.calls.filter(call=>call.name==='assistant_note_v2').length,1);
});

test('an interrupted write with no commit stays unverified without retrying the command',async()=>{
 const assistant=fakeAssistant({commitBeforeResponseLoss:false});
 await assistant.ask(create);
 assistant.setReceiptVisible();
 for(let attempt=0;attempt<3;attempt++){
  const result=await assistant.confirm();
  assert.equal(result.status,503);
  const body=await result.json();
  assert.match(body.error,/could not verify/);
  assert.equal(body.saved,undefined);
 }
 assert.equal(assistant.isCommitted(),false);
 assert.equal(assistant.calls.filter(call=>call.name==='contacts_little_command_r1').length,1);
 assert.equal(assistant.calls.filter(call=>call.name==='contacts_little_receipt_r1').length,3);
 assert.equal(assistant.calls.some(call=>call.name==='assistant_settle_v2'||call.name==='assistant_note_v2'),false);
});
