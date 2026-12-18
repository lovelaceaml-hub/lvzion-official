/**
 * Mother's Love request and response contract. The server parses every request before the database
 * checks it again; browser types are a convenience only.
 */
import {MAX_MESSAGE,MAX_NAME} from './catalog.ts';
import {countGraphemes,hasVisibleText} from '../public-kit/graphemes.ts';

export type Status='held'|'published'|'hidden'|'invalid';
export type Mode='normal'|'quiet'|'neutral';
export type Settings={version:number;mode:Mode;collectionOpen:boolean;live:boolean};
export type FeedItem={id:string;recipient:string;message:string;expressionIds:number[];firstPublishedAt:string;featured:boolean;hearts:number;liked:boolean};
export type Me={name:string;canReview:boolean;canManage:boolean;canDelete:boolean};
export type Feed={serverTime:string;settings:Settings;items:FeedItem[];me?:Me};
export type AdminItem=Omit<FeedItem,'liked'|'firstPublishedAt'>&{firstPublishedAt:string|null;status:Status;submittedName:string;reason:string|null;version:number;createdAt:string;updatedAt:string;fromMember:boolean;origin:string;number:number};
export type HistoryRow={action:string;reason:string|null;outcome:string;at:string;version:number|null;by:string};
export type Detail=AdminItem&{heartsBySource:{visitor:number;member:number;legacy:number};history:HistoryRow[]};
export type Aggregate={from:string|null;to:string|null;recognitions:number;expressionTotal:number;expressionCounts:number[]};
export type Overview={settings:Settings;heldCount:number;held:AdminItem[];canManage:boolean;canDelete:boolean;today:string};
export type ListPage={page:number;pageSize:number;total:number;items:AdminItem[]};
export type Insights={today:string;weekStart:string;week:Aggregate;month:Aggregate;all:Aggregate;weeks:Aggregate[];hearts:number};
export type Report={total:Aggregate;days:{day:string;recognitions:number;expressionCounts:number[];expressionTotal:number}[]};

export const REASONS=['privacy','recipient_request','spam','duplicate','test','safety','correction','other'] as const;
export type Reason=typeof REASONS[number];
export const REASON_LABELS:Record<Reason,string>={privacy:'Privacy',recipient_request:'Recipient asked',spam:'Spam',duplicate:'Duplicate',test:'Test',safety:'Safety',correction:'Correction',other:'Other'};

export class ContractError extends Error{field?:string;constructor(message:string,field?:string){super(message);this.field=field;}}
const fail=(message='Check the details and try again.',field?:string):never=>{throw new ContractError(message,field);};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY=/^[A-Za-z0-9._:-]{8,128}$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
type Json=Record<string,unknown>;
export function object(value:unknown):Json{if(!value||typeof value!=='object'||Array.isArray(value))fail();return value as Json;}
function only(input:Json,keys:string[]){if(Object.keys(input).some(k=>!keys.includes(k)))fail();}
export function uuid(value:unknown){if(typeof value!=='string'||!UUID.test(value))fail();return (value as string).toLowerCase();}
function date(value:unknown,label='date'){
 if(typeof value!=='string'||!DATE.test(value))fail(`Choose a valid ${label}.`);
 const d=new Date(value+'T00:00:00Z');if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value)fail(`Choose a valid ${label}.`);
 return value as string;
}
function name(value:unknown,label:string,field:string){
 if(typeof value!=='string')return fail(`Add ${label}.`,field);
 const s=value.trim();
 if(!s||!hasVisibleText(s))fail(`Add ${label}.`,field);
 if(countGraphemes(s)>MAX_NAME)fail(`Keep ${label} to ${MAX_NAME} characters.`,field);
 return s;
}
function message(value:unknown){
 if(typeof value!=='string')return fail('Write a message.','message');
 const s=value.trim();
 if(!s||!hasVisibleText(s))fail('Write a message.','message');
 if(countGraphemes(s)>MAX_MESSAGE)fail(`Keep the message to ${MAX_MESSAGE} characters.`,'message');
 return s;
}
export function expressionIds(value:unknown){
 if(!Array.isArray(value)||!value.every(v=>Number.isInteger(v)))return fail('Choose at least one expression.','expressionIds');
 const ids=[...new Set(value as number[])].sort((a,b)=>a-b);
 if(ids.length<1||ids.length>9||ids.some(i=>i<1||i>9))fail('Choose at least one expression.','expressionIds');
 return ids;
}

