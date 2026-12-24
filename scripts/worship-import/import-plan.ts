// The one-time Worship Duty import (thread A1; ov-d01, wd-d09). Pure: reads a backup of the duty app (the
// documents its export-firestore-backup.js script writes, keyed by path), matches every name to an lvz.app member
// (a private name map file may settle a name; nothing about people is ever printed or committed), and builds the
// payload worship_import_load takes. Notices, requests in progress, cover asks, tokens and accounts are not moved.
import {validDate,vegasInstant} from '../../lib/las-vegas-time.ts';
import {matchName,nameKey} from '../../lib/worship-duty/sheet-paste.ts';

type Doc=Record<string,unknown>;
export type Person={memberId:string;name:string;status:string;departments:string[]};
/** A private file kept outside Git: old spelling -> member id, or "skip" for someone who is not moving. */
export type NameMap=Record<string,string>;
export type NameProblem={name:string;reason:'unknown'|'shared'|'bad-map'|'inactive'|'undecided'};
export type OldService={date:string;time:string;label:string;worship:string;duties:{duty:string;name:string}[]};
export type SourceIssue={
 date:string;label:string;
 kind:'backup-unreadable'|'source-row-count'|'source-service-unreadable'|'source-time-defaulted'|'source-time-invalid'|'source-assignment-unreadable';
};
export type OldData={capturedAt:string|null;services:OldService[];roster:{name:string;department:string}[];takes:{name:string;duty:string;department:string}[];defaults:{duty:string;name:string}[];
 pairs:{a:string;b:string}[];manualOnly:{name:string;department:string}[];weeklyAway:{name:string;period:string}[];daysOff:{name:string;day:string}[];
 serviceAvailability:{name:string;day:string;label:string|null;available:boolean}[];setlists:{date:string;label:string;worship:string;songs:string[]}[];notMoved:Record<string,number>;sourceIssues:SourceIssue[]};
export type ImportPayload={dryRun:boolean;capturedAt:string|null;services:{date:string;time:string;label:string;worship:string;duties:{duty:string;memberId:string|null}[]}[];
 takes:{memberId:string;duty:string}[];defaults:{duty:string;memberId:string}[];pairs:{a:string;b:string}[];manualOnly:{memberId:string;department:string}[];
 weeklyAway:{memberId:string;period:string}[];daysOff:{memberId:string;day:string}[];
 serviceAvailability:{memberId:string;day:string;label:string|null;available:boolean}[];setlists:OldData['setlists'];memberships?:{memberId:string;department:string}[]};

export const PERIODS=['Early Morning','Morning','Afternoon','Evening','Commemoration'] as const;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const isDoc=(v:unknown):v is Doc=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Doc=>isDoc(v)?v:{};
const str=(v:unknown)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]+/g,' ').replace(/\s+/g,' ').trim():'';
// The duty app keys service times as "early-morning"; labels say "Early Morning".
const period=(v:unknown)=>{const k=str(v).toLowerCase().replace(/[-_]+/g,' ');return PERIODS.find(p=>p.toLowerCase()===k)??null;};
const time=(v:unknown)=>{const m=str(v).match(/^(\d{1,2}):(\d{2})$/);return m&&+m[1]<24&&+m[2]<60?`${m[1].padStart(2,'0')}:${m[2]}`:null;};
const cancelled=(d:Doc)=>['canceled','cancelled','deleted'].includes(str(d.status).toLowerCase());
const DEFAULT_TIME:Record<string,string>={'Early Morning':'05:00','Morning':'09:00','Afternoon':'15:00','Evening':'19:30','Commemoration':'19:30'};

