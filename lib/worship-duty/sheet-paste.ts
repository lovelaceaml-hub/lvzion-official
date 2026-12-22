// Drafting a month from a pasted sheet (thread A1 Slice 5, wd-f41 and wd-p07). The duty app read its Google
// Sheet every 10 minutes; here a leader pastes the cells (from the sheet or an xlsx file) into Manage, sees
// exactly what would change for their department, and saves it like Fill, through worship_batch, which checks
// every rule again. The rows are the duty app's sheet layout (functions/sheet-lib.js): Date, Service, Worship,
// Time, Duty, Member, with dates like "Sat, May 02" and no year. Pure: no network, nothing stored.
import type {Catalog} from './board-contract.ts';
import type {PlanData} from './plan-contract.ts';

export type SheetCell={row:number;date:string;label:string;worship:string;duty:string;member:string};
export type PasteProblem={row:number;text:string;reason:string};
export type PasteProposal={serviceId:string;duty:string;key:string;name:string;replaces:string|null};
export type PasteResult={proposals:PasteProposal[];same:number;otherDepartments:number;problems:PasteProblem[];warnings:string[]};
export const PASTE_MAX=60_000;

/** Tab-separated (copied cells) or comma-separated text, quoted fields and line breaks included. */
export function parseTable(text:string):string[][]{
 const s=String(text??'').slice(0,PASTE_MAX),sep=s.includes('\t')?'\t':',';
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}
  else if(c==='"'&&field==='')quoted=true;
  else if(c===sep){row.push(field);field='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(field);field='';rows.push(row);row=[];}
  else field+=c;
 }
 if(field!==''||row.length){row.push(field);rows.push(row);}
 return rows.filter(r=>r.some(x=>x.trim()));
}

