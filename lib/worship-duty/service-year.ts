import {addDays} from './board-contract.ts';
import {PERIODS} from './domain.ts';
import {vegasDate} from './service-time.ts';
import {validators} from './validate.ts';

const {fail,instant,list,object,oneOf,trimmed,uuid}=validators('The church calendar could not be verified.');

export function serviceYearRange(year:string){
 const start=year+'-01-01',end=year+'-12-31';
 // A service may cross midnight. Include both neighboring days for overlap checks.
 return {start,end,from:addDays(start,-1),to:addDays(end,1)};
}

export function readServiceYear(raw:unknown,year:string){
 const {start,end,from,to}=serviceYearRange(year);
 const ids=new Set<string>();
 const records=list(object(raw).services,10000).map(value=>{
  const s=object(value),id=uuid(s.id),startsAt=instant(s.startsAt),endsAt=instant(s.endsAt);
  const date=vegasDate(startsAt),begins=Date.parse(startsAt),ends=Date.parse(endsAt);
  if(ids.has(id)||date!==s.date||date<from||date>to||ends<=begins)fail();
  ids.add(id);
  return {id,date,startsAt,endsAt,begins,ends,kind:trimmed(s.kind,80),period:oneOf(s.label,PERIODS),
   place:trimmed(s.place,80),cancelled:oneOf(s.status,['scheduled','cancelled'])==='cancelled',
   linked:s.worshipServiceId===null?false:Boolean(uuid(s.worshipServiceId))};
 }).sort((a,b)=>a.begins-b.begins);
 const overlaps=new Set<string>();
 const latestByPlace=new Map<string,(typeof records)[number]>();
 for(const service of records){
  if(service.cancelled)continue;
  const place=service.place.toLowerCase();
  const previous=latestByPlace.get(place);
  if(previous&&previous.ends>service.begins){
   overlaps.add(previous.id);
   overlaps.add(service.id);
  }
  if(!previous||service.ends>previous.ends)latestByPlace.set(place,service);
 }
 return records.filter(s=>s.date>=start&&s.date<=end).map(s=>({...s,overlap:overlaps.has(s.id)}));
}
