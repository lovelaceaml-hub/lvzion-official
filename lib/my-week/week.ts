/**
 * My Week: one member's duties, room bookings, hosting turns and other activities for seven days.
 * Pure merging of what each app's own endpoint already returned for this member; nothing here reads or
 * widens access. All days and times are Las Vegas time.
 */
import {localTime,vegasInstant} from '../las-vegas-time.ts';
import type {MemberActivity} from '../member-experience.ts';
import {dutyLabel} from '../worship-duty/domain.ts';
import type {Duty} from '../worship-duty/domain.ts';
import type {Workspace} from '../worship-duty/api-contract.ts';
import type {CoverWeek,OpenDuty,Reason} from '../worship-duty/cover-contract.ts';

/**
 * Anthony's recommended choices (December 2026), each easy to change:
 * 1. Where it lives: the Home Week view and the My Week tab both render components/my-week.tsx; no tab was added.
 * 2. "I can't make it" also offers the duty for cover: set this to false to tell only the leader.
 * 3. Open duties show only to trained people: app_private.worship_can_cover in the My Week migration.
 */
export const OFFER_FOR_COVER_WHEN_ASKING_OFF=true;

export type PrayerOccurrence={id:string;date:string;startsAt:string;endsAt:string;kind:string;isMine:boolean;hostConfirmed:boolean};
export type PrayerRequest={id:string;occurrenceId:string;kind:string;status:string;isMine:boolean};
export type PrayerWeek={version:number;hosting:PrayerOccurrence[];requests:PrayerRequest[]};
export const PRAYER_TEAMS=['brothers','sisters'] as const;
export type PrayerTeam=typeof PRAYER_TEAMS[number];
export const prayerTeamName=(team:PrayerTeam)=>team==='brothers'?'Brothers':'Sisters';
export type TeamPrayerWeek=PrayerWeek&{team:PrayerTeam};
export function parsePrayerWeek(raw:unknown,expectedTeam?:PrayerTeam):PrayerWeek{
 const o=raw as {team?:unknown;version:number;occurrences?:PrayerWeek['hosting'];ownHosting?:PrayerWeek['hosting'];requests?:PrayerWeek['requests']};
 if(!Number.isSafeInteger(o?.version)||!Array.isArray(o.occurrences))throw new Error('Invalid prayer week');
 if(expectedTeam&&o.team!==expectedTeam)throw new Error('Morning Prayer returned a different team');
 const mine=[...o.occurrences,...(o.ownHosting??[])].filter(x=>x.isMine);
 return {version:o.version,hosting:[...new Map(mine.map(x=>[x.id,x])).values()],requests:o.requests??[]};
}

export function prayerCommandScope(teamsEnabled:boolean,team:PrayerTeam|undefined,week:PrayerWeek|null){
 return teamsEnabled!==Boolean(team)||!week?null:{
  url:'/api/morning-prayer/command'+(team?'?team='+team:''),
  expectedVersion:week.version,
 };
}
export type Kind='duty'|'room'|'prayer'|'other';
export type WeekItem={
 key:string;kind:Kind;source:string;day:string;start:string;end:string;title:string;meta:string;href?:string;
 /** Whole day: start and end are 00:00. */
 allDay?:boolean;
 duty?:{serviceId:string;dutyId:Duty;version:number;asked?:{requestId:string;reason:Reason|null;coverOpen:boolean}};
 prayer?:{occurrenceId:string;confirmed:boolean;requestId?:string;team?:PrayerTeam};
};
export const WORSHIP_ROUTE='/modules/worship-duty',ROOMS_ROUTE='/modules/study-rooms',PRAYER_ROUTE='/modules/work-mission-prayer';
const ROOM_PREFIX='Study Room Reservation · ';
export const plural=(n:number,one:string,many:string)=>n+' '+(n===1?one:many);
/** "7:30 PM to 9:00 PM", or "All day". */
export const span=(i:{start:string;end:string;allDay?:boolean})=>i.allDay?'All day':clock(i.start)+' to '+clock(i.end);
export const clock=(time:string)=>{const [h,m]=time.split(':').map(Number);return ((h+11)%12+1)+':'+String(m).padStart(2,'0')+(h>=12?' PM':' AM');};
const vegas=(iso:string)=>{const t=localTime(Date.parse(iso));return{day:t.slice(0,10),time:t.slice(11,16)};};

