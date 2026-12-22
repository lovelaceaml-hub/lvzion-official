// Little's planning in Worship Duty (thread A1 Slice 5, wd-p07, sl-s03). Shapes what Little reads so it fits one
// answer, checks a proposed month draft against what the leader can see before it is offered, and points out a
// song sung in the last 10 days with a few less recent songs from the same category. Nothing here saves; the
// member's Yes runs the module's own command and PostgreSQL checks everything again.
import {findSongs,parseSongBook,daysBetween,type BookSong,type SongBook} from '../worship-duty/song-contract.ts';
import {parsePlan,type PlanData} from '../worship-duty/plan-contract.ts';
import type {ProgramItem} from '../worship-duty/api-contract.ts';

/** sl-s03: a song sung this many days ago or less is a repeat. */
export const REPEAT_DAYS=10;
/** Alternatives come from songs not sung for at least this many days (the yellow circle's limit). */
export const RESTED_DAYS=31;
export type Repeat={songId:string;code:string;title:string;last:string;days:number;alternatives:{id:string;code:string;title:string;last:string|null}[]};
export type PlanChange={serviceId:string;dutyId:string;memberId:string|null;expectedVersion:number};
export type Drafted={kind:string;area:string;label:string;[field:string]:unknown};

const book=(raw:unknown):SongBook|null=>{try{return parseSongBook(raw);}catch{return null;}};
const line=(s:BookSong)=>({id:s.id,code:s.code,title:s.title,category:s.category,times:s.times,last:s.last});

/** The song book in a size Little can read: recent songs, matches for the question, and rested songs. */
export function songsForLittle(raw:unknown,query:string|undefined,today:string){
 const b=book(raw);if(!b)return null;
 const active=b.songs.filter(s=>s.active);
 const recent=active.filter(s=>s.last&&daysBetween(s.last,today)<=RESTED_DAYS).sort((x,y)=>(y.last??'').localeCompare(x.last??''));
 const q=(query??'').trim();
 const byCategory=q?active.filter(s=>(s.category??'').toLowerCase()===q.toLowerCase()):[];
 const matches=q?(byCategory.length?byCategory:findSongs(active,q)).slice(0,60):[];
 const rested=active.filter(s=>!s.last||daysBetween(s.last,today)>RESTED_DAYS).sort((x,y)=>(x.last??'').localeCompare(y.last??'')||x.code.localeCompare(y.code,undefined,{numeric:true}));
 return{canEdit:b.canEdit,songCount:active.length,categories:[...new Set(active.map(s=>s.category).filter(Boolean))],
  note:`last is the date a song was last sung (America/Los_Angeles). A song sung within ${REPEAT_DAYS} days is a repeat: avoid it and say so. Use the id of a song in a song plan.`,
  sungRecently:recent.slice(0,60).map(line),...(q?{query:q,matches:matches.map(line)}:{}),
  restedSuggestions:rested.slice(0,25).map(line)};
}

export function songDetails(items:readonly ProgramItem[],raw:unknown):Drafted[]|null{
 if(!items.length)return [{kind:'song',area:'worship-duty',label:'Clear the song list'}];
 const byId=new Map(book(raw)?.songs.map(song=>[song.id,song]));
 return items.every(item=>byId.has(item.songId))?items.map(item=>{
  const song=byId.get(item.songId)!;
  return {kind:'song',area:'worship-duty',label:`${item.section} ${item.position}: ${song.code} ${song.title}`};
 }):null;
}