/** Everything the import moves, read from the backup's documents ({path: data}). */
export function readBackup(backup:unknown,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())):OldData{
 const b=obj(backup),docs=obj(b.documents);
 const out:OldData={capturedAt:typeof b.capturedAt==='string'?b.capturedAt:null,services:[],roster:[],takes:[],defaults:[],pairs:[],manualOnly:[],weeklyAway:[],daysOff:[],serviceAvailability:[],setlists:[],notMoved:{},sourceIssues:[]};
 if(!isDoc(b.documents))out.sourceIssues.push({date:'',label:'',kind:'backup-unreadable'});
 if(b.documentCount!==undefined&&b.documentCount!==Object.keys(docs).length)out.sourceIssues.push({date:'',label:'',kind:'source-row-count'});
 const skip=(what:string)=>{out.notMoved[what]=(out.notMoved[what]??0)+1;};
 const settings=obj(docs['app/settings']);
 for(const [path,raw] of Object.entries(docs).sort(([a],[b])=>a.localeCompare(b))){
  const d=obj(raw),parts=path.split('/');
  if(parts[0]==='schedule'){
   const label=period(d.service),date=str(d.date);
   const at={date:validDate(date)?date:'',label:label??''};
   if(parts.length!==2||!label||!at.date){
    out.sourceIssues.push({...at,kind:'source-service-unreadable'});
    skip('services that are cancelled or unreadable');
    continue;
   }
   if(cancelled(d)){skip('services that are cancelled or unreadable');continue;}
   const start=time(d.time);
   const missingTime=d.time==null||(typeof d.time==='string'&&!d.time.trim());
   if(!start)out.sourceIssues.push({...at,kind:missingTime?'source-time-defaulted':'source-time-invalid'});
   else{
    try{vegasInstant(date,start);}
    catch{out.sourceIssues.push({...at,kind:'source-time-invalid'});}
   }
   const duties:OldService['duties']=[];
   if(!isDoc(d.assignments))out.sourceIssues.push({...at,kind:'source-assignment-unreadable'});
   for(const [rawDuty,rawName] of Object.entries(obj(d.assignments))){
    if(rawName==null||typeof rawName==='string'&&!rawName.trim())continue; // The source stores empty cells too.
    const duty=str(rawDuty),name=str(rawName);
    if(!duty||!name){out.sourceIssues.push({...at,kind:'source-assignment-unreadable'});continue;}
    duties.push({duty,name});
   }
   out.services.push({date,time:start??DEFAULT_TIME[label],label,worship:str(d.worship)||'Sabbath Day',duties});
  }else if(parts[0]==='departments'&&parts[2]==='members'&&parts.length===4){
   const name=str(d.memberName??d.member),department=str(d.departmentId??d.department??parts[1]);
   if(!name||d.active===false||str(d.status)==='inactive'){skip('inactive roster entries');continue;}
   out.roster.push({name,department});
   for(const duty of Array.isArray(d.duties)?d.duties:[])if(str(duty))out.takes.push({name,duty:str(duty),department});
   const av=obj(d.availability);
   for(const [key,status] of Object.entries(obj(av.recurring))){const p=period(key);if(p&&str(status).toLowerCase()==='unavailable')out.weeklyAway.push({name,period:p});else if(!p)skip('weekly availability not by service');}
   // A date exception is per service time ("morning", "early-morning"), or "*" for the whole day; the service's own wins.
   for(const [day,map] of Object.entries(obj(av.exceptions??av.dateExceptions))){
    if(!DAY.test(day))continue;
    for(const [key,raw] of Object.entries(obj(map))){
     const status=str(raw).toLowerCase();if(status!=='available'&&status!=='unavailable')continue;
     const available=status==='available',k=str(key).toLowerCase();
     if(k==='*'){if(!available)out.daysOff.push({name,day});else out.serviceAvailability.push({name,day,label:null,available});continue;}
     const p=period(k);
     if(p)out.serviceAvailability.push({name,day,label:p,available});else skip('availability for an unknown service time');
    }
   }
  }else if(parts[0]==='setlists'&&parts.length===2){
   const label=period(d.serviceLabel)??period(String(parts[1]).split('_')[1]?.replace(/-/g,' ')),date=str(d.date);
   const songs=(Array.isArray(d.songs)?d.songs:[]).map(str).filter(s=>/^[a-z0-9][a-z0-9-]{0,119}$/.test(s));
   if(!label||!DAY.test(date)||!songs.length||str(d.status)==='cancelled'){skip('setlists that are empty or unreadable');continue;}
   // Song history is what was sung: a plan for a service still to come (or marked planned) is not moved. A list for
   // today counts only when it is marked sung (an evening move keeps the morning's songs, not the evening's plan).
   const status=str(d.status).toLowerCase();
   if(status==='planned'||date>today||(date===today&&status!=='sung')){skip('song plans for services still to come');continue;}
   out.setlists.push({date,label,worship:str(d.worship??d.worshipType),songs});
  }else if(['requests','coverAsks','tokens','accounts','notifyPrefs','sent','assistantChats','feedback'].includes(parts[0])&&parts.length===2)skip(parts[0]);
 }
 for(const [duty,name] of Object.entries(obj(settings.dutyDefaults)))if(str(name))out.defaults.push({duty:str(duty),name:str(name)});
 for(const pair of Array.isArray(settings.okPairs)?settings.okPairs:[]){const [a,b]=str(pair).split(' + ');if(a&&b)out.pairs.push({a:a.trim(),b:b.trim()});}
 for(const [department,names] of Object.entries(obj(settings.manualOnly)))for(const name of Array.isArray(names)?names:[])if(str(name))out.manualOnly.push({name:str(name),department});
 return out;
}

/** Every distinct name in the backup, in today's spelling of the duty app's own name map (app/nameMap). */
export function namesIn(data:OldData):string[]{
 const all=[...data.services.flatMap(s=>s.duties.map(d=>d.name)),...data.roster.map(r=>r.name),...data.takes.map(t=>t.name),...data.defaults.map(d=>d.name),...data.manualOnly.map(m=>m.name),
  ...data.weeklyAway.map(w=>w.name),...data.daysOff.map(d=>d.name),...data.serviceAvailability.map(a=>a.name)];
 const seen=new Map<string,string>();for(const n of all)if(!seen.has(nameKey(n)))seen.set(nameKey(n),n);
 return [...seen.values()].sort((a,b)=>a.localeCompare(b));
}

