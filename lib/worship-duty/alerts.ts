/**
 * The Little Assistant's round sheep button doubles as the notification light.
 * The most important waiting item picks the sheep (red > yellow > orange > blue >
 * purple > pink > green > white). Everything is worked out from the member's own
 * Worship Duty workspace plus a small "seen" record kept on the device, so this
 * file has no network or storage access of its own and is easy to test.
 *
 * Pink (a reply waiting) has no source in lvz.app yet: the assistant answers
 * while the sheet is open and there is no feedback inbox, so it never shows.
 */
import {dutyLabel,departmentOf} from './domain.ts';
import type {Workspace,ServiceView} from './api-contract.ts';
import {serviceClock,serviceDay,vegasDate} from './service-time.ts';

export type SheepState='x'|'warning'|'bell'|'info'|'sync'|'mail'|'check'|'white';
export const SHEEP_ORDER:readonly SheepState[]=['x','warning','bell','info','sync','mail','check','white'];
export const SHEEP_COLOR:Record<SheepState,string>={x:'#e2413b',warning:'#e0a210',bell:'#f0862a',info:'#3b7de3',sync:'#9558d8',mail:'#ef6aa6',check:'#3faa4a',white:'transparent'};
export const SHEEP_NAME:Record<SheepState,string>={x:'Red',warning:'Yellow',bell:'Orange',info:'Blue',sync:'Purple',mail:'Pink',check:'Green',white:'White'};

export type AlertItem={state:SheepState;key:string;title:string;detail:string;serviceId?:string;clearsOnSeen:boolean};
/** What the member has already seen on this device. */
export type Seen={duties:{key:string;startsAt:string}[];requests:string[]};
export type Alerts={state:SheepState;label:string;items:AlertItem[]};

const DAY=24*60*60*1000;
const plural=(n:number,one:string,many:string)=>`${n} ${n===1?one:many}`;
const when=(s:ServiceView)=>`${serviceDay(s.startsAt)}, ${serviceClock(s.startsAt)}`;
const upcoming=(s:ServiceView,now:number)=>s.status==='published'&&Date.parse(s.startsAt)>now;
/** Stable key for one of my duties. */
export const dutyKey=(serviceId:string,dutyId:string)=>serviceId+':'+dutyId;

/** The seen record that matches the workspace now (used on first visit and after opening the assistant). */
export function seenFrom(data:Workspace):Seen{
 const now=Date.parse(data.now);
 const duties=data.services.filter(s=>upcoming(s,now)).flatMap(s=>s.assignments.filter(a=>a.isMine).map(a=>({key:dutyKey(s.id,a.dutyId),startsAt:s.startsAt})));
 const requests=data.requests.filter(r=>r.isMine&&(r.status==='approved'||r.status==='declined')).map(r=>r.id);
 return{duties,requests};
}

export function parseSeen(raw:string|null):Seen|null{
 if(!raw)return null;
 try{
  const v=JSON.parse(raw) as Partial<Seen>;
  if(!Array.isArray(v.duties)||!Array.isArray(v.requests))return null;
  return{duties:v.duties.filter(d=>d&&typeof d.key==='string'&&typeof d.startsAt==='string').slice(0,500),requests:v.requests.filter(r=>typeof r==='string').slice(0,500)};
 }catch{return null;}
}

