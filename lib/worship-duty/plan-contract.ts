// Manage (one app plan, thread A1, Slice 2): the plan read a department leader works from, checked on arrival,
// and how it becomes Fill's input and the Checks list. Names come only for the department's own list;
// other departments' duties arrive as member ids so the one-duty-a-day and usher-who-prays rules still hold.
import {WorshipError,validators} from './validate.ts';
import {fill,fillDuties,doubleDuties,rulesFromCatalog,workload,type FillMode,type FillProfile,type FillService,type Proposal,type Unfilled} from './fill.ts';
import type {Catalog} from './board-contract.ts';

export type PlanMember={memberId:string;name:string;active:boolean;duties:string[];manualOnly:boolean;weeklyAway:string[];unavailable:string[]};
export type PlanService={id:string;worship:string;period:string;startsAt:string;date:string;status:'draft'|'published';version:number;inRange:boolean;applies:string[];assignments:Record<string,string>;heldDutyIds?:string[]};
export type PlanData={now:string;department:string;from:string;to:string;version:number;pairVersion:number;owner:boolean;
 duties:{id:string;label:string;kind:string;active:boolean}[];defaults:Record<string,string>;pairs:string[];roster:PlanMember[];services:PlanService[];
 /** Each service kind's duties filled in the past year (worship in lower case, a bar, the period). */
 usual?:Record<string,string[]>};

const {fail,object,text,bool,list,integer,oneOf,uuid,instant}=validators('The plan could not be verified.');
const dutyId=(v:unknown)=>{const s=text(v,41);if(!/^[a-z][a-z0-9_]{2,40}$/.test(s))fail();return s;};
const day=(v:unknown)=>{const s=text(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))fail();return s;};
const idMap=(v:unknown)=>Object.fromEntries(Object.entries(object(v)).map(([k,x])=>[dutyId(k),uuid(x)]));

export function parsePlan(raw:unknown):PlanData{
 const o=object(raw);
 return{now:instant(o.now),department:text(o.department,60),from:day(o.from),to:day(o.to),version:integer(o.version),pairVersion:integer(o.pairVersion),owner:bool(o.owner),
  duties:list(o.duties,60).map(x=>{const d=object(x);return{id:dutyId(d.id),label:text(d.label,60),kind:text(d.kind,20),active:bool(d.active)};}),
  defaults:idMap(o.defaults),pairs:list(o.pairs,200).map(x=>{const s=text(x,90);if(!/^[a-z0-9_]+\|[a-z0-9_]+$/.test(s))fail();return s;}),
  roster:list(o.roster,400).map(x=>{const m=object(x);return{memberId:uuid(m.memberId),name:text(m.name,120),active:bool(m.active),duties:list(m.duties,60).map(dutyId),
   manualOnly:bool(m.manualOnly),weeklyAway:list(m.weeklyAway,10).map(v=>text(v,20)),unavailable:list(m.unavailable,400).map(uuid)};}),
  services:list(o.services,1200).map(x=>{const s=object(x),assignments=idMap(s.assignments),heldDutyIds=list(s.heldDutyIds??[],60).map(dutyId);
   if(new Set(heldDutyIds).size!==heldDutyIds.length||heldDutyIds.some(d=>assignments[d]))fail();
   return{id:uuid(s.id),worship:text(s.worship,80),period:text(s.period,20),startsAt:instant(s.startsAt),date:day(s.date),
   status:oneOf(s.status,['draft','published'] as const),version:integer(s.version),inRange:bool(s.inRange),applies:list(s.applies,60).map(dutyId),assignments,heldDutyIds};}),
  usual:o.usual===undefined?{}:Object.fromEntries(Object.entries(object(o.usual)).slice(0,200).map(([k,v])=>[text(k,110),list(v,60).map(dutyId)]))};
}

/** Fill's input from the plan: the services in range, every known service as history, the department list. */
export function fillInput(plan:PlanData,catalog:Catalog){
 const rules=rulesFromCatalog(catalog,plan.pairs);
 const services:FillService[]=plan.services.map(s=>({id:s.id,date:s.date,kind:s.worship.trim().toLowerCase()+'|'+s.period,startsAt:Date.parse(s.startsAt),assignments:s.assignments,heldDutyIds:s.heldDutyIds}));
 const byId=new Map(plan.services.map(s=>[s.id,s]));
 const profiles:FillProfile[]=plan.roster.map(m=>{const away=new Set(m.unavailable);return{key:m.memberId,name:m.name,active:m.active,duties:m.duties,manualOnly:m.manualOnly,available:s=>!away.has(s.id)};});
 const today=plan.now.slice(0,10);
 const open=services.filter(s=>{const p=byId.get(s.id)!;return p.inRange&&Date.parse(p.startsAt)>Date.parse(plan.now)&&p.date<=plan.to;});
 const has=(s:FillService,duty:string)=>byId.get(s.id)?.applies.includes(duty)??false;
 const usual=fillDuties(rules,services,today,has,plan.usual);
 return{rules,services,open,profiles,today,has,usual};
}

