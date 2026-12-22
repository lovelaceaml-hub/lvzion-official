import {WORK_MISSION_PATH,workMissionPageTeam} from './work-mission.ts';
import {prepareAttachment} from './photo.ts';
/**
 * Browser client for the Little Assistant API (docs/assistant-api.md). Every
 * response is checked before the chat uses it; unknown fields are ignored.
 */
export const DAILY_QUESTIONS=30;
export type Change={kind:string;label:string};
export type Proposal={id:string;summary:string;changes:Change[];status:'pending'|'running'|'accepted'|'declined'|'expired'|'failed'};
export type Message={role:'member'|'assistant';text:string;at:string;proposal?:Proposal};
export type ChatSummary={id:string;title:string;updatedAt:string};
export type TopicKind='reminder'|'insight'|'update';
/** Items the server offers on its own; kind picks the label (A little reminder, insight or update). */
export type Topic={kind:TopicKind;title:string;flag:string;detail:string;ask:string};
export const TOPIC_LABEL:Record<TopicKind,string>={reminder:'A little reminder',insight:'A little insight',update:'A little update'};
export type ChatList={recent:ChatSummary[];archived:ChatSummary[];remaining:number;topics:Topic[]};
export type Chat={id:string;title:string;archived:boolean;messages:Message[]};
export type AskResult={chatId:string;reply:string;proposal?:Proposal;remaining:number};
export type ConfirmResult={reply:string;saved:boolean;remaining:number};
export type AssistantCode='invalid'|'session'|'access'|'missing'|'stale'|'limit'|'disabled'|'unavailable'|'connection';

export class AssistantError extends Error{
 readonly status:number;readonly code:AssistantCode;readonly remaining?:number;
 constructor(message:string,status:number,code:AssistantCode,remaining?:number){super(message);this.status=status;this.code=code;this.remaining=remaining;}
}

const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw bad();return v as Record<string,unknown>;};
const str=(v:unknown,max=20000)=>{if(typeof v!=='string'||v.length>max)throw bad();return v;};
const count=(v:unknown)=>{if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>1000)throw bad();return v;};
const bad=()=>new AssistantError('The assistant sent an answer that could not be read. Try again.',503,'unavailable');
const STATUSES=['pending','running','accepted','declined','expired','failed'] as const;

export function parseProposal(v:unknown):Proposal{
 const o=obj(v);const status=o.status===undefined?'pending':o.status;
 if(!STATUSES.includes(status as never))throw bad();
 if(Array.isArray(o.changes)&&o.changes.length>60)throw bad();
 const changes=Array.isArray(o.changes)?o.changes.map(c=>{const x=obj(c);return{kind:str(x.kind,40),label:str(x.label,300)};}):[];
 return{id:str(o.id,100),summary:str(o.summary,500),changes,status:status as Proposal['status']};
}
const summaries=(v:unknown)=>{if(!Array.isArray(v))throw bad();return v.slice(0,200).map(c=>{const o=obj(c);return{id:str(o.id,100),title:str(o.title,200),updatedAt:str(o.updatedAt,40)};});};
const topics=(v:unknown):Topic[]=>Array.isArray(v)?v.slice(0,10).flatMap(t=>{try{const o=obj(t);const kind=(['reminder','insight','update'] as const).find(k=>k===o.kind)??'update';return[{kind,title:str(o.title,200),flag:typeof o.flag==='string'?o.flag.slice(0,40):'',detail:typeof o.detail==='string'?o.detail.slice(0,300):'',ask:typeof o.ask==='string'?o.ask.slice(0,500):''}];}catch{return[];}}):[];
export function parseChatList(v:unknown):ChatList{const o=obj(v);return{recent:summaries(o.recent),archived:summaries(o.archived),remaining:count(o.remaining),topics:topics(o.topics)};}
export function parseChat(v:unknown):Chat{
 const o=obj(v);if(!Array.isArray(o.messages))throw bad();
 const messages=o.messages.slice(-200).map(m=>{const x=obj(m);if(x.role!=='member'&&x.role!=='assistant')throw bad();return{role:x.role,text:str(x.text),at:str(x.at,40),...(x.proposal?{proposal:parseProposal(x.proposal)}:{})} as Message;});
 return{id:str(o.id,100),title:str(o.title,200),archived:o.archived===true,messages};
}
export function parseAsk(v:unknown):AskResult{const o=obj(v);return{chatId:str(o.chatId,100),reply:str(o.reply),remaining:count(o.remaining),...(o.proposal?{proposal:parseProposal(o.proposal)}:{})};}
export function parseConfirm(v:unknown):ConfirmResult{const o=obj(v);if(typeof o.saved!=='boolean')throw bad();return{reply:str(o.reply),saved:o.saved,remaining:count(o.remaining)};}

