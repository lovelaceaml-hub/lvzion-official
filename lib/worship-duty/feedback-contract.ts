// Worship Duty feedback (thread A1 Slice 5, wd-p07): what a member sent, and for the owner every note.
// Every answer is checked on arrival.
import {WorshipError} from './validate.ts';
export {WorshipError};
export const FEEDBACK_TOPICS=[['app','The app'],['schedule','Schedule'],['duties','My duties'],['manage','Manage'],['songs','Songs'],['little','Little']] as const;
export type FeedbackTopic=typeof FEEDBACK_TOPICS[number][0];
export type FeedbackStatus='new'|'read'|'done';
export type FeedbackNote={id:string;text:string;topic:FeedbackTopic;viaLittle:boolean;status:FeedbackStatus;createdAt:string;mine:boolean;from:string|null};
export type Feedback={owner:boolean;today:number;notes:FeedbackNote[]};
export const FEEDBACK_DAILY=10,FEEDBACK_MAX=1000;
const TOPICS:readonly string[]=FEEDBACK_TOPICS.map(t=>t[0]);
const bad=()=>{throw new WorshipError('Worship Duty sent an unexpected answer. Reload and try again.',502,'contract');};
const obj=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad() as never;
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max?v:bad() as never;
export function parseFeedback(raw:unknown):Feedback{
 const o=obj(raw);
 if(typeof o.owner!=='boolean'||typeof o.today!=='number'||!Array.isArray(o.notes)||o.notes.length>100)bad();
 return{owner:o.owner as boolean,today:o.today as number,notes:(o.notes as unknown[]).map(v=>{const n=obj(v),topic=str(n.topic,20),status=str(n.status,10);
  if(!TOPICS.includes(topic)||!['new','read','done'].includes(status)||typeof n.viaLittle!=='boolean'||typeof n.mine!=='boolean')bad();
  return{id:str(n.id,36),text:str(n.text,FEEDBACK_MAX),topic:topic as FeedbackTopic,viaLittle:n.viaLittle as boolean,status:status as FeedbackStatus,createdAt:str(n.createdAt,40),mine:n.mine as boolean,from:n.from==null?null:str(n.from,120)};})};
}
/** The command Little or the form sends; the database checks it all again. */
export function parseFeedbackCommand(raw:unknown):{op:'send';text:string;topic:FeedbackTopic;requestId:string;via?:'little'}{
 const fail=()=>{throw new WorshipError('Invalid feedback.');};
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:fail() as never;
 if(Object.keys(o).some(k=>!['op','text','topic','requestId','via'].includes(k))||o.op!=='send')fail();
 const text=typeof o.text==='string'?o.text.trim():'';
 if(text.length<3||text.length>FEEDBACK_MAX)fail();
 const topic=o.topic===undefined?'app':o.topic;
 if(typeof topic!=='string'||!TOPICS.includes(topic))fail();
 if(typeof o.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.requestId))fail();
 if(o.via!==undefined&&o.via!=='little')fail();
 return{op:'send',text,topic:topic as FeedbackTopic,requestId:o.requestId as string,...(o.via?{via:'little' as const}:{})};
}