export function computeAlerts(data:Workspace,seen:Seen|null):Alerts{
 const now=Date.parse(data.now),items:AlertItem[]=[];
 const known=seen??seenFrom(data);
 const services=new Map(data.services.map(s=>[s.id,s]));
 const managed=(duty:Parameters<typeof departmentOf>[0])=>data.manageDepartments.includes(departmentOf(duty));
 const today=vegasDate(data.now),tomorrow=vegasDate(new Date(now+DAY).toISOString());

 // Red: a duty I schedule is empty within a week, or my own request was declined.
 const empty=data.services.filter(s=>upcoming(s,now)&&Date.parse(s.startsAt)-now<7*DAY).flatMap(s=>s.assignments.filter(a=>!a.filled&&managed(a.dutyId)).map(a=>({s,a})));
 if(empty.length)items.push({state:'x',key:'empty',title:empty.length===1?'A duty needs a replacement':`${empty.length} duties need a replacement`,detail:`${dutyLabel(empty[0].a.dutyId)}, ${when(empty[0].s)}.`,serviceId:empty[0].s.id,clearsOnSeen:false});
 for(const r of data.requests.filter(r=>r.isMine&&r.status==='declined'&&!known.requests.includes(r.id))){
  const s=services.get(r.serviceId);
  items.push({state:'x',key:'declined:'+r.id,title:'Your request was declined',detail:`${dutyLabel(r.dutyId)}${s?', '+when(s):''}. You are still on this duty.`,serviceId:r.serviceId,clearsOnSeen:true});
 }

 // Yellow: change requests waiting for me, members on my duties who marked the day off, presider songs not confirmed within 3 days.
 const waiting=data.requests.filter(r=>r.status==='pending'&&!r.isMine&&managed(r.dutyId));
 if(waiting.length)items.push({state:'warning',key:'requests',title:plural(waiting.length,'change request waiting','change requests waiting'),detail:'Members stay assigned until you answer.',serviceId:waiting[0].serviceId,clearsOnSeen:false});
 const conflicts=data.services.filter(s=>upcoming(s,now)).flatMap(s=>s.assignments.filter(a=>a.availabilityConflict&&managed(a.dutyId)).map(a=>({s,a})));
 if(conflicts.length)items.push({state:'warning',key:'conflicts',title:plural(conflicts.length,'double duty to check','double duties to check'),detail:`${dutyLabel(conflicts[0].a.dutyId)}, ${when(conflicts[0].s)}: the member marked this day off.`,serviceId:conflicts[0].s.id,clearsOnSeen:false});
 const songs=data.services.filter(s=>s.canPlan&&upcoming(s,now)&&Date.parse(s.startsAt)-now<3*DAY&&!['confirmed','sung'].includes(data.programs.find(p=>p.serviceId===s.id)?.status??''));
 if(songs.length)items.push({state:'warning',key:'songs',title:`Songs for ${serviceDay(songs[0].startsAt)} not confirmed`,detail:'Confirm the song plan before the service.',serviceId:songs[0].id,clearsOnSeen:false});

 // Orange: I serve today or tomorrow.
 const soon=data.services.filter(s=>upcoming(s,now)&&s.assignments.some(a=>a.isMine)&&[today,tomorrow].includes(vegasDate(s.startsAt)));
 if(soon.length){const s=soon[0],a=s.assignments.find(x=>x.isMine)!;items.push({state:'bell',key:'soon',title:`You serve ${vegasDate(s.startsAt)===today?'today':'tomorrow'}`,detail:`${dutyLabel(a.dutyId)}, ${serviceClock(s.startsAt)} ${s.period.toLowerCase()} service.`,serviceId:s.id,clearsOnSeen:false});}

 // Blue and purple: duties added or taken away since I last looked.
 const mine=seenFrom(data).duties,knownKeys=new Set(known.duties.map(d=>d.key)),mineKeys=new Set(mine.map(d=>d.key));
 const added=mine.filter(d=>!knownKeys.has(d.key));
 if(added.length){const [sid,duty]=added[0].key.split(':');const s=services.get(sid);items.push({state:'info',key:'new',title:added.length===1?'You have a new duty':`You have ${added.length} new duties`,detail:`${dutyLabel(duty as never)}${s?', '+when(s):''}.`,serviceId:sid,clearsOnSeen:true});}
 const removed=known.duties.filter(d=>!mineKeys.has(d.key)&&Date.parse(d.startsAt)>now);
 if(removed.length){const [sid,duty]=removed[0].key.split(':');items.push({state:'sync',key:'changed',title:removed.length===1?'One of your duties changed':`${removed.length} of your duties changed`,detail:`You are no longer on ${dutyLabel(duty as never)}, ${serviceDay(removed[0].startsAt)}.`,serviceId:sid,clearsOnSeen:true});}

 // Green: my change request was approved.
 for(const r of data.requests.filter(r=>r.isMine&&r.status==='approved'&&!known.requests.includes(r.id))){
  const s=services.get(r.serviceId);
  items.push({state:'check',key:'approved:'+r.id,title:'Your request was approved',detail:`${dutyLabel(r.dutyId)}${s?', '+when(s):''}.`,serviceId:r.serviceId,clearsOnSeen:true});
 }

 items.sort((a,b)=>SHEEP_ORDER.indexOf(a.state)-SHEEP_ORDER.indexOf(b.state));
 const top=items[0];
 return{state:top?.state??'white',label:top?`Open Little Assistant: ${top.title.charAt(0).toLowerCase()+top.title.slice(1)}`:'Open Little Assistant',items};
}
