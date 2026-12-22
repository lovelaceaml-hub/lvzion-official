// Little Assistant HTTP behavior (contract: docs/assistant-api.md). Dependencies are injected so tests
// run without a network; the production routes supply the verified member client and the OpenAI call.
import {WorshipError,validators} from '../worship-duty/validate.ts';
import {answerQuestion,outcomeText,proposalCall,worshipTopics} from './planner.ts';
import {CONTACTS_COMMAND,isContactReceipt,savedContact} from './contacts.ts';
import {parseWorkspace} from '../worship-duty/api-contract.ts';
import type {WorkMissionTeam} from './work-mission.ts';
import type {Ai,HistoryItem,MemberRpc} from './planner.ts';
import {ATTACHMENT_BODY_LIMIT,ATTACHMENT_ERROR,parseAttachment,type Attachment} from './attachments.ts';

export type RpcClient={readOnlyPilot?:boolean;workMissionTeams?:boolean;rpc:(name:string,args?:Record<string,unknown>,team?:WorkMissionTeam)=>PromiseLike<{data:unknown;error:{code?:string}|null}>};
export type AssistantDependencies={authorize:()=>Promise<RpcClient>;readBody:(request:Request,maxBytes?:number)=>Promise<Record<string,unknown>>;ai:Ai;
 attachmentAi?:(message:string,attachment:Attachment)=>Promise<string>;
 /** App areas switched on for this deployment (each module's own release switch). */
 areas:(pilot?:boolean)=>ReadonlySet<string>;now?:()=>Date};
export type AssistantRoute='ask'|'confirm'|'chats'|{chat:string};

const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const {object,trimmed,uuid,oneOf,keys,fail}=validators('Invalid assistant request.');