export type SendInput={submittedName:string|null;recipient:string;message:string;expressionIds:number[];requestKey:string};
/** A visitor names themselves; a signed-in member is named automatically (submittedName is ignored). */
export function parseSend(value:unknown,member:boolean):SendInput{
 const input=object(value);only(input,['submittedName','recipient','message','expressionIds','requestKey']);
 if(typeof input.requestKey!=='string'||!KEY.test(input.requestKey))fail('Please reload the page and try again.');
 return {submittedName:member?null:name(input.submittedName,'your name','submittedName'),recipient:name(input.recipient,'who you are thanking','recipient'),
  message:message(input.message),expressionIds:expressionIds(input.expressionIds),requestKey:input.requestKey as string};
}
/** The retry fingerprint: the same send key with different content is refused instead of saved twice. */
export function payloadText(input:SendInput){return JSON.stringify([input.submittedName,input.recipient,input.message,input.expressionIds]);}

export type HeartInput={id:string;liked:boolean};
export function parseHeart(value:unknown):HeartInput{
 const input=object(value);only(input,['id','liked']);
 if(typeof input.liked!=='boolean')fail();
 return {id:uuid(input.id),liked:input.liked as boolean};
}
export function parseCursor(params:URLSearchParams):{beforeAt:string|null;beforeId:string|null}{
 const keys=[...params.keys()];if(keys.some(k=>k!=='beforeAt'&&k!=='beforeId'))fail();
 const at=params.get('beforeAt'),id=params.get('beforeId');
 if(at===null&&id===null)return {beforeAt:null,beforeId:null};
 if(!at||!id||Number.isNaN(Date.parse(at))||at.length>40)fail();
 return {beforeAt:new Date(at!).toISOString(),beforeId:uuid(id)};
}

export type ManageQuery=
 |{view:'overview'}
 |{view:'insights'}
 |{view:'detail';id:string}
 |{view:'list';page:number;search?:string;status?:Status;expression?:number;from?:string;to?:string;sort?:'oldest'|'newest'}
 |{view:'report';from:string;to:string};
export function parseManage(params:URLSearchParams):ManageQuery{
 const view=params.get('view')??'overview';
 const allow=(keys:string[])=>{if([...params.keys()].some(k=>k!=='view'&&!keys.includes(k)))fail();};
 if(view==='overview'||view==='insights'){allow([]);return {view};}
 if(view==='detail'){allow(['id']);return {view,id:uuid(params.get('id'))};}
 if(view==='report'){allow(['from','to']);const from=date(params.get('from'),'first day'),to=date(params.get('to'),'last day');if(from>to)fail('The first day must come before the last day.');return {view,from,to};}
 if(view==='list'){
  allow(['page','search','status','expression','from','to','sort']);
  const page=Number(params.get('page')??'1');if(!Number.isInteger(page)||page<1||page>100000)fail();
  const q:ManageQuery={view,page};
  const search=params.get('search')?.trim();if(search){if(search.length>100)fail('Keep the search short.');q.search=search;}
  const status=params.get('status');if(status){if(!['held','published','hidden','invalid'].includes(status))fail();q.status=status as Status;}
  const ex=params.get('expression');if(ex){const n=Number(ex);if(!Number.isInteger(n)||n<1||n>9)fail();q.expression=n;}
  if(params.get('from'))q.from=date(params.get('from'),'first day');
  if(params.get('to'))q.to=date(params.get('to'),'last day');
  const sort=params.get('sort');if(sort){if(sort!=='oldest'&&sort!=='newest')fail();q.sort=sort as 'oldest'|'newest';}
  return q;
 }
 return fail();
}

export type Command=
 |{op:'publish'|'feature'|'unfeature';requestId:string;id:string;expectedVersion:number;reason?:Reason}
 |{op:'hide'|'invalidate'|'restore'|'delete';requestId:string;id:string;expectedVersion:number;reason:Reason}
 |{op:'edit';requestId:string;id:string;expectedVersion:number;reason:Reason;fields:{submittedName?:string;recipient?:string;message?:string;expressionIds?:number[]}}
 |{op:'settings';requestId:string;expectedVersion:number;mode?:Mode;collectionOpen?:boolean};
