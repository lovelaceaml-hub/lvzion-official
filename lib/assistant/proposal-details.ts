import {bookingResources,clock,needsGroup,NEEDS_GROUP_TEXT,notOpenYet,purposeLabel,resourceNames} from '../study-rooms/domain.ts';
import type {BookingCommand,Schedule} from '../study-rooms/domain.ts';
import type {RpcCall} from './areas.ts';
import type {Change} from './planner.ts';

const dateLabel=(day:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'full',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));

export function roomProposal(command:BookingCommand,read:unknown):{changes:Change[]}|{error:string}{
 const schedule=read as Partial<Schedule>|null;
 if(!Array.isArray(schedule?.resources)||!Array.isArray(schedule.bookings))
  return {error:'Read the Study Rooms schedule for that date first.'};
 const label=(text:string)=>({kind:'change',area:'study-rooms',label:text});
 const named=(ids:string[])=>ids.every(id=>schedule.resources!.some(resource=>resource.id===id))
  ?resourceNames(schedule.resources!,ids):null;
 if(command.action==='reserve'){
  if(schedule.day!==command.day)return {error:'Read the Study Rooms schedule for the reservation date first.'};
  if(schedule.ready===false||schedule.bookingsOpen===false||notOpenYet(schedule as Schedule))
   return {error:'Booking here is closed for that date. Open Study Rooms for the booking schedule.'};
  if(needsGroup(schedule as Schedule))return {error:NEEDS_GROUP_TEXT};
  const resources=named(command.resourceIds??[command.resourceId!]);
  if(!resources)return {error:'Choose a resource shown on that Study Rooms schedule.'};
  return {changes:[
   label(`Reserve ${resources}, ${dateLabel(command.day!)}, ${clock(command.start!)} to ${clock(command.end!)}`),
   label(`${purposeLabel(command.purpose)}: ${command.detail}`),
  ]};
 }
 if(command.action==='cancel'){
  const booking=schedule.bookings.find(item=>item.id===command.bookingId&&item.mine&&item.state==='confirmed');
  const resources=booking&&named(bookingResources(booking));
  if(!booking||!resources||booking.version!==command.expectedVersion)
   return {error:'Read the latest schedule with your booking before cancelling it.'};
  return {changes:[label(`Cancel ${resources}, ${dateLabel(booking.day)}, ${clock(booking.start)} to ${clock(booking.end)}`),label(`Reason: ${command.reason}`)]};
 }
 return {error:'Open Study Rooms to make that change.'};
}

const metadata=/^(?:p_request_id|expected[A-Z]\w*|expected|version|p_expected|p_version|p_key)$/;
const fieldName=(key:string)=>key.replace(/^p_/,'').replace(/[_.-]/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2');
/** Generic cards surface the exact validated operation and values. Specialized cards can resolve names. */
export function commandDetails(area:string,call:RpcCall):Change[]{
 const rows:Change[]=[];
 const line=(label:string)=>rows.push({area,kind:'change',label});
 function append(path:string,value:unknown,commandRoot=false){
  if(value===undefined)return;
  if(value&&typeof value==='object'&&!Array.isArray(value)){
   for(const [key,field] of Object.entries(value))
    if(!metadata.test(key)&&!(commandRoot&&key==='requestId'))append([path,fieldName(key)].filter(Boolean).join(' / '),field);
   return;
  }
  if(Array.isArray(value)&&value.some(item=>item&&typeof item==='object')){
   value.forEach((item,index)=>append(`${path} ${index+1}`,item));
   return;
  }
  const text=Array.isArray(value)?JSON.stringify(value):value===null?'none':String(value);
  const characters=Array.from(text);
  do {
   const part=characters.splice(0,100).join('');
   line(`${path}: ${part}`);
  }while(characters.length);
 }
 for(const [key,value] of Object.entries(call.args)){
  if(!metadata.test(key))append(key==='p_command'||key==='p_payload'?'':fieldName(key),value,key==='p_command');
 }
 return rows;
}
