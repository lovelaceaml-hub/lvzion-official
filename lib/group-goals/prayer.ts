import {ContractError,dayKey,uuid} from './contract.ts';
import {ContractError as TalkContractError,text as talkText} from '../talk/contract.ts';

export type PrayerDay={date:string;count:number};
export type PersonalPrayerDay=PrayerDay&{version:number};
type History<T extends PrayerDay>={daily:T[];total:number;activeDays:number};
export type PrayerContributor=History<PrayerDay>&{memberId:string;name:string};
export type PrayerCounts={
 prayerId:string;
 today:string;
 personal:History<PersonalPrayerDay>;
 group:History<PrayerDay>;
 people?:PrayerContributor[];
};
export type PrayerCountInput={date:string;count:number;expectedVersion:number;requestId:string};

export type PrayerReply={
 id:string;author:string;body:string;createdAt:string;editedAt:string|null;canEdit:boolean;canRemove:boolean;
};
export type PrayerThread={prayerId:string;closed:boolean;canModerate:boolean;replyCount:number;replies:PrayerReply[]};
export type PrayerReplyInput={requestId:string}&(
 |{op:'reply.post';body:string}
 |{op:'reply.edit';replyId:string;body:string}
 |{op:'reply.remove';replyId:string}
 |{op:'thread.close';closed:boolean}
);
export type PrayerReplyReceipt={ok:true;id:string};

type Json=Record<string,unknown>;
const PG_INTEGER_MAX=2147483647;
const invalid=(message='Check the details and try again.'):never=>{throw new ContractError(message);};
function object(value:unknown):Json{
 if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
 return value as Json;
}
function exactKeys(value:Json,keys:string[]){
 if(Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))invalid();
}
function nonnegative(value:unknown,max=Number.MAX_SAFE_INTEGER):number{
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>max)return invalid();
 return value;
}
function flag(value:unknown):boolean{
 return typeof value==='boolean'?value:invalid();
}
function string(value:unknown):string{
 return typeof value==='string'?value:invalid();
}
function timestamp(value:unknown):string{
 const stamp=string(value);
 return Number.isNaN(Date.parse(stamp))?invalid():stamp;
}
function list<T>(value:unknown,parse:(value:unknown)=>T):T[]{
 if(!Array.isArray(value))return invalid();
 return value.map(parse);
}
function replyText(value:unknown):string{
 try{return talkText(value)??invalid('Write a reply first.');}
 catch(error){
  if(error instanceof TalkContractError)return invalid(error.message);
  throw error;
 }
}

export function parsePrayerCountInput(value:unknown):PrayerCountInput{
 const input=object(value);
 exactKeys(input,['date','count','expectedVersion','requestId']);
 return {date:dayKey(input.date),count:nonnegative(input.count,PG_INTEGER_MAX),
  expectedVersion:nonnegative(input.expectedVersion,PG_INTEGER_MAX),requestId:uuid(input.requestId)};
}

export function parsePrayerReplyInput(value:unknown):PrayerReplyInput{
 const input=object(value),requestId=uuid(input.requestId);
 switch(input.op){
  case 'reply.post':
   exactKeys(input,['op','requestId','body']);
   return {op:input.op,requestId,body:replyText(input.body)};
  case 'reply.edit':
   exactKeys(input,['op','requestId','replyId','body']);
   return {op:input.op,requestId,replyId:uuid(input.replyId),body:replyText(input.body)};
  case 'reply.remove':
   exactKeys(input,['op','requestId','replyId']);
   return {op:input.op,requestId,replyId:uuid(input.replyId)};
  case 'thread.close':
   exactKeys(input,['op','requestId','closed']);
   return {op:input.op,requestId,closed:flag(input.closed)};
  default:return invalid('Unknown prayer reply action.');
 }
}

function prayerDay(value:unknown):PrayerDay{
 const day=object(value);
 return {date:dayKey(day.date),count:nonnegative(day.count)};
}
export function readPersonalPrayerDay(value:unknown):PersonalPrayerDay{
 return {...prayerDay(value),version:nonnegative(object(value).version,PG_INTEGER_MAX)};
}
function history<T extends PrayerDay>(value:unknown,day:(value:unknown)=>T):History<T>{
 const result=object(value);
 return {daily:list(result.daily,day),total:nonnegative(result.total),activeDays:nonnegative(result.activeDays)};
}

function contributor(value:unknown):PrayerContributor{
 const result=object(value);
 return {memberId:uuid(result.memberId),name:string(result.name),...history(result,prayerDay)};
}

/** Only the database's authorized projections leave the counts route. */
export function readPrayerCounts(value:unknown,prayerId:string):PrayerCounts{
 const result=object(value);
 if(uuid(result.prayerId)!==prayerId)return invalid();
 return {prayerId,today:dayKey(result.today),personal:history(result.personal,readPersonalPrayerDay),
  group:history(result.group,prayerDay),...(result.people===undefined?{}:{people:list(result.people,contributor)})};
}

function readPrayerReply(value:unknown):PrayerReply{
 const reply=object(value);
 return {id:uuid(reply.id),author:string(reply.author),body:string(reply.body),createdAt:timestamp(reply.createdAt),
  editedAt:reply.editedAt===null?null:timestamp(reply.editedAt),canEdit:flag(reply.canEdit),canRemove:flag(reply.canRemove)};
}

export function readPrayerThread(value:unknown,prayerId:string):PrayerThread{
 const result=object(value);
 if(uuid(result.prayerId)!==prayerId)return invalid();
 return {prayerId,closed:flag(result.closed),canModerate:flag(result.canModerate),replyCount:nonnegative(result.replyCount),
  replies:list(result.replies,readPrayerReply)};
}

export function readPrayerReplyReceipt(value:unknown):PrayerReplyReceipt{
 const result=object(value);
 if(result.ok!==true)return invalid();
 return {ok:true,id:uuid(result.id)};
}
