/** Wire contract for "I can't make it", open duties and offers to cover. PostgreSQL decides who sees and does what. */
import {validDate} from '../las-vegas-time.ts';
import {DUTY_IDS,PERIODS} from './domain.ts';
import type {Duty,Period} from './domain.ts';
import {validators} from './validate.ts';
export const REASONS=[['work','Work'],['travel','Travel'],['unwell','Not feeling well'],['family','Family'],['other','Other']] as const;
export type Reason=typeof REASONS[number][0];
export const reasonLabel=(reason:Reason)=>REASONS.find(r=>r[0]===reason)![1];
export type OpenDuty={serviceId:string;dutyId:Duty;worship:string;period:Period;startsAt:string;endsAt:string;askedOff:boolean;offered:boolean};
export type AskedOff={requestId:string;reason:Reason|null;coverOpen:boolean};
export type CoverWeek={open:OpenDuty[];asked:AskedOff[]};
export type CoverOffer={serviceId:string;dutyId:Duty;memberId:string;name:string};
export type LeaderCover={notes:{requestId:string;reason:Reason}[];offers:CoverOffer[]};
export type CoverCommand=
 |{op:'ask';serviceId:string;dutyId:Duty;expectedVersion:number;cover:boolean;reason?:Reason}
 |{op:'offer'|'take_back';serviceId:string;dutyId:Duty};
const {fail,object,text,bool,list,integer,oneOf,uuid,instant,keys}=validators('Invalid cover data.');
const duty=(v:unknown):Duty=>oneOf(v,DUTY_IDS);
const reason=(v:unknown):Reason=>oneOf(v,REASONS.map(r=>r[0]));
export function parseCoverCommand(raw:unknown):CoverCommand{
 const o=object(raw),op=oneOf(o.op,['ask','offer','take_back'] as const);
 if(op!=='ask'){keys(o,['op','serviceId','dutyId']);return{op,serviceId:uuid(o.serviceId),dutyId:duty(o.dutyId)};}
 keys(o,['op','serviceId','dutyId','expectedVersion','cover'],['reason']);
 return{op,serviceId:uuid(o.serviceId),dutyId:duty(o.dutyId),expectedVersion:integer(o.expectedVersion),cover:bool(o.cover),...(o.reason!==undefined?{reason:reason(o.reason)}:{})};
}
/** The first day of the week asked for; the server reads that day and the six after it. */
export function parseWeekStart(raw:unknown):string{const day=text(raw,10);if(!validDate(day))fail();return day;}
export function parseCoverWeek(raw:unknown):CoverWeek{
 const o=object(raw);
 return{
  open:list(o.open,600).map(v=>{const d=object(v);return{serviceId:uuid(d.serviceId),dutyId:duty(d.dutyId),worship:text(d.worship,80),period:oneOf(d.period,PERIODS),startsAt:instant(d.startsAt),endsAt:instant(d.endsAt),askedOff:bool(d.askedOff),offered:bool(d.offered)};}),
  asked:list(o.asked,200).map(v=>{const a=object(v);return{requestId:uuid(a.requestId),reason:a.reason===null?null:reason(a.reason),coverOpen:bool(a.coverOpen)};})
 };
}
export function parseLeaderCover(raw:unknown):LeaderCover{
 const o=object(raw);
 return{
  notes:list(o.notes,500).map(v=>{const n=object(v);return{requestId:uuid(n.requestId),reason:reason(n.reason)};}),
  offers:list(o.offers,2000).map(v=>{const f=object(v);return{serviceId:uuid(f.serviceId),dutyId:duty(f.dutyId),memberId:uuid(f.memberId),name:text(f.name,120)};})
 };
}