const CODES:AssistantCode[]=['invalid','session','access','missing','stale','limit','disabled','unavailable'];
const FALLBACK:Record<AssistantCode,string>={invalid:'That message could not be sent. Try rewording it.',session:'Sign in again to keep chatting.',access:'You cannot do that here.',missing:'That chat is no longer available.',stale:'That was already answered, or the schedule changed. Ask again for a fresh answer.',limit:'You have used all of today’s questions.',disabled:'Little Assistant is not turned on yet.',unavailable:'Little Assistant is unavailable right now. Nothing was saved.',connection:'Connection interrupted. Check the chat before trying again.'};

export type AssistantTransport={ask:(message:string,chatId?:string,page?:string,attachment?:File)=>Promise<AskResult>;confirm:(proposalId:string,answer:'yes'|'no')=>Promise<ConfirmResult>;chats:()=>Promise<ChatList>;chat:(id:string)=>Promise<Chat>};

async function readAttachment(original:File):Promise<{name:string;data:string}>{
 let file:File;
 try { file=await prepareAttachment(original); }
 catch(error) { throw new AssistantError(error instanceof Error?error.message:'This attachment could not be read.',400,'invalid'); }
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new AssistantError('This attachment could not be read.',400,'invalid'));
  reader.onload=()=>{
   if(typeof reader.result!=='string')return reject(new AssistantError('This attachment could not be read.',400,'invalid'));
   resolve({name:file.name,data:reader.result.slice(reader.result.indexOf(',')+1)});
  };
  reader.readAsDataURL(file);
 });
}

export function createAssistantTransport(fetcher:typeof fetch=fetch):AssistantTransport{
 async function send(path:string,body?:unknown):Promise<unknown>{
  const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),60000);
  let response:Response;
  try{response=await fetcher('/api/assistant'+path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:timeout.signal,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});}
  catch{throw new AssistantError(FALLBACK.connection,0,'connection');}
  finally{clearTimeout(timer);}
  let data:unknown=null;
  try{data=await response.json();}catch{if(response.ok)throw bad();}
  if(response.status===413)throw new AssistantError('This attachment is too large to send. Try a smaller file.',413,'invalid');
  if(!response.ok){
   const o=data&&typeof data==='object'?data as Record<string,unknown>:{};
   const code=CODES.includes(o.code as AssistantCode)?o.code as AssistantCode:response.status===401?'session':response.status===429?'limit':'unavailable';
   const message=typeof o.error==='string'&&o.error.length<400?o.error:FALLBACK[code];
   throw new AssistantError(message,response.status,code,code==='limit'?0:typeof o.remaining==='number'?o.remaining:undefined);
  }
  return data;
 }
 return{
  // page: the route the member is on, so the answer can start from that screen (docs/assistant-api.md).
  ask:async(message,chatId,page,attachment)=>{
   const team=workMissionPageTeam(page);
   const route=team?WORK_MISSION_PATH+'?team='+team:page?.split(/[?#]/,1)[0];
   return parseAsk(await send('/ask',{...(chatId?{chatId}:{}),message,...(route&&(team||/^\/[\w\-/]{0,199}$/.test(route))?{page:route}:{}),
    ...(attachment?{attachment:await readAttachment(attachment)}:{})}));
  },
  confirm:async(proposalId,answer)=>parseConfirm(await send('/confirm',{proposalId,answer})),
  chats:async()=>parseChatList(await send('/chats')),
  chat:async id=>parseChat(await send('/chats/'+encodeURIComponent(id))),
 };
}