function version(value:unknown){if(!Number.isInteger(value)||(value as number)<1)fail();return value as number;}
function reason(value:unknown,required:boolean):Reason|undefined{
 if(value===undefined||value===null||value==='')return required?fail('Choose a reason.','reason'):undefined;
 if(typeof value!=='string'||!(REASONS as readonly string[]).includes(value))fail('Choose a reason.','reason');
 return value as Reason;
}
export function parseCommand(value:unknown):Command{
 const input=object(value);const op=input.op;
 if(op==='settings'){
  only(input,['op','requestId','expectedVersion','mode','collectionOpen']);
  const out:Command={op,requestId:uuid(input.requestId),expectedVersion:version(input.expectedVersion)};
  if(input.mode!==undefined){if(!['normal','quiet','neutral'].includes(String(input.mode)))fail();out.mode=input.mode as Mode;}
  if(input.collectionOpen!==undefined){if(typeof input.collectionOpen!=='boolean')fail();out.collectionOpen=input.collectionOpen as boolean;}
  if(out.mode===undefined&&out.collectionOpen===undefined)fail();
  return out;
 }
 if(op==='publish'||op==='feature'||op==='unfeature'){
  only(input,['op','requestId','id','expectedVersion','reason']);
  const r=reason(input.reason,false);
  return {op,requestId:uuid(input.requestId),id:uuid(input.id),expectedVersion:version(input.expectedVersion),...(r?{reason:r}:{})};
 }
 if(op==='hide'||op==='invalidate'||op==='restore'||op==='delete'){
  only(input,['op','requestId','id','expectedVersion','reason']);
  return {op,requestId:uuid(input.requestId),id:uuid(input.id),expectedVersion:version(input.expectedVersion),reason:reason(input.reason,true) as Reason};
 }
 if(op==='edit'){
  only(input,['op','requestId','id','expectedVersion','reason','fields']);
  const f=object(input.fields);only(f,['submittedName','recipient','message','expressionIds']);
  const fields:Extract<Command,{op:'edit'}>['fields']={};
  if(f.submittedName!==undefined)fields.submittedName=name(f.submittedName,'the sender name','submittedName');
  if(f.recipient!==undefined)fields.recipient=name(f.recipient,'the recipient','recipient');
  if(f.message!==undefined)fields.message=message(f.message);
  if(f.expressionIds!==undefined)fields.expressionIds=expressionIds(f.expressionIds);
  if(!Object.keys(fields).length)fail('Change something first.');
  return {op,requestId:uuid(input.requestId),id:uuid(input.id),expectedVersion:version(input.expectedVersion),reason:reason(input.reason,true) as Reason,fields};
 }
 return fail();
}

