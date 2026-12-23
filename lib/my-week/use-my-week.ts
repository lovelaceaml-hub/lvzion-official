'use client';
/**
 * Loads one member's week from the apps' own endpoints and runs the few changes My Week offers. Every read
 * and save is checked again by that app on the server. A part that is switched off, not set up or not open to
 * this member is simply left out; a part that fails says so instead of looking empty.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {addCalendarDays,localDay,localTime,mondayOf,weekDays} from '../member-experience';
import type {MemberActivity,ModuleEntry} from '../member-experience';
import {parseWorkspace} from '../worship-duty/api-contract';
import type {Workspace} from '../worship-duty/api-contract';
import {parseCoverWeek} from '../worship-duty/cover-contract';
import type {CoverWeek,Reason} from '../worship-duty/cover-contract';
import type {WeekFollowUp} from '../contacts/server-contract';
import {ASSISTANT_SAVED,WORSHIP_CHANGED} from '../frame/events.ts';
import {OFFER_FOR_COVER_WHEN_ASKING_OFF,PRAYER_TEAMS,buildWeek,openItems,parsePrayerWeek,prayerCommandScope,weekSummary} from './week';
import type {OpenItem,PrayerTeam,PrayerWeek,WeekItem} from './week';

type Part<T>={state:'loading'|'off'|'failed';value:null}|{state:'ready';value:T};
type Parts={brothers:Part<PrayerWeek>;sisters:Part<PrayerWeek>;worship:Part<Workspace>;cover:Part<CoverWeek>;prayer:Part<PrayerWeek>;people:Part<WeekFollowUp[]>};
const waiting={state:'loading',value:null} as const,off={state:'off',value:null} as const,failed={state:'failed',value:null} as const;
const LOADING:Parts={brothers:waiting,sisters:waiting,worship:waiting,cover:waiting,prayer:waiting,people:waiting};
const NAMES:Record<keyof Parts,string>={worship:'Worship Duty',cover:'Open duties',prayer:'Morning Prayer',brothers:'Brothers’ Morning Prayer',sisters:'Sisters’ Morning Prayer',people:'Follow-ups'};
class SaveError extends Error {reload:boolean;constructor(message:string,reload:boolean){super(message);this.reload=reload;}}

async function read<T>(url:string,parse:(raw:unknown)=>T,signal:AbortSignal,post?:unknown):Promise<Part<T>>{
 try{
  const response=await fetch(url,{cache:'no-store',credentials:'same-origin',signal,...(post===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(post)})});
  const raw=await response.json() as {code?:string};
  if(response.ok)return {state:'ready',value:parse(raw)};
  return response.status===403||response.status===404||raw?.code==='disabled'?off:failed;
 }catch{return failed;}
}
async function readPrayerTeam(url:string,team:PrayerTeam,signal:AbortSignal):Promise<Part<PrayerWeek>>{
 const result=await read(url+'&team='+team,raw=>parsePrayerWeek(raw,team),signal);
 // In split mode both teams are readable. An unavailable team must not look like an empty week.
 return result.state==='off'?failed:result;
}
async function save(url:string,payload:unknown):Promise<unknown>{
 let response:Response;
 try{response=await fetch(url,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
 catch{throw new SaveError('The connection dropped. Check below whether it saved before trying again.',true);}
 if(response.ok)return response.json().catch(()=>null);
 if(response.status===401)throw new SaveError('Please sign in again to make changes.',false);
 if(response.status===409)throw new SaveError('This just changed. Your week has been reloaded.',true);
 if(response.status===403||response.status===422||response.status===400)throw new SaveError('This cannot be changed here right now. Open the app or ask your leader.',true);
 throw new SaveError('That did not save. Please try again in a moment.',true);
}
/** The Contacts endpoint already checked and projected each row (lib/contacts/server-contract.ts). */
function parsePeople(raw:unknown):WeekFollowUp[]{if(!Array.isArray(raw))throw new Error('Invalid follow-ups');return raw as WeekFollowUp[];}

