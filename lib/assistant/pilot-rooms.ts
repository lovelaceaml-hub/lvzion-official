import {validDate} from '../las-vegas-time.ts';
import {addDay,clock,isPlainObject,needsGroup,NEEDS_GROUP_TEXT,notOpenYet,notReady,SLOT_MINUTES,startOptions,validServiceRange} from '../study-rooms/domain.ts';
import type {Schedule} from '../study-rooms/domain.ts';

const date=(v:unknown):v is string=>typeof v==='string'&&!v.startsWith('0000')&&validDate(v);
const numberIn=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const interval=(v:Record<string,unknown>)=>numberIn(v.start,0,1439)&&numberIn(v.end,1,1440)&&v.start<v.end;

/** Validate the fields the shared availability rules depend on. Unknown fields stay server-side. */
function schedule(raw:unknown,requested:string):Schedule|null{
 if(!isPlainObject(raw)||raw.day!==requested||!date(raw.today)||!numberIn(raw.nowMinute,0,1440)||
  !validServiceRange(raw.open,raw.close)||raw.step!==SLOT_MINUTES||!numberIn(raw.horizon,1,31)||
  !numberIn(raw.startGrace,0,29)||(raw.firstDay!==null&&!date(raw.firstDay))||
  typeof raw.ready!=='boolean'||typeof raw.bookingsOpen!=='boolean'||
  (raw.canReserve!==undefined&&typeof raw.canReserve!=='boolean')||
  !Array.isArray(raw.resources)||!Array.isArray(raw.blocks)||!Array.isArray(raw.bookings))return null;
 const resources=new Set<string>();
 for(const item of raw.resources){
  if(!isPlainObject(item)||!id(item.id)||resources.has(item.id)||typeof item.name!=='string'||!item.name.trim()||
   (item.kind!=='room'&&item.kind!=='tv'&&item.kind!=='whiteboard')||typeof item.active!=='boolean')return null;
  resources.add(item.id);
 }
 for(const item of raw.blocks){
  if(!isPlainObject(item)||!interval(item)||(item.resourceId!=null&&(!id(item.resourceId)||!resources.has(item.resourceId))))return null;
 }
 for(const item of raw.bookings){
  if(!isPlainObject(item)||!id(item.id)||!id(item.resourceId)||!resources.has(item.resourceId)||
   item.day!==requested||!interval(item)||(item.state!=='confirmed'&&item.state!=='ended'&&item.state!=='cancelled')||
   (item.resourceIds!==undefined&&(!Array.isArray(item.resourceIds)||!item.resourceIds.includes(item.resourceId)||
    item.resourceIds.some(r=>!id(r)||!resources.has(r)))))return null;
 }
 return raw as unknown as Schedule;
}

type Result={day:string|null;status:'invalid'|'unavailable'|'window'|'not-ready'|'paused'|'starts-later'|'open'|'empty';text:string};
type Lookup=(day:string)=>Promise<{data:unknown;code:string|null}>;
const result=(day:Result['day'],status:Result['status'],text:string):Result=>({day,status,text});
const formatDay=(day:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
const outOfWindow=(s:Schedule,day:string)=>day<s.today||day>=addDay(s.today,s.horizon);
const unavailable=(day:string)=>result(day,'unavailable',`Little could not verify Study Rooms availability for ${formatDay(day)}. Open Study Rooms to check.`);
const windowResult=(s:Schedule,day:string)=>result(day,'window',
 `${formatDay(day)} is outside the Study Rooms advance window. The schedule covers ${formatDay(s.today)} through ${formatDay(addDay(s.today,s.horizon-1))}, Las Vegas time.`);

function times(s:Schedule,id:string):string{
 const ranges:{start:number;end:number}[]=[];
 for(const start of startOptions(s,id)){
  const previous=ranges.at(-1);
  if(previous?.end===start)previous.end=start+s.step;
  else ranges.push({start,end:start+s.step});
 }
 return ranges.map(({start,end})=>`${clock(start)} to ${clock(end)}`).join(', ');
}

export async function readPilotRooms(requested:unknown,today:string,lookup:Lookup):Promise<Result>{
 const day=requested===undefined?today:requested;
 if(!date(day))return result(null,'invalid','Choose a valid Study Rooms date, such as a calendar date with month, day, and year.');
 const {data,code}=await lookup(day);
 if(code==='22023'&&day!==today){
  // The schedule RPC refuses out-of-window dates before returning a schedule.
  const current=await lookup(today);
  const s=!current.code&&schedule(current.data,today);
  if(s&&outOfWindow(s,day))return windowResult(s,day);
 }
 if(code)return unavailable(day);
 const s=schedule(data,day);
 if(!s)return unavailable(day);
 if(outOfWindow(s,day))return windowResult(s,day);
 if(notReady(s))return result(day,'not-ready',`Reservations here are not open for ${formatDay(day)}. Check Study Rooms for the current booking page.`);
 if(!s.bookingsOpen)return result(day,'paused',`New Study Rooms reservations are paused. There are no times to reserve here for ${formatDay(day)}.`);
 if(notOpenYet(s))return result(day,'starts-later',`Booking here starts ${formatDay(s.firstDay!)}. For ${formatDay(day)}, check the current booking page in Study Rooms.`);
 const lines=s.resources.filter(r=>r.active).flatMap(r=>{
  const free=times(s,r.id);
  return free?[`- ${r.name.replace(/\s+/g,' ').trim()} at ${free}`]:[];
 });
 if(!lines.length)return result(day,'empty',`No times are open for a new Study Rooms reservation on ${formatDay(day)}.`);
 return result(day,'open',[`${needsGroup(s)?'Free':'Open for new reservations'} on ${formatDay(day)}, Las Vegas time.${needsGroup(s)?' '+NEEDS_GROUP_TEXT:''}`,...lines].join('\n'));
}

export function pilotRoomsReply(results:readonly Result[],maxLength=3900):string{
 const text=[...new Map(results.map(r=>[r.day,r.text])).values()].join('\n\n');
 const suffix='Open Study Rooms to verify times and make reservations.';
 if(text.length+suffix.length+2<=maxLength)return text+'\n\n'+suffix;
 const remainder='More results are available in Study Rooms. '+suffix;
 const limit=text.lastIndexOf('\n',Math.max(0,maxLength-remainder.length-2));
 return (limit<0?'':text.slice(0,limit)+'\n\n')+remainder;
}
