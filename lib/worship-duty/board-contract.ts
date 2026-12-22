// The rebuilt Worship Duty's data as the screens use it (one app plan, thread A1, Slice 1).
// PostgreSQL decides what each member may see (worship_board); this file only names the shape,
// checks it on arrival and holds the small pure helpers the screens share.
import {departmentLabel,roleLabel} from './domain.ts';
import {WorshipError} from './validate.ts';
import {validators} from './validate.ts';

export type CatalogDuty={id:string;label:string;kind:string;applies:'always'|'thanks'|'choir';active:boolean};
export type CatalogDepartment={key:string;label:string;separate:boolean;active:boolean;duties:CatalogDuty[]};
export type Catalog={version:number;departments:CatalogDepartment[];names:Record<string,string>};
export type BoardDuty={dutyId:string;department:string;memberId:string|null;name:string|null;isMine:boolean;version:number;matchPending?:boolean;filled?:boolean;
 askedOff:boolean;needsCover:boolean;canCover:boolean;offered:boolean;conflict:boolean};
export type BoardService={id:string;churchServiceId:string|null;worship:string;period:string;startsAt:string;endsAt:string;place:string;note:string|null;
 status:'draft'|'published'|'cancelled';version:number;canPlan:boolean;duties:BoardDuty[]};
export type BoardRequest={id:string;serviceId:string;dutyId:string;status:'pending'|'withdrawn'|'approved'|'declined'|'closed';createdAt:string;reason:string|null;coverOpen:boolean;startsAt:string};
export type BoardSwap={id:string;serviceId:string;dutyId:string;returnServiceId:string|null;returnDutyId:string|null;
 status:'pending'|'accepted'|'approved'|'partner_declined'|'declined'|'withdrawn'|'past';fromMe:boolean;toMe:boolean;leader:boolean;
 fromName:string;toName:string;startsAt:string;returnStartsAt:string|null;createdAt:string};
export type Board={now:string;from:string;to:string;
 me:{memberId:string;name:string;placed:boolean;owner:boolean;manages:string[];departments:string[];songEditor:boolean};
 settings:{swaps:boolean;version:number};catalog:Catalog;visibleDepartments:string[];
 services:BoardService[];requests:BoardRequest[];swaps:BoardSwap[];daysOff:string[];availabilityVersion:number};
export type SwapOptions={serviceId:string;dutyId:string;version:number;teammates:{memberId:string;name:string;oneWay:boolean;returns:{serviceId:string;dutyId:string;startsAt:string;version:number}[]}[]};

const {fail,object,text,bool,list,integer,oneOf,uuid,instant}=validators('The Worship Duty schedule could not be verified.');
const id=(v:unknown)=>{const s=text(v,40);if(!/^[a-z][a-z0-9_]{2,40}$/.test(s))fail();return s;};
const nullable=<T>(v:unknown,read:(v:unknown)=>T):T|null=>v===null||v===undefined?null:read(v);
const day=(v:unknown)=>{const s=text(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))fail();return s;};

export function parseCatalog(raw:unknown):Catalog{
 const o=object(raw),names=object(o.names??{});
 return{version:integer(o.version),names:Object.fromEntries(Object.entries(names).map(([k,v])=>[text(k,60),id(v)])),
  departments:list(o.departments,40).map(x=>{const d=object(x);return{key:text(d.key,60),label:text(d.label,60),separate:bool(d.separate),active:bool(d.active),
   duties:list(d.duties,60).map(y=>{const u=object(y);return{id:id(u.id),label:text(u.label,60),kind:text(u.kind,20),applies:oneOf(u.applies,['always','thanks','choir'] as const),active:bool(u.active)};})};})};
}
export function parseBoard(raw:unknown):Board{
 const o=object(raw),me=object(o.me),settings=object(o.settings);
 const placed=bool(me.placed),owner=bool(me.owner),manages=list(me.manages,40).map(x=>text(x,60));
 return{now:instant(o.now),from:day(o.from),to:day(o.to),
  me:{memberId:uuid(me.memberId),name:text(me.name,120),placed,owner,manages,departments:list(me.departments,40).map(x=>text(x,60)),songEditor:bool(me.songEditor)},
  settings:{swaps:bool(settings.swaps),version:integer(settings.version)},catalog:parseCatalog(o.catalog),visibleDepartments:list(o.visibleDepartments??[],40).map(x=>text(x,60)),
  services:list(o.services,400).map(x=>{const s=object(x);return{id:uuid(s.id),churchServiceId:nullable(s.churchServiceId,uuid),worship:text(s.worship,80),period:text(s.period,20),
   startsAt:instant(s.startsAt),endsAt:instant(s.endsAt),place:text(s.place,80),note:nullable(s.note,v=>text(v,300)),status:oneOf(s.status,['draft','published','cancelled'] as const),
   version:integer(s.version),canPlan:bool(s.canPlan),
   duties:list(s.duties,Infinity).map(y=>{
    const d=object(y),department=text(d.department,60),memberId=nullable(d.memberId,uuid),name=nullable(d.name,v=>text(v,120));
    const matchPending=bool(d.matchPending??false),filled=bool(d.filled??(matchPending||memberId!==null||name!==null));
    if(matchPending&&(memberId!==null||!filled))fail();
    return{dutyId:id(d.dutyId),department,memberId,filled,matchPending,
     name:matchPending?((placed||owner||manages.includes(department))&&name?name:'Assigned member'):name,
     isMine:!matchPending&&bool(d.isMine),version:integer(d.version),askedOff:!matchPending&&bool(d.askedOff),
     needsCover:!matchPending&&bool(d.needsCover),canCover:!matchPending&&bool(d.canCover),
     offered:!matchPending&&bool(d.offered),conflict:!matchPending&&bool(d.conflict)};
   })};}),
  requests:list(o.requests,100).map(x=>{const r=object(x);return{id:uuid(r.id),serviceId:uuid(r.serviceId),dutyId:id(r.dutyId),status:oneOf(r.status,['pending','withdrawn','approved','declined','closed'] as const),
   createdAt:instant(r.createdAt),reason:nullable(r.reason,v=>text(v,20)),coverOpen:bool(r.coverOpen),startsAt:instant(r.startsAt)};}),
  swaps:list(o.swaps,100).map(x=>{const w=object(x);return{id:uuid(w.id),serviceId:uuid(w.serviceId),dutyId:id(w.dutyId),returnServiceId:nullable(w.returnServiceId,uuid),returnDutyId:nullable(w.returnDutyId,id),
   status:oneOf(w.status,['pending','accepted','approved','partner_declined','declined','withdrawn','past'] as const),fromMe:bool(w.fromMe),toMe:bool(w.toMe),leader:bool(w.leader),
   fromName:text(w.fromName,120),toName:text(w.toName,120),startsAt:instant(w.startsAt),returnStartsAt:nullable(w.returnStartsAt,instant),createdAt:instant(w.createdAt)};}),
  daysOff:list(o.daysOff,400).map(day),availabilityVersion:integer(o.availabilityVersion)};
}
export function parseSwapOptions(raw:unknown):SwapOptions{
 const o=object(raw);
 return{serviceId:uuid(o.serviceId),dutyId:id(o.dutyId),version:integer(o.version),teammates:list(o.teammates,300).map(x=>{const t=object(x);return{memberId:uuid(t.memberId),name:text(t.name,120),oneWay:bool(t.oneWay),
  returns:list(t.returns,10).map(y=>{const r=object(y);return{serviceId:uuid(r.serviceId),dutyId:id(r.dutyId),startsAt:instant(r.startsAt),version:integer(r.version)};})};})};
}