export function buildWeek({days,activities,modules,worship,cover,prayer,prayerTeams}:{
 days:readonly string[];activities:readonly MemberActivity[];modules:readonly {id:string;name:string;route?:string}[];
 worship?:Workspace|null;cover?:CoverWeek|null;prayer?:PrayerWeek|null;prayerTeams?:readonly TeamPrayerWeek[];
}):WeekItem[]{
 const items:WeekItem[]=[],inWeek=(day:string)=>days.includes(day);
 for(const a of activities){
  const app=modules.find(m=>m.id===a.moduleId);
  if(!inWeek(a.date)||(worship&&app?.route===WORSHIP_ROUTE)||(prayerTeams&&app?.route===PRAYER_ROUTE))continue; // the duty itself, with its actions, comes from Worship Duty below
  const kind:Kind=app?.route===ROOMS_ROUTE?'room':app?.route===WORSHIP_ROUTE?'duty':'other';
  const title=kind==='room'&&a.title.startsWith(ROOM_PREFIX)?a.title.slice(ROOM_PREFIX.length):a.title;
  items.push({key:'activity-'+a.id,kind,source:app?.name??'Activity',day:a.date,start:a.startTime,end:a.endTime,title,
   meta:[a.context,a.location!==title?a.location:''].filter(Boolean).join(' · '),...(app?.route?{href:app.route}:{}),...(a.allDay?{allDay:true}:{})});
 }
 for(const s of worship?.services??[]){
  const at=vegas(s.startsAt);if(s.status!=='published'||!inWeek(at.day))continue;
  for(const a of s.assignments.filter(a=>a.isMine)){
   const request=worship!.requests.find(r=>r.isMine&&r.status==='pending'&&!r.stale&&r.serviceId===s.id&&r.dutyId===a.dutyId);
   const note=request&&cover?.asked.find(n=>n.requestId===request.id);
   items.push({key:'duty-'+s.id+'-'+a.dutyId,kind:'duty',source:'Worship Duty',day:at.day,start:at.time,end:vegas(s.endsAt).time,
    title:dutyLabel(a.dutyId),meta:s.worship+' · '+s.period,href:WORSHIP_ROUTE+'?goto=soon&service='+s.id,
    duty:{serviceId:s.id,dutyId:a.dutyId,version:s.version,...(request?{asked:{requestId:request.id,reason:note?.reason??null,coverOpen:note?.coverOpen??false}}:{})}});
  }
 }
 const prayerWeeks:readonly (PrayerWeek&{team?:PrayerTeam})[]=prayerTeams??(prayer?[prayer]:[]);
 for(const week of prayerWeeks){
  const team=week.team;
  for(const o of week.hosting){
   if(o.kind!=='gathering'||!o.isMine||!inWeek(o.date))continue;
   const request=week.requests.find(r=>r.isMine&&r.kind==='change'&&r.status==='pending'&&r.occurrenceId===o.id);
   items.push({key:'prayer-'+(team?team+'-':'')+o.id,kind:'prayer',source:'Morning Prayer',day:o.date,start:vegas(o.startsAt).time,end:vegas(o.endsAt).time,
    title:'Host morning prayer',meta:team?prayerTeamName(team):'Las Vegas Work Mission',href:PRAYER_ROUTE+(team?'?team='+team:''),
    prayer:{occurrenceId:o.id,confirmed:o.hostConfirmed,...(team?{team}:{}),...(request?{requestId:request.id}:{})}});
  }
 }
 return items.sort((a,b)=>(a.day+a.start+a.title).localeCompare(b.day+b.start+b.title));
}