export function useMyWeek({activities,modules,enabled,demo=false,workMissionTeams=false,currentWeekOnly=false}:{activities:readonly MemberActivity[];modules:readonly ModuleEntry[];enabled:boolean;demo?:boolean;workMissionTeams?:boolean;currentWeekOnly?:boolean}){
 const [today,setToday]=useState(()=>localDay()),[now,setNow]=useState(()=>localTime());
 const [browsedMonday,setMonday]=useState(()=>mondayOf(localDay())),[selectedDay,setDay]=useState(()=>localDay());
 const [loadedParts,setParts]=useState<Parts>(LOADING),[busy,setBusy]=useState(false);
 // The week the loaded parts belong to: null while loading, so an aborted or stale load never counts as an answer.
 const [loadedFor,setLoadedFor]=useState<string|null>(null);
 const [message,setMessage]=useState<{text:string;problem:boolean}|null>(null),[done,setDone]=useState<string[]>([]);
 const run=useRef(0),request=useRef<AbortController|null>(null),saving=useRef(false);
 const retry=useRef(new Map<string,string>()); // a follow-up retried after a dropped connection keeps its request ID
 const thisWeek=mondayOf(today),active=enabled&&!demo;
 const monday=currentWeekOnly?thisWeek:browsedMonday,day=currentWeekOnly?today:selectedDay;
 const days=useMemo(()=>weekDays(monday),[monday]);
 const parts=loadedFor===monday?loadedParts:LOADING;

 useEffect(()=>{const tick=()=>{setToday(localDay());setNow(localTime());};const timer=setInterval(tick,60000);return()=>clearInterval(timer);},[]);
 const load=useCallback(async()=>{
  const current=++run.current;request.current?.abort();
  const controller=new AbortController();request.current=controller;
  const start=mondayOf(localDay()),last=addCalendarDays(monday,6),{signal}=controller;
  const prayerUrl='/api/morning-prayer?from='+monday+'&to='+last;
  const [worship,cover,prayer,brothers,sisters,people]=await Promise.all([
   read('/api/worship-duty',parseWorkspace,signal),
   read('/api/worship-duty/cover?from='+monday,parseCoverWeek,signal),
   workMissionTeams?off:read(prayerUrl,parsePrayerWeek,signal),
   workMissionTeams?readPrayerTeam(prayerUrl,'brothers',signal):off,
   workMissionTeams?readPrayerTeam(prayerUrl,'sisters',signal):off,
   read('/api/contacts/week',parsePeople,signal,{through:monday<start?addCalendarDays(start,6):last}),
  ]);
  if(current===run.current&&!signal.aborted){setParts({worship,cover,prayer,brothers,sisters,people});setLoadedFor(monday);setDone([]);}
 },[monday,workMissionTeams]);
 useEffect(()=>{
  if(!active)return;
  setParts(LOADING);setLoadedFor(null);void load();
  const again=()=>{if(!document.hidden&&!saving.current)void load();};
  window.addEventListener('focus',again);window.addEventListener(ASSISTANT_SAVED,again);
  return()=>{run.current++;request.current?.abort();window.removeEventListener('focus',again);window.removeEventListener(ASSISTANT_SAVED,again);};
 },[active,load]);

 /** One save at a time. The page shows what the server answers next, never a guess. */
 const act=useCallback(async(work:()=>Promise<unknown>,saved:string,reload=true):Promise<boolean>=>{
  if(saving.current)return false;
  saving.current=true;setBusy(true);setMessage(null);
  try{await work();if(reload)await load();window.dispatchEvent(new Event(WORSHIP_CHANGED));setMessage({text:saved,problem:false});return true;}
  catch(e){const known=e instanceof SaveError?e:new SaveError('That did not save. Please try again in a moment.',true);if(known.reload)await load();setMessage({text:known.message,problem:true});return false;}
  finally{saving.current=false;setBusy(false);}
 },[load]);

 const prayerCommand=(item:WeekItem,action:Record<string,unknown>)=>{
  const team=item.prayer?.team;
  const week=parts[team??'prayer'].value;
  const scope=prayerCommandScope(workMissionTeams,team,week);
  if(!item.prayer||!scope||loadedFor!==monday||!week?.hosting.some(turn=>turn.id===item.prayer!.occurrenceId))
   throw new SaveError('This hosting turn could not be verified. Refresh your week and try again.',true);
  return save(scope.url,{key:crypto.randomUUID(),expectedVersion:scope.expectedVersion,action});
 };
 const canOffer=parts.cover.state==='ready';
 const actions={
  /** Tells the leader and, when the cover migration is in place, offers the duty to trained teammates too. */
  askOff:(item:WeekItem,reason:Reason|null,note='')=>item.prayer
   ?act(()=>prayerCommand(item,{type:'request_change',occurrenceId:item.prayer!.occurrenceId,note}),'Sent. You stay the host until a coordinator answers.')
   :act(()=>{const {serviceId,dutyId,version}=item.duty!;return canOffer
     ?save('/api/worship-duty/cover',{op:'ask',serviceId,dutyId,expectedVersion:version,cover:OFFER_FOR_COVER_WHEN_ASKING_OFF,...(reason?{reason}:{})})
     :save('/api/worship-duty',{op:'request',serviceId,dutyId,expectedVersion:version});},'Sent to your leader. You’ll hear back here.'),
  undoAskOff:(item:WeekItem)=>item.prayer
   ?act(()=>prayerCommand(item,{type:'withdraw',requestId:item.prayer!.requestId}),'Request taken back. You’re still hosting.')
   :act(()=>save('/api/worship-duty',{op:'withdraw',requestId:item.duty!.asked!.requestId}),'Request taken back. You’re still serving.'),
  confirmHost:(item:WeekItem)=>act(()=>prayerCommand(item,{type:'confirm_host',occurrenceId:item.prayer!.occurrenceId}),'Thanks. Hosting confirmed.'),
  offer:(o:OpenItem)=>act(()=>save('/api/worship-duty/cover',{op:'offer',serviceId:o.serviceId,dutyId:o.dutyId}),'Offer sent. The leader will confirm.'),
  takeBack:(o:OpenItem)=>act(()=>save('/api/worship-duty/cover',{op:'take_back',serviceId:o.serviceId,dutyId:o.dutyId}),'Offer taken back.'),
  followedUp:(f:WeekFollowUp)=>{
   const requestId=retry.current.get(f.id)??crypto.randomUUID();retry.current.set(f.id,requestId);
   return act(async()=>{
    const receipt=await save('/api/contacts/command',{id:f.contactId,version:f.version,requestId,operation:'complete',data:{target:f.id}}) as {version?:number}|null;
    // The save moved this person's record on, so their other follow-ups here need its new version.
    const version=receipt?.version;
    if(version)setParts(p=>p.people.state==='ready'?{...p,people:{...p.people,value:p.people.value.map(x=>x.contactId===f.contactId?{...x,version}:x)}}:p);
    retry.current.delete(f.id);setDone(list=>[...list,f.id]);
   },'Marked as followed up.',false);
  },
 };
 const items=useMemo(()=>buildWeek({days,activities,modules,worship:parts.worship.value,cover:parts.cover.value,prayer:parts.prayer.value,
  ...(workMissionTeams?{prayerTeams:PRAYER_TEAMS.flatMap(team=>{
   const week=parts[team].value;return week?[{...week,team}]:[];
  })}:{}),
 }),[days,activities,modules,parts,workMissionTeams]);
 const moveWeek=(step:-1|1)=>{const next=addCalendarDays(monday,step*7);setMonday(next);setDay(next===thisWeek?today:next);setMessage(null);};
 const failures=(Object.keys(NAMES) as (keyof Parts)[]).filter(k=>parts[k].state==='failed').map(k=>NAMES[k]),loading=active&&parts===LOADING;
 return {
  demo,days,day,today,now,isThisWeek:monday===thisWeek,isPast:monday<thisWeek,items,loading,failures,
  // Every part answered for the week on screen (the sheep count publishes only then).
  settled:active&&loadedFor===monday&&parts!==LOADING,
  summary:loading?'Loading your week…':failures.length&&!items.length?'Part of your week could not load.':weekSummary(items),
  services:parts.worship.value?.services??null,
  open:parts.cover.state==='ready'?openItems(parts.cover.value):null,people:parts.people.value,done,
  canOffer:canOffer&&OFFER_FOR_COVER_WHEN_ASKING_OFF,busy,message,setDay,moveWeek,reload:load,
  showToday:()=>{setMonday(thisWeek);setDay(today);},...actions,
 };
}
export type MyWeekState=ReturnType<typeof useMyWeek>;