/** Maps database refusals to the documented HTTP errors. */
export function assistantError(code:string|undefined):WorshipError{
 if(code==='LVZ29')return new WorshipError('You have used today\u2019s 30 questions. Little Assistant is available again after midnight.',429,'limit');
 if(code==='LVZ04')return new WorshipError('That chat or suggestion was not found.',404,'missing');
 if(code==='LVZ09')return new WorshipError('That suggestion was already answered.',409,'stale');
 if(code==='42501')return new WorshipError('Your access is no longer available. Sign in again or contact your leader.',403,'access');
 if(code==='22023'||code==='22P02')return new WorshipError('Invalid assistant request.',400,'invalid');
 return new WorshipError('Little Assistant is resting for a moment. Nothing was saved. Please try again soon.',503,'unavailable');
}
async function call(client:RpcClient,name:string,args?:Record<string,unknown>){
 const {data,error}=await client.rpc(name,args);if(error)throw assistantError(error.code);return data;
}
const record=(v:unknown)=>(v&&typeof v==='object'&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const remainingOf=(v:unknown)=>{const n=record(v).remaining;return typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=30?n:0;};
const memberRpc=(client:RpcClient):MemberRpc=>async c=>{try{const {data,error}=await client.rpc(c.rpc,c.args,c.workMissionTeam);return{data,code:error?error.code??'XX000':null};}catch{return{data:null,code:'XX000'};}};
/** A route inside lvz.app, e.g. /modules/worship-duty. Only used to pick which area to read first. */
const page=(v:unknown)=>{if(v===undefined||v===null)return null;const s=trimmed(v,200);if(!/^\/[A-Za-z0-9\-._~\/?=&%#]*$/.test(s))fail();return s;};

async function ask(client:RpcClient,input:Record<string,unknown>,deps:AssistantDependencies){
 keys(input,['message'],['chatId','page','attachment']);
 const message=trimmed(input.message,500);
 const chatId=input.chatId===undefined||input.chatId===null?null:uuid(input.chatId);
 const currentPage=page(input.page);
 let attachment:Attachment|undefined;
 try { attachment=parseAttachment(input.attachment); }
 catch { throw new WorshipError(ATTACHMENT_ERROR,400,'invalid'); }
 if(attachment&&!deps.attachmentAi)throw new WorshipError('Attachments are unavailable right now.',503,'unavailable');
 const begun=record(await call(client,'assistant_begin_v2',{p_chat:chatId,p_message:message}));
 const chat=uuid(begun.chatId);
 const question=begun.questionId;
 if(typeof question!=='string'||!/^\d+$/.test(question))throw assistantError(undefined);
 const questionArgs={p_chat:chat,p_question:question};
 const history=(Array.isArray(begun.history)?begun.history:[]).map(record).map(h=>({role:h.role==='assistant'?'assistant':'member',text:String(h.text??''),at:String(h.at??'')})) as HistoryItem[];
 let answer:Awaited<ReturnType<typeof answerQuestion>>;
 try{
  if(attachment&&deps.attachmentAi)answer={reply:await deps.attachmentAi(message,attachment)};
  else answer=await answerQuestion({question:message,page:currentPage,history,enabled:deps.areas(client.readOnlyPilot),readOnlyPilot:client.readOnlyPilot,workMissionTeams:client.workMissionTeams,ai:deps.ai,rpc:memberRpc(client),now:deps.now?.()});
 }catch{
  const released=await client.rpc('assistant_release_v2',questionArgs).then(result=>record(result.data),()=>({refunded:false}));
  throw new WorshipError(released.refunded===true?
   'Little Assistant could not answer. This question was returned to your daily allowance.':
   'Little Assistant could not answer. Check your daily allowance before trying again.',503,'unavailable');
 }
 let saved:Record<string,unknown>;
 try{
  saved=record(await call(client,'assistant_reply_v2',{...questionArgs,p_text:answer.reply,p_proposal:answer.proposal??null}));
 }catch(error){
  // If the reply committed before its response was lost, the reservation is already answered.
  await client.rpc('assistant_release_v2',questionArgs).then(()=>undefined,()=>undefined);
  throw error;
 }
 const p=answer.proposal;
 return{chatId:chat,reply:answer.reply,...(p&&typeof saved.proposalId==='string'?{proposal:{id:saved.proposalId,summary:p.summary,changes:p.changes}}:{}),remaining:remainingOf(saved)};
}

async function confirm(client:RpcClient,input:Record<string,unknown>,deps:AssistantDependencies){
 keys(input,['proposalId','answer']);
 const proposalId=uuid(input.proposalId),answer=oneOf(input.answer,['yes','no'] as const);
 const claimed=record(await call(client,'assistant_answer_v2',{p_proposal:proposalId,p_answer:answer}));
 const summary=typeof claimed.summary==='string'?claimed.summary:'the change';
 let status=String(claimed.status),code=typeof claimed.code==='string'?claimed.code:null,remaining=remainingOf(claimed);
 let recordOutcome=claimed.repeated!==true;
 if(status==='running'){
  const uncertain=()=>new WorshipError('Little could not verify the result. Check the app before trying again.',503,'unavailable');
  const alreadyRunning=()=>new WorshipError('This change is already being checked. Open the app to see whether it was saved.',409,'stale');
  if(answer!=='yes')throw alreadyRunning();
  let command:ReturnType<typeof proposalCall>|undefined;
  try{command=proposalCall(claimed.command,deps.areas(),client.workMissionTeams);}catch{code='22023';}
  const recovering=claimed.claimed!==true;
  if(recovering){
   if(!command||command.rpc!==CONTACTS_COMMAND)throw alreadyRunning();
   if(!await savedContact(client,command))throw uncertain();
   code=null;
  }else if(command){
   try{
    const {data,error}=await client.rpc(command.rpc,command.args,command.workMissionTeam);
    if(error&&!/^[0-9A-Z]{5}$/.test(error.code??''))throw uncertain();
    if(!error&&command.rpc===CONTACTS_COMMAND&&!isContactReceipt(data,command.args))throw uncertain();
    code=error?.code??null;
   }catch{
    if(!await savedContact(client,command))throw uncertain();
    code=null;
   }
  }
  try{
   const settled=record(await call(client,'assistant_settle_v2',{p_proposal:proposalId,p_code:code}));
   status=String(settled.status);remaining=remainingOf(settled);recordOutcome=true;
  }catch{
   if(!command||command.rpc!==CONTACTS_COMMAND||code!==null)throw uncertain();
   // Two receipt checks may race. Only the one that settles the proposal writes the chat note.
   const latest=await call(client,'assistant_answer_v2',{p_proposal:proposalId,p_answer:'yes'}).then(record,():Record<string,unknown>=>({}));
   if(!('status' in latest)||latest.status!=='accepted'||latest.claimed===true)throw uncertain();
   status='accepted';remaining=remainingOf(latest);recordOutcome=false;
  }
 }
 const stored=record(claimed.command),sends=stored.area==='worship-feedback'?'owner' as const:stored.area==='worship-duty'&&record(stored.command).op==='request';
 const text=stored.area==='contacts'&&status==='accepted'?'Saved in Contacts.':outcomeText(status,code,summary,sends);
 if(recordOutcome)
  await client.rpc('assistant_note_v2',{p_proposal:proposalId,p_text:text}).then(()=>undefined,()=>undefined);
 return{reply:text,saved:status==='accepted',remaining};
}

const item=(v:unknown)=>{const o=record(v);return{id:uuid(o.id),title:String(o.title??''),updatedAt:new Date(String(o.updatedAt)).toISOString()};};
async function chats(client:RpcClient,deps:AssistantDependencies){
 const o=record(await call(client,'assistant_chat_list'));
 // Topics are a convenience: a member without Worship access, or a read failure, simply gets none.
 let topics:ReturnType<typeof worshipTopics>=[];
 if(!client.readOnlyPilot&&deps.areas().has('worship-duty')){
  try{const {data,error}=await client.rpc('worship_workspace_v2');if(!error)topics=worshipTopics(parseWorkspace(data),deps.now?.());}catch{topics=[];}
 }
 return{recent:(Array.isArray(o.recent)?o.recent:[]).map(item),archived:(Array.isArray(o.archived)?o.archived:[]).map(item),remaining:remainingOf(o),topics};
}
async function chat(client:RpcClient,id:string){
 const o=record(await call(client,'assistant_chat_detail',{p_chat:uuid(id)}));
 const messages=(Array.isArray(o.messages)?o.messages:[]).map(record).map(m=>{
  const p=!client.readOnlyPilot&&m.proposal?record(m.proposal):null;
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
  if(route==='confirm'&&client.readOnlyPilot)throw new WorshipError('Little can answer questions but cannot make changes in this pilot.',403,'read_only');
  if(method==='POST'){
   let input:Record<string,unknown>;
   try{input=object(await deps.readBody(request,route==='ask'?ATTACHMENT_BODY_LIMIT:8192));}catch{throw new WorshipError('A same-origin JSON request within the size limit is required.',400,'invalid');}
   return reply(route==='ask'?await ask(client,input,deps):await confirm(client,input,deps));
  }
  return reply(route==='chats'?await chats(client,deps):await chat(client,typeof route==='object'?route.chat:fail()));
 }catch(e){
  const error=e instanceof WorshipError?e:new WorshipError('Little Assistant is resting for a moment. Nothing was saved. Please try again soon.',503,'unavailable');
  return reply({error:error.message,code:error.code,...(error.code==='limit'?{remaining:0}:{})},error.status||503);
 }
}
