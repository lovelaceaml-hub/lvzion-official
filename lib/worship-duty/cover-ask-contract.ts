// Asking members to cover (thread A1 Slice 4): what waits on a member, what a leader asked, and who may be asked.
// Every answer is checked on arrival. A member's own ask shows the duty and the time, never who asked off.
import {WorshipError} from './validate.ts';
export {WorshipError};
export type CoverNeed={serviceId:string;dutyId:string;worship:string;period:string;startsAt:string;version:number;requestId:string|null;holder:string|null;asking:boolean};
export type CoverAskForMe={askId:string;serviceId:string;dutyId:string;worship:string;period:string;startsAt:string;expiresAt:string};
export type CoverAskLed={askId:string;serviceId:string;dutyId:string;startsAt:string;status:'asking'|'accepted'|'declined'|'expired'|'stopped'|'closed';closedReason:string|null;asked:string;expiresAt:string;waiting:number;tried:{name:string;outcome:string}[]};
export type CoverAsks={now:string;forMe:CoverAskForMe[];led:CoverAskLed[];needs:CoverNeed[]};
export type CoverCandidates={serviceId:string;dutyId:string;version:number;candidates:{memberId:string;name:string;load:number}[]};
export const NEXT_BEST=5;
const STATUS=['asking','accepted','declined','expired','stopped','closed'] as const;

const bad=()=>{throw new WorshipError('Worship Duty sent an unexpected answer. Reload and try again.',502,'contract');};
const obj=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:bad() as never;
const arr=(v:unknown,max:number)=>Array.isArray(v)&&v.length<=max?v:bad() as never;
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max?v:bad() as never;
const num=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:bad() as never;
const bool=(v:unknown)=>typeof v==='boolean'?v:bad() as never;
const id=(v:unknown)=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v)?v:bad() as never;
const maybe=<T>(v:unknown,f:(x:unknown)=>T)=>v===null||v===undefined?null:f(v);

export function parseCoverAsks(raw:unknown):CoverAsks{
 const o=obj(raw);
 return{now:str(o.now,40),
  forMe:arr(o.forMe,50).map(v=>{const a=obj(v);return{askId:id(a.askId),serviceId:id(a.serviceId),dutyId:str(a.dutyId,40),worship:str(a.worship,120),period:str(a.period,40),startsAt:str(a.startsAt,40),expiresAt:str(a.expiresAt,40)};}),
  led:arr(o.led,500).map(v=>{const a=obj(v),status=str(a.status,10);if(!(STATUS as readonly string[]).includes(status))bad();
   return{askId:id(a.askId),serviceId:id(a.serviceId),dutyId:str(a.dutyId,40),startsAt:str(a.startsAt,40),status:status as CoverAskLed['status'],closedReason:maybe(a.closedReason,x=>str(x,60)),
    asked:str(a.asked,120),expiresAt:str(a.expiresAt,40),waiting:num(a.waiting),tried:arr(a.tried,10).map(t=>{const x=obj(t);return{name:str(x.name,120),outcome:str(x.outcome,20)};})};}),
  needs:arr(o.needs??[],80).map(v=>{const n=obj(v);return{serviceId:id(n.serviceId),dutyId:str(n.dutyId,40),worship:str(n.worship,120),period:str(n.period,40),startsAt:str(n.startsAt,40),
   version:num(n.version),requestId:maybe(n.requestId,id),holder:maybe(n.holder,x=>str(x,120)),asking:bool(n.asking)};})};
}
export function parseCoverCandidates(raw:unknown):CoverCandidates{
 const o=obj(raw);
 return{serviceId:id(o.serviceId),dutyId:str(o.dutyId,40),version:num(o.version),candidates:arr(o.candidates,60).map(v=>{const c=obj(v);return{memberId:id(c.memberId),name:str(c.name,120),load:num(c.load)};})};
}
/** The leader's one line, as the duty app says it: "Asked Name, waiting · 2 more after", "Name accepted"... */
export function askLine(a:CoverAskLed){
 const last=a.tried.at(-1)?.name??a.asked;
 if(a.status==='asking')return `Asked ${a.asked}, waiting${a.waiting?` · ${a.waiting} more after`:''}`;
 if(a.status==='accepted')return `${last} accepted`;
 if(a.status==='declined')return a.tried.length>1?`${last} declined, no one else to ask`:`${last} declined`;
 if(a.status==='expired')return `${last} did not answer`;
 if(a.status==='stopped')return 'You stopped asking';
 return `Closed: ${a.closedReason??'the duty changed'}`;
}