// Pure helpers -------------------------------------------------------------------------------------
const TZ='America/Los_Angeles';
/** YYYY-MM-DD in Las Vegas. */
export const vegasDay=(iso:string|number|Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));
/** "8:00 PM" in Las Vegas. */
export const vegasClock=(iso:string)=>new Intl.DateTimeFormat('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'}).format(new Date(iso));
const noon=(d:string)=>new Date(d+'T12:00:00Z');
export const weekdayShort=(d:string)=>noon(d).toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
export const dayLong=(d:string)=>noon(d).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
export const dayShort=(d:string)=>noon(d).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
export const monthName=(m:string)=>noon(m+'-15').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
export const addDays=(d:string,n:number)=>new Date(noon(d).getTime()+n*86400000).toISOString().slice(0,10);
export const addMonths=(m:string,n:number)=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo-1+n,1)).toISOString().slice(0,7);};

/** Label for a duty from the catalog, falling back to its key (a duty added after this page loaded). */
export function slotName(catalog:Catalog,dutyId:string){
 for(const d of catalog.departments)for(const u of d.duties)if(u.id===dutyId)return u.label;
 return dutyId.replace(/_/g,' ');
}
export function dutyName(catalog:Catalog,dutyId:string){return roleLabel(dutyId,slotName(catalog,dutyId));}
export function departmentName(catalog:Catalog,key:string){
 const label=catalog.departments.find(d=>d.key===key)?.label??key;
 return label===key?departmentLabel(key):label;
}
export const started=(s:{startsAt:string;status:string},now:string)=>s.status==='cancelled'||Date.parse(s.startsAt)<=Math.max(Date.parse(now),Date.now());
/** Feasts: any worship name that is not one of the weekly or week-long ones. Color on the timeline means a feast. */
export function isFeast(worship:string){const w=worship.trim().replace(/\s+/g,' ').toLowerCase();return !!w&&!['sabbath day','third day','prayer week','preaching week'].includes(w);}
/** My duties, newest last, with their service. */
export function myDuties(board:Board){
 return board.services.flatMap(s=>s.duties.filter(d=>d.isMine).map(d=>({service:s,duty:d}))).sort((a,b)=>Date.parse(a.service.startsAt)-Date.parse(b.service.startsAt));
}
/** The pending request on one of my duties, if any. */
export const pendingRequest=(board:Board,serviceId:string,dutyId:string)=>board.requests.find(r=>r.serviceId===serviceId&&r.dutyId===dutyId&&r.status==='pending');
export const waitingSwap=(board:Board,serviceId:string,dutyId:string)=>board.swaps.find(w=>w.serviceId===serviceId&&w.dutyId===dutyId&&w.fromMe&&(w.status==='pending'||w.status==='accepted'));
/** Things waiting on this member: swap asks to answer, swaps to approve (leaders), duties they can cover. */
export const boardDutyFilled=(d:BoardDuty)=>!!(d.matchPending||d.filled||d.memberId||d.name);

export function tasksFor(board:Board){
 const answer=board.swaps.filter(w=>w.toMe&&w.status==='pending');
 const approve=board.swaps.filter(w=>w.leader&&w.status==='accepted');
 const cover=board.services.flatMap(s=>started(s,board.now)?[]:s.duties.filter(d=>d.canCover&&!d.matchPending).map(d=>({service:s,duty:d})));
 const mine=board.requests.filter(r=>r.status==='pending'&&Date.parse(r.startsAt)>Date.parse(board.now));
 const swaps=board.swaps.filter(w=>w.fromMe&&(w.status==='pending'||w.status==='accepted'));
 return{answer,approve,cover,mine,swaps,count:answer.length+approve.length+cover.filter(c=>!c.duty.offered).length};
}
export {WorshipError};