export type FillResult={proposals:Proposal[];unfilled:Unfilled[]};
/** Fill the department's empty duties in range, the leader's way. Same plan, same answer (except Random). */
export function runFill(plan:PlanData,catalog:Catalog,mode:FillMode,random:()=>number=Math.random):FillResult{
 const {rules,services,open,profiles,today,usual}=fillInput(plan,catalog);
 const mine=new Set(plan.duties.filter(d=>d.active).map(d=>d.id));
 const stats=workload(services,today);
 return fill(rules,open,s=>usual(s).filter(d=>mine.has(d)),duty=>mine.has(duty)?profiles:[],stats,{mode,history:services,random,defaults:plan.defaults});
}

/** Saves group a service's changes together (worship_batch checks each service's version), at most 40 a call. */
export type Change={serviceId:string;dutyId:string;memberId:string;expectedVersion:number};
export function saveChunks(plan:PlanData,proposals:readonly {serviceId:string;duty:string;key:string}[]):Change[][]{
 const version=new Map(plan.services.map(s=>[s.id,s]));
 const byService=new Map<string,Change[]>();
 for(const p of proposals){const service=version.get(p.serviceId);if(service?.heldDutyIds?.includes(p.duty))continue;const list=byService.get(p.serviceId)??[];list.push({serviceId:p.serviceId,dutyId:p.duty,memberId:p.key,expectedVersion:service?.version??0});byService.set(p.serviceId,list);}
 const chunks:Change[][]=[];let current:Change[]=[];
 for(const changes of byService.values()){if(current.length+changes.length>40){chunks.push(current);current=[];}current.push(...changes);}
 if(current.length)chunks.push(current);
 return chunks;
}

export type Check={kind:'double'|'empty'|'away'|'pending';serviceId:string;date:string;startsAt:string;worship:string;period:string;duties:string[];memberId:string|null;name:string|null};
/** Checks for the next four weeks of the department: double duties, empty duties a service usually has, and
 *  members on a duty while marked away. Plus each member's load. */
export function checks(plan:PlanData,catalog:Catalog){
 const {rules,services,profiles,today,usual}=fillInput(plan,catalog);
 const names=new Map(plan.roster.map(m=>[m.memberId,m.name]));
 const mine=new Set(plan.duties.map(d=>d.id));
 const end=Date.parse(plan.now)+28*86400000;
 const list:Check[]=[];
 for(const s of plan.services){
  const at=Date.parse(s.startsAt);if(at<=Date.parse(plan.now)||at>end)continue;
  const base={serviceId:s.id,date:s.date,startsAt:s.startsAt,worship:s.worship,period:s.period};
  for(const d of doubleDuties(rules,s.assignments))if(d.duties.some(x=>mine.has(x)))list.push({...base,kind:'double',duties:d.duties,memberId:d.key,name:names.get(d.key)??null});
  const fs=services.find(x=>x.id===s.id)!;
  for(const duty of s.heldDutyIds??[])if(mine.has(duty))list.push({...base,kind:'pending',duties:[duty],memberId:null,name:null});
  for(const duty of usual(fs))if(mine.has(duty)&&!s.assignments[duty]&&!s.heldDutyIds?.includes(duty))list.push({...base,kind:'empty',duties:[duty],memberId:null,name:null});
  for(const [duty,key] of Object.entries(s.assignments)){
   const p=profiles.find(x=>x.key===key);
   if(mine.has(duty)&&p&&!p.available(fs))list.push({...base,kind:'away',duties:[duty],memberId:key,name:p.name});
  }
 }
 const stats=workload(services,today);
 const load=plan.roster.filter(m=>m.active).map(m=>({memberId:m.memberId,name:m.name,past4:stats[m.memberId]?.past4??0,upcoming:stats[m.memberId]?.upcoming??0,last:stats[m.memberId]?.last??''}))
  .sort((a,b)=>b.past4+b.upcoming-(a.past4+a.upcoming)||a.name.localeCompare(b.name));
 return{list,load};
}
export {WorshipError};
