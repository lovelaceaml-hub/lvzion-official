// Compare the original schedule to lvz.app. Reports contain only canonical dates, labels and duty ids.
import {nameKey} from '../../lib/worship-duty/sheet-paste.ts';
import type {OldData,SourceIssue} from './import-plan.ts';

export type LvzService={date:string;time:string;label:string;worship:string;duties:Record<string,string>};
export type Difference={date:string;label:string;kind:SourceIssue['kind']|'missing-in-lvz'|'only-in-lvz'|'time'|'worship'|'duty-missing'|'duty-extra'|'duty-different'|'duty-unknown'|'name-unmatched'|'duty-alias-conflict'|'source-service-duplicate';duty?:string};

type DateRange={from:string;to:string};
const inRange=(date:string,{from,to}:DateRange)=>date>=from&&date<=to;
const key=(s:{date:string;label:string})=>s.date+'|'+s.label;

/** Resolve the source with the same catalog for both the import preflight and the comparison. */
export function inspectSource(old:OldData,ids:Map<string,string|null>,duties:Record<string,string>,range?:DateRange){
 const diffs:Difference[]=old.sourceIssues.filter(issue=>!range||!issue.date||inRange(issue.date,range));
 const seen=new Set<string>();
 let cells=0;
 const services=old.services.filter(s=>!range||inRange(s.date,range)).map(s=>{
  const at={date:s.date,label:s.label};
  const serviceKey=key(s)+'|'+s.time;
  if(seen.has(serviceKey))diffs.push({...at,kind:'source-service-duplicate'});
  seen.add(serviceKey);
  const wanted=new Map<string,string>();
  const sourceDuties=new Set<string>();
  for(const d of s.duties){
   const alias=d.duty.toLowerCase();
   if(!Object.hasOwn(duties,alias)){diffs.push({...at,kind:'duty-unknown'});continue;}
   const duty=duties[alias];
   sourceDuties.add(duty);
   const member=ids.get(nameKey(d.name));
   if(!member){diffs.push({...at,kind:'name-unmatched',duty});continue;}
   cells++;
   const first=wanted.get(duty);
   if(first&&first!==member){diffs.push({...at,kind:'duty-alias-conflict',duty});continue;}
   wanted.set(duty,member);
  }
  return {service:s,wanted,sourceDuties};
 });
 return {services,diffs,cells};
}

export function compare(old:OldData,lvz:readonly LvzService[],ids:Map<string,string|null>,duties:Record<string,string>,range:DateRange):{differences:Difference[];services:number;cells:number}{
 const worship=(w:string)=>w.trim().replace(/\s+/g,' ').toLowerCase();
 const {services,diffs,cells}=inspectSource(old,ids,duties,range);
 const target=lvz.filter(s=>inRange(s.date,range));
 const used=new Set<LvzService>();
 for(const {service:s,wanted,sourceDuties} of services){
  const at={date:s.date,label:s.label};
  const available=target.filter(x=>key(x)===key(s)&&!used.has(x));
  const there=available.find(x=>x.time===s.time)??available.find(x=>!services.some(({service:y})=>key(y)===key(x)&&y.time===x.time));
  if(!there)diffs.push({...at,kind:'missing-in-lvz'});
  else{
   used.add(there);
   if(there.time!==s.time)diffs.push({...at,kind:'time'});
   if(worship(there.worship)!==worship(s.worship))diffs.push({...at,kind:'worship'});
  }
  if(!there)continue;
  for(const [duty,member] of wanted){
   const assigned=there.duties[duty];
   if(!assigned)diffs.push({...at,kind:'duty-missing',duty});
   else if(assigned!==member)diffs.push({...at,kind:'duty-different',duty});
  }
  for(const duty of Object.keys(there.duties)){
   if(!sourceDuties.has(duty))diffs.push({...at,kind:'duty-extra',duty});
  }
 }
 for(const s of target)if(!used.has(s))diffs.push({date:s.date,label:s.label,kind:'only-in-lvz'});
 diffs.sort((a,b)=>(a.date+a.label+(a.duty??'')).localeCompare(b.date+b.label+(b.duty??'')));
 return{differences:diffs,services:services.length,cells};
}