/** Songs in a plan that were sung in the last 10 days, each with up to three rested songs of the same category. */
export function repeatedSongs(items:readonly ProgramItem[],raw:unknown,today:string):Repeat[]{
 const b=book(raw);if(!b)return[];
 const byId=new Map(b.songs.map(s=>[s.id,s])),chosen=new Set(items.map(i=>i.songId)),out:Repeat[]=[];
 for(const id of [...new Set(items.map(i=>i.songId))]){
  const s=byId.get(id);
  if(!s?.last)continue;
  const days=daysBetween(s.last,today);
  if(days<0||days>REPEAT_DAYS)continue;
  const alternatives=b.songs.filter(x=>x.active&&!chosen.has(x.id)&&x.category===s.category&&(!x.last||daysBetween(x.last,today)>RESTED_DAYS))
   .sort((x,y)=>(x.last??'').localeCompare(y.last??'')||x.code.localeCompare(y.code,undefined,{numeric:true})).slice(0,3)
   .map(x=>({id:x.id,code:x.code,title:x.title,last:x.last}));
  out.push({songId:s.id,code:s.code,title:s.title,last:s.last,days,alternatives});
 }
 return out;
}
export const repeatWords=(r:Repeat)=>`${r.code} ${r.title} was sung ${r.days===0?'today':r.days===1?'yesterday':`${r.days} days ago`}`+
 (r.alternatives.length?`; less recent in the same category: ${r.alternatives.map(a=>`${a.code} ${a.title}`).join(', ')}`:'');

/** One department's plan in a size Little can read: this month's services and the people who take its duties. */
export function planForLittle(raw:unknown){
 let p:PlanData;try{p=parsePlan(raw);}catch{return null;}
 const names=new Map(p.roster.map(m=>[m.memberId,m.name]));
 return{department:p.department,from:p.from,to:p.to,
  note:'To draft, propose one batch: {"op":"batch","changes":[{"serviceId","dutyId","memberId","expectedVersion":the service version}]}, at most 40 changes. Only members whose duties include that duty, who are active and not unavailable for that service. memberId null clears a duty.',
  duties:p.duties.filter(d=>d.active).map(d=>({id:d.id,label:d.label})),
  people:p.roster.filter(m=>m.active).map(m=>({memberId:m.memberId,name:m.name,duties:m.duties,manualOnly:m.manualOnly,weeklyAway:m.weeklyAway,unavailableServices:m.unavailable})),
  services:p.services.filter(s=>s.inRange).map(s=>({id:s.id,date:s.date,startsAt:s.startsAt,worship:s.worship,period:s.period,status:s.status,version:s.version,
   duties:s.applies.filter(d=>!s.heldDutyIds?.includes(d)),serving:s.applies.map(dutyId=>({dutyId,name:s.heldDutyIds?.includes(dutyId)?'Assigned member':s.assignments[dutyId]?names.get(s.assignments[dutyId])??'someone from another department':null}))}))};
}

const when=(iso:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(iso));
/** A month draft is offered only when every change fits what this leader read for the department. */
export function planCheck(changes:readonly PlanChange[],raw:unknown,now=new Date()):{error:string}|{changes:Drafted[]}{
 let p:PlanData;try{p=parsePlan(raw);}catch{return{error:'Read worship-planning for that department and month first.'};}
 const duties=new Map(p.duties.map(d=>[d.id,d.label])),people=new Map(p.roster.map(m=>[m.memberId,m]));
 const out:Drafted[]=[];
 for(const c of changes){
  const s=p.services.find(x=>x.id===c.serviceId&&x.inRange);
  if(!s)return{error:'One change is for a service outside the month you read. Read that month first.'};
  if(Date.parse(s.startsAt)<=now.getTime())return{error:'One change is for a service that has started.'};
  if(!duties.has(c.dutyId)||!s.applies.includes(c.dutyId))return{error:'One change is for a duty this department does not have at that service.'};
  if(s.heldDutyIds?.includes(c.dutyId))return{error:'One duty is already assigned and its match is pending.'};
  if(c.expectedVersion!==s.version)return{error:'Use each service\'s version from what you read.'};
  if(c.memberId!==null){
   const m=people.get(c.memberId);
   if(!m||!m.active)return{error:'One person is not in this department\'s list.'};
   if(!m.duties.includes(c.dutyId))return{error:`${m.name} does not take ${duties.get(c.dutyId)} yet.`};
   if(m.unavailable.includes(s.id))return{error:`${m.name} is away for one of those services.`};
  }
  const who=c.memberId?people.get(c.memberId)!.name:'no one';
  out.push({kind:'assign',area:'worship-planning',label:`${duties.get(c.dutyId)}, ${when(s.startsAt)}: ${who}`,serviceId:s.id,dutyId:c.dutyId,memberId:c.memberId});
 }
 return{changes:out};
}