const MONTHS:Record<string,number>={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
const DAYS:Record<string,number>={sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
const WEEKDAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const pad=(n:number)=>String(n).padStart(2,'0');
const real=(y:number,m:number,d:number)=>{const t=new Date(Date.UTC(y,m,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m&&t.getUTCDate()===d;};

/** "Sat, May 02", "Sat May 02", "May 02" or "2027-05-02". */
export function sheetDate(raw:string):{year:number|null;month:number;day:number;weekday:number|null}|null{
 let s=String(raw??'').trim(),word='';
 const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(iso){const y=+iso[1],m=+iso[2]-1,d=+iso[3];return real(y,m,d)?{year:y,month:m,day:d,weekday:null}:null;}
 const comma=s.match(/^([a-z]+),\s*(.*)$/i);if(comma){word=comma[1];s=comma[2];}
 const parts=s.split(/\s+/);
 if(parts.length===3&&MONTHS[parts[1].slice(0,3).toLowerCase()]!==undefined){word=parts[0];s=parts.slice(1).join(' ');}
 const m=s.match(/^([A-Za-z]+)\s+(\d{1,2})$/);if(!m)return null;
 const month=MONTHS[m[1].slice(0,3).toLowerCase()],day=+m[2];
 if(month===undefined||!real(2000,month,day))return null;
 const weekday=word?DAYS[word.slice(0,3).toLowerCase()]??null:null;
 return{year:null,month,day,weekday};
}
/** Sabbath Day services are on Saturdays and Third Day services on Tuesdays. */
export const worshipWeekday=(w:string)=>/^sabbath/i.test(w.trim())?6:/^third day/i.test(w.trim())?2:null;
/** The year of a date with none: last year, this year or next; the weekday decides, else the closest. */
export function inferYear(month:number,day:number,today:string,weekday:number|null):string|null{
 const y0=+today.slice(0,4),now=Date.parse(today+'T12:00:00Z');let best:string|null=null,gap=Infinity;
 for(const y of [y0-1,y0,y0+1]){
  if(!real(y,month,day))continue;
  const t=Date.UTC(y,month,day,12);
  if(weekday!==null&&new Date(t).getUTCDay()!==weekday)continue;
  if(Math.abs(t-now)<gap){gap=Math.abs(t-now);best=`${y}-${pad(month+1)}-${pad(day)}`;}
 }
 return best;
}

/** Rows (header first) to one cell per duty. A blank Member is skipped: pasting never clears a duty. */
export function sheetCells(rows:string[][],today:string):{cells:SheetCell[];warnings:string[]}{
 const warnings:string[]=[];
 if(!rows.length)return{cells:[],warnings:['Paste the rows with their header line (Date, Service, Duty, Member).']};
 const head=rows[0].map(h=>h.trim().toLowerCase());
 const col=(n:string)=>head.indexOf(n);
 for(const n of ['date','service','worship','duty','member'])if(col(n)!==head.lastIndexOf(n))return{cells:[],warnings:[`The ${n} column appears twice. Keep only one.`]};
 const iDate=col('date'),iService=col('service'),iWorship=col('worship'),iDuty=col('duty'),iMember=col('member');
 if(iDate<0||iService<0||iDuty<0||iMember<0)return{cells:[],warnings:['The header line needs Date, Service, Duty and Member.']};
 const cells:SheetCell[]=[],skipped=new Set<string>();
 for(let r=1;r<rows.length;r++){
  const cell=(i:number)=>i>=0?String(rows[r][i]??'').replace(/[\x00-\x1f\x7f]+/g,' ').replace(/\s+/g,' ').trim():'';
  const raw=cell(iDate),label=cell(iService),duty=cell(iDuty),member=cell(iMember).slice(0,80),worship=cell(iWorship);
  if(!raw||!label||!duty||!member||duty==='Choir Song')continue;
  const d=sheetDate(raw);
  if(!d){if(!skipped.has(raw)){skipped.add(raw);warnings.push(`"${raw}" is not a date this tool reads.`);}continue;}
  const fixed=worshipWeekday(worship);
  if(d.weekday!==null&&fixed!==null&&d.weekday!==fixed){if(!skipped.has(raw)){skipped.add(raw);warnings.push(`Rows for "${raw}" were skipped: ${worship} is on a ${WEEKDAY[fixed]}.`);}continue;}
  const date=d.year!==null?`${d.year}-${pad(d.month+1)}-${pad(d.day)}`:inferYear(d.month,d.day,today,d.weekday??fixed);
  if(!date){if(!skipped.has(raw)){skipped.add(raw);warnings.push(`Rows for "${raw}" were skipped: no year fits that weekday.`);}continue;}
  cells.push({row:r+1,date,label,worship,duty,member});
 }
 return{cells,warnings};
}

/** Names compared without case, extra spaces or accents. Letters of every script count (Korean, Spanish, and so on). */
export const nameKey=(s:string)=>s.normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
/** One member for a name, or why not: unknown, or two people share it. */
export function matchName<T extends {name:string}>(people:readonly T[],name:string):{person:T}|{reason:'unknown'|'shared'}{
 const k=nameKey(name);if(!k)return{reason:'unknown'};
 const hits=people.filter(p=>nameKey(p.name)===k);
 return hits.length===1?{person:hits[0]}:{reason:hits.length?'shared':'unknown'};
}

/** What the pasted cells would change in this department's plan, and every row that cannot be used. */
export function matchPaste(cells:readonly SheetCell[],plan:PlanData,catalog:Catalog,now=Date.now()):PasteResult{
 const result:PasteResult={proposals:[],same:0,otherDepartments:0,problems:[],warnings:[]};
 const dutyIds=new Set(plan.duties.map(d=>d.id)),allIds=new Map<string,string>();
 for(const dep of catalog.departments)for(const d of dep.duties)allIds.set(d.label.toLowerCase(),d.id);
 for(const [n,id] of Object.entries(catalog.names))allIds.set(n.toLowerCase(),id);
 const names=new Map(plan.roster.map(m=>[m.memberId,m.name])),taken=new Set<string>();
 const problem=(c:SheetCell,reason:string)=>result.problems.push({row:c.row,text:`${c.date} ${c.label}, ${c.duty}: ${c.member}`,reason});
 for(const c of cells){
  const duty=allIds.get(c.duty.toLowerCase());
  if(!duty){problem(c,'No duty has this name.');continue;}
  if(!dutyIds.has(duty)){result.otherDepartments++;continue;}
  const options=plan.services.filter(s=>s.inRange&&s.date===c.date&&s.period.toLowerCase()===c.label.toLowerCase());
  const service=options.length>1&&c.worship?options.find(s=>s.worship.toLowerCase()===c.worship.toLowerCase()):options.length===1?options[0]:undefined;
  if(!service){problem(c,options.length?'Two services match; add the Worship column.':'No such service this month.');continue;}
  if(Date.parse(service.startsAt)<=now){problem(c,'This service has started.');continue;}
  if(!service.applies.includes(duty)){problem(c,'This service has no such duty.');continue;}
  if(service.heldDutyIds?.includes(duty)){problem(c,'Match pending. The existing assignment stays.');continue;}
  const who=matchName(plan.roster,c.member);
  if('reason' in who){problem(c,who.reason==='shared'?'Two people in this department have this name.':'No one in this department has this name.');continue;}
  const m=who.person;
  if(!m.active){problem(c,`${m.name} cannot use Worship Duty right now.`);continue;}
  if(!m.duties.includes(duty)){problem(c,`${m.name} does not take this duty yet (People).`);continue;}
  const key=service.id+':'+duty;
  if(taken.has(key)){problem(c,'This duty appears twice; the first row is kept.');continue;}
  taken.add(key);
  const now_=service.assignments[duty]??null;
  if(now_===m.memberId){result.same++;continue;}
  result.proposals.push({serviceId:service.id,duty,key:m.memberId,name:m.name,replaces:now_?names.get(now_)??'Someone':null});
 }
 return result;
}
