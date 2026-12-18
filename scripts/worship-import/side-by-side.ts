// The side by side check before the Worship Duty switch (thread A1; C1 asks for a full month with no known
// differences). Compares the duty app's schedule (from its backup, names matched by the import's name map) with
// lvz.app's services. Pure; the report carries dates, labels and duty ids only, never names.
import {nameKey} from '../../lib/worship-duty/sheet-paste.ts';
import type {OldData} from './import-plan.ts';

export type LvzService={date:string;time:string;label:string;worship:string;duties:Record<string,string>};
export type Difference={date:string;label:string;kind:'missing-in-lvz'|'only-in-lvz'|'time'|'worship'|'duty-missing'|'duty-extra'|'duty-different'|'duty-unknown'|'name-unmatched';duty?:string};

/** duties: duty label (or old name) -> duty id, from the catalog's names. */
export function compare(old:OldData,lvz:readonly LvzService[],ids:Map<string,string|null>,duties:Record<string,string>,range:{from:string;to:string}):{differences:Difference[];services:number;cells:number}{
 const dutyId=(label:string)=>duties[label.toLowerCase()]??null;
 const key=(s:{date:string;label:string})=>s.date+'|'+s.label;
 // Services sharing a date and label are kept apart: each old service takes the one at its own time (else the first),
 // and every lvz.app service left over is reported.
 const mine=new Map<string,LvzService[]>();for(const s of lvz)mine.set(key(s),[...(mine.get(key(s))??[]),s]);
 const diffs:Difference[]=[],used=new Set<LvzService>();let cells=0;
 const inRange=old.services.filter(s=>s.date>=range.from&&s.date<=range.to);
 for(const s of inRange){
  const left=(mine.get(key(s))??[]).filter(x=>!used.has(x));
  const there=left.find(x=>x.time===s.time)??left[0];
  if(there)used.add(there);
  if(!there){diffs.push({date:s.date,label:s.label,kind:'missing-in-lvz'});continue;}
  if(there.time!==s.time)diffs.push({date:s.date,label:s.label,kind:'time'});
  // The kind of worship decides which duties apply (Prayer of Thanks, choir), so it must match too.
  const worship=(w:string)=>w.trim().replace(/\s+/g,' ').toLowerCase();
  if(worship(there.worship)!==worship(s.worship))diffs.push({date:s.date,label:s.label,kind:'worship'});
  const want=new Map<string,string|null>();
  for(const d of s.duties){
   const id=dutyId(d.duty);
   if(!id){diffs.push({date:s.date,label:s.label,kind:'duty-unknown'});continue;}
   const member=ids.get(nameKey(d.name));
   if(member===undefined||member===null){diffs.push({date:s.date,label:s.label,kind:'name-unmatched',duty:id});continue;}
   want.set(id,member);
  }
  for(const [id,member] of want){cells++;const has=there.duties[id];if(!has)diffs.push({date:s.date,label:s.label,kind:'duty-missing',duty:id});else if(has!==member)diffs.push({date:s.date,label:s.label,kind:'duty-different',duty:id});}
  for(const id of Object.keys(there.duties))if(!want.has(id)&&!s.duties.some(d=>dutyId(d.duty)===id))diffs.push({date:s.date,label:s.label,kind:'duty-extra',duty:id});
 }
 for(const s of lvz)if(s.date>=range.from&&s.date<=range.to&&!used.has(s))diffs.push({date:s.date,label:s.label,kind:'only-in-lvz'});
 diffs.sort((a,b)=>(a.date+a.label+(a.duty??'')).localeCompare(b.date+b.label+(b.duty??'')));
 return{differences:diffs,services:inRange.length,cells};
}
