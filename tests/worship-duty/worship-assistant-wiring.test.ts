// End to end without a network: the chat client (lib/worship-duty/assistant-client.ts) talks to the real
// server handler (lib/assistant/handler.ts) with a fake database and a scripted model. Fictional data only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type Anthropic from '@anthropic-ai/sdk';
import {handleAssistantRequest,type AssistantRoute,type RpcClient} from '../../lib/assistant/handler.ts';
import type {AiRequest,AiResponse} from '../../lib/assistant/planner.ts';
import {AREAS} from '../../lib/assistant/areas.ts';
import {AssistantError,createAssistantTransport} from '../../lib/worship-duty/assistant-client.ts';

const chatId='cccccccc-cccc-4ccc-8ccc-000000000009',proposalId='bbbbbbbb-bbbb-4bbb-8bbb-000000000009',room='eeeeeeee-eeee-4eee-8eee-000000000009';
const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
function fakeDb(limit=false){
 let remaining=12,stored:unknown=null;const calls:{name:string;args?:Record<string,unknown>}[]=[];
 const client:RpcClient={rpc:async(name,args)=>{calls.push({name,args});switch(name){
  case 'assistant_begin_v2':if(limit)return{data:null,error:{code:'LVZ29'}};remaining--;return{data:{chatId,questionId:'1',remaining,history:[]},error:null};
  case 'assistant_release_v2':return{data:{remaining:remaining+1},error:null};
  case 'assistant_reply_v2':stored=args?.p_proposal;return{data:{proposalId:args?.p_proposal?proposalId:null,remaining},error:null};
  case 'assistant_answer_v2':return{data:{status:args?.p_answer==='yes'?'running':'declined',claimed:args?.p_answer==='yes',summary:'Book Room A',command:(stored as {command:unknown})?.command,remaining},error:null};
  case 'assistant_settle_v2':return{data:{status:args?.p_code?'failed':'accepted',remaining},error:null};
  case 'assistant_note_v2':return{data:null,error:null};
  case 'assistant_chat_list':return{data:{recent:[{id:chatId,title:'Room tomorrow',updatedAt:new Date().toISOString()}],archived:[],remaining,topics:[]},error:null};
  case 'assistant_chat_detail':return{data:{id:chatId,title:'Room tomorrow',archived:false,messages:[{role:'member',text:'Book me a room',at:new Date().toISOString()},{role:'assistant',text:'Confirm?',at:new Date().toISOString(),proposal:{id:proposalId,summary:'Book Room A',changes:[],status:'running'}}]},error:null};
  case 'study_room_schedule':return{data:{day:args?.p_day,resources:[{id:room,name:'Room A',kind:'room'}],bookings:[]},error:null};
  case 'study_room_command':return{data:{ok:true},error:null};
  default:return{data:null,error:{code:'XX000'}};
 }}};
 return{client,calls};
}
const use=(name:string,input:Record<string,unknown>,id:string):AiResponse=>({stop_reason:'tool_use',content:[{type:'tool_use',id,name,input,caller:{type:'direct'}}] as unknown as Anthropic.ContentBlock[]});
const say=(t:string):AiResponse=>({stop_reason:'end_turn',content:[{type:'text',text:t,citations:null}] as Anthropic.ContentBlock[]});
function wired(client:RpcClient,turns:AiResponse[]){
 const deps={authorize:async()=>client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai:async(_:AiRequest)=>{const next=turns.shift();if(!next)throw Error('script exhausted');return next;},areas:()=>new Set(AREAS.map(a=>a.id))};
 return createAssistantTransport((async(path:string,init?:RequestInit)=>{
  const sub=path.replace('/api/assistant/','');
  const route:AssistantRoute=sub==='ask'||sub==='confirm'||sub==='chats'?sub:{chat:decodeURIComponent(sub.replace('chats/',''))};
  return handleAssistantRequest(new Request('https://lvz.app'+path,{method:init?.method,headers:init?.headers,body:init?.body}),route,deps);
 }) as unknown as typeof fetch);
}

test('Study Rooms from the chat: the page is sent, Yes books once, history and a reopened chat read cleanly',async()=>{
 const db=fakeDb();
 const api=wired(db.client,[
  use('read_area',{area:'study-rooms',date:tomorrow},'t1'),
  use('propose_change',{area:'study-rooms',summary:'Book Room A tomorrow 10 to 11 AM',command:{action:'reserve',resourceId:room,day:tomorrow,start:600,end:660,purpose:'other',detail:'Bible study'}},'t2'),
  say('I will book Room A tomorrow from 10 to 11 AM. Do you want to confirm this action?'),
 ]);
 const asked=await api.ask('Book me a room tomorrow at 10','',"/modules/study-rooms");
 assert.equal(asked.chatId,chatId);assert.equal(asked.remaining,11);
 assert.equal(asked.proposal?.id,proposalId);assert.equal(asked.proposal?.status,'pending');
 assert.equal(db.calls.some(c=>c.name==='study_room_command'),false,'nothing booked before Yes');
 const yes=await api.confirm(proposalId,'yes');assert.equal(yes.saved,true);
 assert.equal(db.calls.filter(c=>c.name==='study_room_command').length,1);
 assert.equal((await api.chats()).recent[0].id,chatId);
 assert.equal((await api.chat(chatId)).messages[1].proposal?.status,'running');
});

test('the daily limit reaches the chat as a limit error with nothing left',async()=>{
 const api=wired(fakeDb(true).client,[]);
 await assert.rejects(api.ask('One more?'),(e:AssistantError)=>e.code==='limit'&&e.remaining===0&&e.status===429);
});
