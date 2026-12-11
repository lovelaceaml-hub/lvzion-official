// End to end without a network: the chat client (lib/worship-duty/assistant-client.ts) talks to the real
// server handler (lib/assistant/handler.ts) with a fake database and model. Fictional data only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleAssistantRequest,type AssistantRoute,type RpcClient} from '../lib/assistant/handler.ts';
import {AssistantError,createAssistantTransport} from '../lib/worship-duty/assistant-client.ts';
import {fixture,sid} from './browser/worship-fixture.ts';

const chatId='cccccccc-cccc-4ccc-8ccc-000000000009',proposalId='bbbbbbbb-bbbb-4bbb-8bbb-000000000009';
function fakeDb(limit=false){
 let remaining=12;const calls:string[]=[];
 const client:RpcClient={rpc:async(name,args)=>{calls.push(name);switch(name){
  case 'assistant_begin':if(limit)return{data:null,error:{code:'LVZ29'}};remaining--;return{data:{chatId,remaining,history:[]},error:null};
  case 'worship_workspace_v2':return{data:fixture('white').workspace,error:null};
  case 'assistant_reply':return{data:{proposalId:args?.p_proposal?proposalId:null,remaining},error:null};
  case 'assistant_answer':return{data:args?.p_answer==='yes'?{saved:true,status:'accepted',summary:'Ask your leader to replace you',remaining}:{saved:false,status:'declined',remaining},error:null};
  case 'assistant_note':return{data:null,error:null};
  case 'assistant_chat_list':return{data:{recent:[{id:chatId,title:'Usher',updatedAt:new Date().toISOString()}],archived:[],remaining},error:null};
  case 'assistant_chat_detail':return{data:{id:chatId,title:'Usher',archived:false,messages:[{role:'member',text:'Off please',at:new Date().toISOString()},{role:'assistant',text:'Confirm?',at:new Date().toISOString(),proposal:{id:proposalId,summary:'Ask your leader',changes:[],status:'pending'}}]},error:null};
  default:return{data:null,error:{code:'XX000'}};
 }}};
 return{client,calls};
}
const model=async()=>({answer:'I will ask your leader to find someone else for Usher Door.',action:'request',serviceId:sid(1),dutyId:'usher_door',day:'',unavailable:false,memberName:''});
function wired(client:RpcClient){
 const deps={authorize:async()=>client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai:model};
 return createAssistantTransport((async(path:string,init?:RequestInit)=>{
  const url='https://lvz.app'+path,sub=path.replace('/api/assistant/','');
  const route:AssistantRoute=sub==='ask'||sub==='confirm'||sub==='chats'?sub:{chat:decodeURIComponent(sub.replace('chats/',''))};
  return handleAssistantRequest(new Request(url,{method:init?.method,headers:init?.headers,body:init?.body}),route,deps);
 }) as unknown as typeof fetch);
}

test('ask, Yes and No, history and a reopened chat all read cleanly',async()=>{
 const db=fakeDb(),api=wired(db.client);
 const asked=await api.ask('Take me off usher on the 12th');
 assert.equal(asked.chatId,chatId);assert.equal(asked.remaining,11);
 assert.equal(asked.proposal?.id,proposalId);assert.equal(asked.proposal?.status,'pending');
 assert.equal(asked.proposal?.changes[0].kind,'request');
 const yes=await api.confirm(proposalId,'yes');assert.equal(yes.saved,true);
 const no=await api.confirm(proposalId,'no');assert.equal(no.saved,false);
 assert.equal((await api.chats()).recent[0].id,chatId);
 const chat=await api.chat(chatId);assert.equal(chat.messages[1].proposal?.status,'pending');
});

test('the daily limit reaches the chat as a limit error with nothing left',async()=>{
 const api=wired(fakeDb(true).client);
 await assert.rejects(api.ask('One more?'),(e:AssistantError)=>e.code==='limit'&&e.remaining===0&&e.status===429);
});
