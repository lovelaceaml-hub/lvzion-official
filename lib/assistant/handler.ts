// Duty Assistant HTTP behavior (contract: docs/assistant-api.md). Dependencies are injected so tests
// run without a network; the production routes supply the verified member client and the Claude call.
import {WorshipError,validators} from '../worship-duty/validate.ts';
import {parseCandidates,parseWorkspace} from '../worship-duty/api-contract.ts';
import type {Duty} from '../worship-duty/domain.ts';
import {OUTPUT_SCHEMA,SYSTEM_PROMPT,buildContext,interpret,outcomeText,parseModel} from './planner.ts';
import type {Ai,HistoryItem} from './planner.ts';

export type RpcClient={rpc:(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{code?:string}|null}>};
export type AssistantDependencies={authorize:()=>Promise<RpcClient>;readBody:(request:Request)=>Promise<Record<string,unknown>>;ai:Ai;now?:()=>Date};
export type AssistantRoute='ask'|'confirm'|'chats'|{chat:string};

const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const {object,trimmed,uuid,oneOf,keys,fail}=validators('Invalid assistant request.');

/** Maps database refusals to the documented HTTP errors. */
export function assistantError(code:string|undefined):WorshipError{
 if(code==='LVZ29')return new WorshipError('You have used today’s 30 questions. Duty Assistant is available again after midnight.',429,'limit');
 if(code==='LVZ04')return new WorshipError('That chat or suggestion was not found.',404,'missing');
 if(code==='LVZ09')return new WorshipError('That suggestion was already answered.',409,'stale');
 if(code==='42501')return new WorshipError('Your access is no longer available. Sign in again or contact your department leader.',403,'access');
 if(code==='22023'||code==='22P02')return new WorshipError('Invalid assistant request.',400,'invalid');
 return new WorshipError('Duty Assistant is temporarily unavailable. Nothing was saved.',503,'unavailable');
}
async function call(client:RpcClient,name:string,args?:Record<string,unknown>){
 const {data,error}=await client.rpc(name,args);if(error)throw assistantError(error.code);return data;
}
const record=(v:unknown)=>(v&&typeof v==='object'&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const remainingOf=(v:unknown)=>{const n=record(v).remaining;return typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=30?n:0;};

async function ask(client:RpcClient,input:Record<string,unknown>,deps:AssistantDependencies){
 keys(input,['message'],['chatId']);
 const message=trimmed(input.message,500);
 const chatId=input.chatId===undefined||input.chatId===null?null:uuid(input.chatId);
 const begun=record(await call(client,'assistant_begin',{p_chat:chatId,p_message:message}));
 const chat=uuid(begun.chatId);
 const history=(Array.isArray(begun.history)?begun.history:[]).map(record).map(h=>({role:h.role==='assistant'?'assistant':'member',text:String(h.text??''),at:String(h.at??'')})) as HistoryItem[];
 let answer:{reply:string;proposal?:unknown};
 try{
  const ws=parseWorkspace(await call(client,'worship_workspace_v2'));
  const now=deps.now?.()??new Date();
  const lookup=async(serviceId:string,dutyId:Duty)=>{const r=parseCandidates(await call(client,'worship_lookup',{p_query:{kind:'candidates',serviceId,dutyId}}));if(r.serviceId!==serviceId||r.dutyId!==dutyId)throw new Error('Mismatched lookup');return r.candidates;};
  const raw=await deps.ai(SYSTEM_PROMPT,buildContext(ws,message,history,now),OUTPUT_SCHEMA as unknown as Record<string,unknown>);
  answer=await interpret(parseModel(raw),ws,lookup,now);
 }catch(e){
  // No answer: give the question back so a failure never costs one of today's 30.
  await client.rpc('assistant_release',{p_chat:chat});
  if(e instanceof WorshipError&&e.status===403)throw e;
  throw new WorshipError('Duty Assistant could not answer right now. Nothing was saved, and this question was not counted.',503,'unavailable');
 }
 const saved=record(await call(client,'assistant_reply',{p_chat:chat,p_text:answer.reply,p_proposal:answer.proposal??null}));
 const p=answer.proposal as {summary:string;changes:unknown[]}|undefined;
 return{chatId:chat,reply:answer.reply,...(p&&typeof saved.proposalId==='string'?{proposal:{id:saved.proposalId,summary:p.summary,changes:p.changes}}:{}),remaining:remainingOf(saved)};
}

async function confirm(client:RpcClient,input:Record<string,unknown>){
 keys(input,['proposalId','answer']);
 const proposalId=uuid(input.proposalId),answer=oneOf(input.answer,['yes','no'] as const);
 const result=record(await call(client,'assistant_answer',{p_proposal:proposalId,p_answer:answer}));
 const status=typeof result.status==='string'?result.status:'failed';
 const summary=typeof result.summary==='string'?result.summary:'the change was saved';
 const text=outcomeText(status,typeof result.code==='string'?result.code:null,summary);
 // The outcome is part of the conversation. A failure to record it does not undo the answer.
 await client.rpc('assistant_note',{p_proposal:proposalId,p_text:text});
 return{reply:text,saved:result.saved===true,remaining:remainingOf(result)};
}

const item=(v:unknown)=>{const o=record(v);return{id:uuid(o.id),title:String(o.title??''),updatedAt:new Date(String(o.updatedAt)).toISOString()};};
async function chats(client:RpcClient){
 const o=record(await call(client,'assistant_chat_list'));
 return{recent:(Array.isArray(o.recent)?o.recent:[]).map(item),archived:(Array.isArray(o.archived)?o.archived:[]).map(item),remaining:remainingOf(o)};
}
async function chat(client:RpcClient,id:string){
 const o=record(await call(client,'assistant_chat_detail',{p_chat:uuid(id)}));
 const messages=(Array.isArray(o.messages)?o.messages:[]).map(record).map(m=>{
  const p=m.proposal?record(m.proposal):null;
  return{role:m.role==='assistant'?'assistant':'member',text:String(m.text??''),at:new Date(String(m.at)).toISOString(),...(p?{proposal:{id:uuid(p.id),summary:String(p.summary??''),changes:Array.isArray(p.changes)?p.changes:[],status:String(p.status??'')}}:{})};
 });
 return{id:uuid(o.id),title:String(o.title??''),archived:o.archived===true,messages};
}

export async function handleAssistantRequest(request:Request,route:AssistantRoute,deps:AssistantDependencies):Promise<Response>{
 try{
  const method=typeof route==='string'&&(route==='ask'||route==='confirm')?'POST':'GET';
  if(request.method!==method)return reply({error:'Method not allowed.',code:'method'},405);
  if(new URL(request.url).search)throw new WorshipError('Unexpected query parameters.');
  const client=await deps.authorize();
  if(method==='POST'){
   let input:Record<string,unknown>;
   try{input=object(await deps.readBody(request));}catch{throw new WorshipError('A same-origin JSON request within the size limit is required.',400,'invalid');}
   return reply(route==='ask'?await ask(client,input,deps):await confirm(client,input));
  }
  return reply(route==='chats'?await chats(client):await chat(client,typeof route==='object'?route.chat:fail()));
 }catch(e){
  const error=e instanceof WorshipError?e:new WorshipError('Duty Assistant is temporarily unavailable. Nothing was saved.',503,'unavailable');
  return reply({error:error.message,code:error.code,...(error.code==='limit'?{remaining:0}:{})},error.status||503);
 }
}
