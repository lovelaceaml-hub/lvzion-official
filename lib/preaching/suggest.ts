/**
 * Suggest teams and Cast lots (docs/preaching/README.md, slice 3). Pure and deterministic: rebuilt from the old
 * Preaching Companion rules, not its code. A suggestion is only a proposal on the leader's screen; "Use" opens an
 * ordinary plan for members the leader leads, and the database checks every rule again.
 *
 * Rules: a team needs one continuous shared hour (at least `minutes`); everyone is placed at most once per run;
 * members with fewer sessions this week go first; a three is made only so that nobody is left out; the window is
 * cut to `longest` minutes from its start. Cast lots is the same engine with the order drawn from a seed.
 */
import {addDays,sessionDay,vegasTime24,type Range} from './contract.ts';

export type SuggestMember={id:string;name:string;ranges:Range[]};
export type BusyItem={start:string;end:string;members:string[]};
export type Suggestion={date:string;from:string;to:string;members:string[]};
export type SuggestResult={teams:Suggestion[];left:string[]};
/** `from` is the first day to plan; on that day nothing starts before `notBefore` (HH:MM, Las Vegas), if given. */
export type SuggestInput={week:string;from:string;notBefore?:string;members:SuggestMember[];busy:BusyItem[];seed?:number;minutes?:number;longest?:number};

type Span=[number,number];
const toMin=(t:string)=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
const toTime=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const weekday=(day:string)=>((new Date(day+'T12:00:00Z').getUTCDay()+6)%7)+1;

function merge(spans:Span[]):Span[]{
 const out:Span[]=[];
 for(const s of [...spans].sort((a,b)=>a[0]-b[0])){const last=out[out.length-1];if(last&&s[0]<=last[1])last[1]=Math.max(last[1],s[1]);else out.push([s[0],s[1]]);}
 return out;
}
function subtract(spans:Span[],cut:Span[]):Span[]{
 let out=spans;
 for(const [a,b] of cut)out=out.flatMap(([x,y])=>b<=x||a>=y?[[x,y] as Span]:[...(a>x?[[x,a] as Span]:[]),...(b<y?[[b,y] as Span]:[])]);
 return out;
}
function intersect(a:Span[],b:Span[]):Span[]{
 const out:Span[]=[];
 for(const [x,y] of a)for(const [p,q] of b){const s=Math.max(x,p),e=Math.min(y,q);if(e>s)out.push([s,e]);}
 return merge(out);
}
/** A small seeded generator so a draw can be repeated in tests; the screen passes a fresh random seed. */
function random(seed:number){let t=seed>>>0;return ()=>{t=(t+0x6d2b79f5)>>>0;let r=Math.imul(t^(t>>>15),1|t);r^=r+Math.imul(r^(r>>>7),61|r);return ((r^(r>>>14))>>>0)/4294967296;};}
function shuffle<T>(list:T[],next:()=>number):T[]{const out=[...list];for(let i=out.length-1;i>0;i--){const j=Math.floor(next()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}

export function suggestTeams(input:SuggestInput):SuggestResult{
 const minutes=input.minutes??60,longest=Math.max(input.longest??120,minutes);
 const days=Array.from({length:7},(_,i)=>addDays(input.week,i)).filter(d=>d>=input.from);
 const ids=new Set(input.members.map(m=>m.id));
 const used=new Map<string,number>();
 // Fairness counts only sessions in the week being planned.
 const end=addDays(input.week,7);
 for(const b of input.busy){const d=sessionDay(b);if(d<input.week||d>=end)continue;for(const m of b.members)if(ids.has(m))used.set(m,(used.get(m)??0)+1);}
 // Free time per member per day: their ranges for that day, less any session they are already in.
 const free=new Map<string,Map<string,Span[]>>();
 for(const m of input.members){
  const byDay=new Map<string,Span[]>();
  for(const day of days){
   const spans=merge(m.ranges.filter(r=>r.kind==='weekly'?r.weekday===weekday(day):r.date===day).map(r=>[toMin(r.from),toMin(r.to)] as Span));
   const cut=input.busy.filter(b=>b.members.includes(m.id)&&sessionDay(b)===day).map(b=>[toMin(vegasTime24(b.start)),toMin(vegasTime24(b.end))||1440] as Span);
   if(day===input.from&&input.notBefore)cut.push([0,Math.ceil(toMin(input.notBefore)/5)*5]);
   const left=subtract(spans,cut).filter(([a,b])=>b-a>=minutes);
   if(left.length)byDay.set(day,left);
  }
  free.set(m.id,byDay);
 }
 const total=(id:string)=>[...(free.get(id)?.values()??[])].flat().reduce((n,[a,b])=>n+b-a,0);
 const shared=(a:string,b:string)=>{
  for(const day of days){
   const both=intersect(free.get(a)?.get(day)??[],free.get(b)?.get(day)??[]).filter(([x,y])=>y-x>=minutes);
   if(both.length)return {day,span:both.sort((p,q)=>(q[1]-q[0])-(p[1]-p[0])||p[0]-q[0])[0]};
  }
  return null;
 };
 const next=input.seed===undefined?null:random(input.seed);
 const fair=(list:SuggestMember[])=>[...list].sort((a,b)=>(used.get(a.id)??0)-(used.get(b.id)??0)||total(a.id)-total(b.id)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 const order=next?shuffle(input.members,next):fair(input.members);
 const open=new Set(order.map(m=>m.id));
 const teams:{day:string;span:Span;members:string[]}[]=[];
 for(const m of order){
  if(!open.has(m.id))continue;
  const others=order.filter(o=>o.id!==m.id&&open.has(o.id));
  let best:{id:string;day:string;span:Span}|null=null;
  for(const o of next?others:fair(others)){
   const found=shared(m.id,o.id);
   if(!found)continue;
   // In a draw the first member who fits wins; otherwise the earliest day, then the less-used partner (already sorted).
   if(next){best={id:o.id,...found};break;}
   if(!best||found.day<best.day)best={id:o.id,...found};
  }
  if(!best)continue;
  open.delete(m.id);open.delete(best.id);
  // Keep the whole shared window until threes are made; it is cut to `longest` at the end.
  teams.push({day:best.day,span:best.span,members:[m.id,best.id]});
 }
 // A three only so that nobody is left out.
 for(const m of order){
  if(!open.has(m.id))continue;
  for(const t of teams){
   if(t.members.length>=3)continue;
   const fit=intersect(free.get(m.id)?.get(t.day)??[],[t.span]).filter(([x,y])=>y-x>=minutes)[0];
   if(!fit)continue;
   t.span=fit;t.members.push(m.id);open.delete(m.id);break;
  }
 }
 return {
  teams:teams.sort((a,b)=>a.day.localeCompare(b.day)||a.span[0]-b.span[0]).map(t=>({date:t.day,from:toTime(t.span[0]),to:toTime(Math.min(t.span[1],t.span[0]+longest)),members:t.members})),
  left:order.filter(m=>open.has(m.id)).map(m=>m.id),
 };
}