/** The name map check: each old name to one member, or a problem to settle in the private map. With onlyMap, a name
 *  the map does not settle is a problem even when a member has the same name: someone still has to decide it. */
export function mapNames(names:readonly string[],people:readonly Person[],map:NameMap={},onlyMap=false):{ids:Map<string,string|null>;problems:NameProblem[]}{
 const ids=new Map<string,string|null>(),problems:NameProblem[]=[],byId=new Map(people.map(p=>[p.memberId,p]));
 const given=new Map(Object.entries(map).map(([k,v])=>[nameKey(k),v]));
 for(const name of names){
  const fixed=given.get(nameKey(name));
  if(fixed==='skip'){ids.set(nameKey(name),null);continue;}
  if(fixed!==undefined){if(byId.has(fixed))ids.set(nameKey(name),fixed);else{ids.set(nameKey(name),null);problems.push({name,reason:'bad-map'});}continue;}
  if(onlyMap){ids.set(nameKey(name),null);problems.push({name,reason:'undecided'});continue;}
  const hit=matchName(people,name);
  if('reason' in hit){ids.set(nameKey(name),null);problems.push({name,reason:hit.reason});continue;}
  if(hit.person.status!=='active')problems.push({name,reason:'inactive'});
  ids.set(nameKey(name),hit.person.memberId);
 }
 return{ids,problems};
}

/** The loader's payload. Unmatched names stay out (a duty without its member is counted, never guessed). */
export function buildPayload(data:OldData,ids:Map<string,string|null>,opts:{dryRun:boolean;placeMembers?:boolean;people?:readonly Person[]}):ImportPayload{
 const id=(n:string)=>ids.get(nameKey(n))??null;
 const withId=<T extends {name:string}>(rows:T[])=>rows.flatMap(r=>{const memberId=id(r.name);if(!memberId)return[];const {name:_drop,...rest}=r;return[{...rest,memberId}];});
 const uniq=<T>(rows:T[])=>[...new Map(rows.map(r=>[JSON.stringify(r),r])).values()];
 const takes=uniq(withId(data.takes).map(t=>({memberId:t.memberId,duty:t.duty})));
 const payload:ImportPayload={dryRun:opts.dryRun,capturedAt:data.capturedAt,
  services:data.services.map(s=>({date:s.date,time:s.time,label:s.label,worship:s.worship,duties:s.duties.map(d=>({duty:d.duty,memberId:id(d.name)}))})),
  takes,defaults:withId(data.defaults) as {duty:string;memberId:string}[],pairs:data.pairs,
  manualOnly:uniq(withId(data.manualOnly)) as {department:string;memberId:string}[],weeklyAway:uniq(withId(data.weeklyAway)) as {period:string;memberId:string}[],
  daysOff:uniq(withId(data.daysOff)) as {day:string;memberId:string}[],
  serviceAvailability:uniq(withId(data.serviceAvailability)) as ImportPayload['serviceAvailability'],setlists:data.setlists};
 if(opts.placeMembers){
  const slug=(d:string)=>d.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const placed=new Map((opts.people??[]).map(p=>[p.memberId,new Set(p.departments.map(slug))]));
  payload.memberships=uniq(withId(data.roster).map(t=>({memberId:t.memberId,department:t.department})).filter(m=>!placed.get(m.memberId)?.has(slug(m.department))));
 }
 return payload;
}

/** The loader calls for a run. A dry run is one call, so it sees its own setup before rolling back. A real run sends
 *  the setup first (with every date exception, which the loader holds so each service on that day gets it, whether it
 *  is in the backup, already in lvz.app or added later), then services in parts of 200, then setlists, each committed
 *  on its own (a second run changes nothing). */
export function payloadParts(payload:ImportPayload,size=200):Partial<ImportPayload>[]{
 if(payload.dryRun)return[payload];
 const base={dryRun:false,capturedAt:payload.capturedAt};
 const parts:Partial<ImportPayload>[]=[{...payload,services:[],setlists:[]}];
 for(let i=0;i<payload.services.length;i+=size)parts.push({...base,services:payload.services.slice(i,i+size)});
 for(let i=0;i<payload.setlists.length;i+=size)parts.push({...base,setlists:payload.setlists.slice(i,i+size)});
 return parts;
}

/** Counts only, safe to print: never a name. */
export function summary(data:OldData,problems:readonly NameProblem[]){
 const by=(r:NameProblem['reason'])=>problems.filter(p=>p.reason===r).length;
 return{services:data.services.length,duties:data.services.reduce((n,s)=>n+s.duties.length,0),names:namesIn(data).length,
  unknownNames:by('unknown'),sharedNames:by('shared'),badMapEntries:by('bad-map'),inactiveMembers:by('inactive'),
  takes:data.takes.length,defaults:data.defaults.length,pairs:data.pairs.length,manualOnly:data.manualOnly.length,weeklyAway:data.weeklyAway.length,
  daysOff:data.daysOff.length,serviceAvailability:data.serviceAvailability.length,setlists:data.setlists.length,notMoved:data.notMoved};
}