const messages:Record<string,[number,string]>={
 ML_CLOSED:[409,'Sending is closed right now. Please try again later.'],
 ML_INVALID:[400,'Check the details and try again.'],
 ML_RETRY_CONFLICT:[409,'This page was already used to send something else. Reload the page to start again.'],
 ML_LIMITED:[429,'Too many tries. Please wait a minute and try again.'],
 ML_NOT_FOUND:[404,'That recognition is no longer here.'],
 ML_STALE:[409,'Someone else changed this first. Reload to see the latest, then try again.'],
 ML_STATE:[409,'That action does not fit this recognition any more. Reload to see the latest.'],
 ML_REASON:[400,'Choose a reason.'],
 ML_HOLD:[400,'That wording would be held for bad language. Change it and save again.'],
 ML_OWNER:[403,'Only the owner can delete a recognition for good.'],
 ML_DENIED:[403,'Mother\'s Love is not available for this account.'],
};
export function failure(error:{message?:string;code?:string}|null|undefined):{status:number;code:string;error:string}{
 const code=Object.keys(messages).find(k=>error?.message===k)??(error?.code==='42501'?'ML_DENIED':error?.code==='22023'||error?.code==='23514'||error?.code==='22P02'?'ML_INVALID':error?.code==='P0002'?'ML_NOT_FOUND':'UNAVAILABLE');
 const [status,text]=messages[code]??[503,'Mother\'s Love is unavailable right now. Try again shortly.'];
 return {status,code,error:text};
}
const str=(v:unknown)=>typeof v==='string'?v:'';
const nums=(v:unknown)=>Array.isArray(v)?v.filter(x=>Number.isInteger(x)) as number[]:[];
export function parseSettings(value:unknown):Settings{
 const s=object(value??{});
 return {version:Number(s.version)||1,mode:(['normal','quiet','neutral'].includes(String(s.mode))?s.mode:'normal') as Mode,collectionOpen:s.collectionOpen===true,live:s.live===true};
}
export function parseFeedItem(value:unknown):FeedItem{
 const i=object(value);
 return {id:str(i.id),recipient:str(i.recipient),message:str(i.message),expressionIds:nums(i.expressionIds),firstPublishedAt:str(i.firstPublishedAt),
  featured:i.featured===true,hearts:Number(i.hearts)||0,liked:i.liked===true};
}
/** The public feed: no sender names, no member detail. */
export function parseFeed(value:unknown):Feed{
 const f=object(value);
 const out:Feed={serverTime:str(f.serverTime),settings:parseSettings(f.settings),items:Array.isArray(f.items)?f.items.slice(0,100).map(parseFeedItem):[]};
 if(f.me&&typeof f.me==='object'){const m=f.me as Json;out.me={name:str(m.name),canReview:m.canReview===true,canManage:m.canManage===true,canDelete:m.canDelete===true};}
 return out;
}

// TV slide (slice 4). The 11 screens of the old TV, all on by default (ml-d03).
export const TV_SCENES=['welcome','garden','featured','calendar','peacemakers','status','expressions','peace-in-practice','orbit','milestone','live-feed'] as const;
export type TvScene=typeof TV_SCENES[number];
export const TV_SCENE_LABELS:Record<TvScene,string>={welcome:'Welcome',garden:'Garden',featured:'Featured',calendar:'Calendar',peacemakers:'Peacemakers',
 status:'This week',expressions:'The nine expressions','peace-in-practice':'Peace in practice',orbit:'Orbit',milestone:'Milestone','live-feed':'Live feed'};
export type TvMotion='calm'|'standard'|'lively'|'still';
export type TvEntry={id:TvScene;enabled:boolean;durationSeconds:number};
export type TvSettings={version:number;motion:TvMotion;pauseArrivals:boolean;pauseRotation:boolean;playlist:TvEntry[]};
export type TvCommand={requestId:string;expectedVersion:number;playlist?:TvEntry[];motion?:TvMotion;pauseArrivals?:boolean;pauseRotation?:boolean};
export function parseTvCommand(value:unknown):TvCommand{
 const input=object(value);only(input,['requestId','expectedVersion','playlist','motion','pauseArrivals','pauseRotation']);
 const out:TvCommand={requestId:uuid(input.requestId),expectedVersion:version(input.expectedVersion)};
 if(input.motion!==undefined){if(!['calm','standard','lively','still'].includes(String(input.motion)))fail();out.motion=input.motion as TvMotion;}
 for(const k of ['pauseArrivals','pauseRotation'] as const)if(input[k]!==undefined){if(typeof input[k]!=='boolean')fail();out[k]=input[k] as boolean;}
 if(input.playlist!==undefined){
  if(!Array.isArray(input.playlist)||input.playlist.length!==TV_SCENES.length)fail('Every screen must be listed once.');
  const list=(input.playlist as unknown[]).map(v=>{const e=object(v);only(e,['id','enabled','durationSeconds']);
   if(!TV_SCENES.includes(e.id as TvScene)||typeof e.enabled!=='boolean'||!Number.isInteger(e.durationSeconds)||(e.durationSeconds as number)<12||(e.durationSeconds as number)>180)fail('Each screen shows for 12 to 180 seconds.');
   return {id:e.id as TvScene,enabled:e.enabled as boolean,durationSeconds:e.durationSeconds as number};});
  if(new Set(list.map(e=>e.id)).size!==TV_SCENES.length)fail('Every screen must be listed once.');
  if(!list.some(e=>e.enabled))fail('Keep at least one screen on.');
  out.playlist=list;
 }
 if(Object.keys(out).length===2)fail();
 return out;
}