/** "3 duties, 2 room bookings, 1 morning prayer. Las Vegas time." */
export function weekSummary(items:readonly WeekItem[]):string{
 const count=(kind:Kind)=>items.filter(i=>i.kind===kind).length;
 const parts=[[count('duty'),'duty','duties'],[count('room'),'room booking','room bookings'],[count('prayer'),'morning prayer','morning prayers'],[count('other'),'other activity','other activities']] as const;
 const said=parts.filter(p=>p[0]).map(p=>plural(p[0],p[1],p[2]));
 return (said.length?said.join(', '):'Nothing is scheduled for you')+'. Las Vegas time.';
}
/** Has it ended? An end at or before its start runs past midnight, so it has not ended on its own day. */
export const isOver=(i:WeekItem,today:string,now:string)=>i.day<today||(i.day===today&&i.end>i.start&&i.end<=now);
export const hasStarted=(i:WeekItem,today:string,now:string)=>i.day<today||(i.day===today&&i.start<=now);
/** The next thing that is still mine to do; duties I asked off are skipped. */
export const nextItem=(items:readonly WeekItem[],today:string,now:string)=>items.find(i=>!isOver(i,today,now)&&!i.duty?.asked&&!i.prayer?.requestId);

export type OpenItem=OpenDuty&{key:string;day:string;start:string;title:string;meta:string;href:string};
export function openItems(cover:CoverWeek|null|undefined):OpenItem[]{
 return (cover?.open??[]).map(o=>{const at=vegas(o.startsAt);return{...o,key:o.serviceId+'-'+o.dutyId,day:at.day,start:at.time,title:dutyLabel(o.dutyId),meta:o.worship+' · '+o.period,href:WORSHIP_ROUTE+'?goto=soon&service='+o.serviceId};});
}
/** A duty today that still needs someone leads the page until this member offers. */
export const urgentOpen=(open:readonly OpenItem[],today:string)=>open.find(o=>o.day===today&&!o.offered);

const escapeText=(s:string)=>s.replace(/[,;\\]/g,c=>'\\'+c).replace(/\r?\n/g,'\\n');
/** RFC 5545 lines are at most 75 bytes; longer ones continue on a line that starts with a space. */
function fold(line:string):string{
 const out:string[]=[];let part='',size=0;
 for(const ch of line){const n=new TextEncoder().encode(ch).length;if(size+n>74){out.push(part);part=' ';size=1;}part+=ch;size+=n;}
 return [...out,part].join('\r\n');
}
const stamp=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
/** A calendar file of the shown week. The ids are stable, so adding a week again updates it in most calendars. */
export function calendarFile(items:readonly WeekItem[],made=Date.now()):string{
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LV Zion//My Week//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
 for(const i of items){
  if(i.allDay){
   const date=i.day.replace(/-/g,''),next=new Date(Date.parse(i.day+'T12:00:00Z')+86400000).toISOString().slice(0,10).replace(/-/g,'');
   lines.push('BEGIN:VEVENT','UID:'+i.key+'@lvz.app','DTSTAMP:'+stamp(made),'DTSTART;VALUE=DATE:'+date,'DTEND;VALUE=DATE:'+next,
    'SUMMARY:'+escapeText(i.title),'DESCRIPTION:'+escapeText([i.source,i.meta].filter(Boolean).join(': ')),'END:VEVENT');
   continue;
  }
  let from:number,to:number;
  try{from=Date.parse(vegasInstant(i.day,i.start));to=Date.parse(vegasInstant(i.day,i.end));}catch{continue;} // a clock time skipped or repeated by daylight saving
  if(to<=from)to+=86400000;
  lines.push('BEGIN:VEVENT','UID:'+i.key+'@lvz.app','DTSTAMP:'+stamp(made),'DTSTART:'+stamp(from),'DTEND:'+stamp(to),
   'SUMMARY:'+escapeText(i.title),'DESCRIPTION:'+escapeText([i.source,i.meta].filter(Boolean).join(': ')),'END:VEVENT');
 }
 return [...lines,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
