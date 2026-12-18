import {vegasToday} from '../las-vegas-time.ts';
import {isRecord,parseDisplayRooms,type DisplayRooms} from './live-contract.ts';
/**
 * Projects the study-room lobby feed to what a church TV may show: today's room bookings as a room
 * label and a start and end time. Who booked a room never leaves this function.
 * (Anthony, 2026-11-13: room and time only. The lvrooms read is the one approved exception to the
 * LV Zion Official no-other-app rule; see AGENTS.md.)
 */
export const ROOMS_FEED_URL='https://lvrooms.web.app/api/lobby-schedule';
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
export function churchToday(epochMs:number):string{
 return vegasToday(new Date(epochMs));
}
export function projectRooms(feed:unknown,today:string):DisplayRooms{
 if(!isRecord(feed)||!Array.isArray(feed.bookings))throw Error('Unexpected room feed.');
 const labels=new Map<string,string>();
 const units=isRecord(feed.config)&&isRecord(feed.config.resources)&&isRecord(feed.config.resources.room)?feed.config.resources.room.units:null;
 if(!Array.isArray(units))throw Error('Unexpected room mapping.');
 for(const unit of units){
  if(!isRecord(unit)||typeof unit.id!=='string'||!unit.id.trim()||labels.has(unit.id)
   ||typeof unit.name!=='string'||!unit.name.trim()||[...unit.name].length>40||/[\u0000-\u001f]/.test(unit.name))
   throw Error('Unexpected room mapping.');
  labels.set(unit.id,unit.name.trim());
 }
 const bookings=feed.bookings.flatMap(b=>{
  if(!isRecord(b)||b.date!==today||typeof b.room!=='string'||typeof b.start!=='string'||typeof b.end!=='string'
   ||!clock.test(b.start)||!clock.test(b.end)||b.end<=b.start)return[];
  const room=labels.get(b.room);
  if(!room)throw Error('Booking has no room mapping.');
  return[{room,start:b.start,end:b.end}];
 });
 bookings.sort((a,b)=>a.start.localeCompare(b.start)||a.room.localeCompare(b.room,'en',{numeric:true}));
 return{date:today,bookings:bookings.slice(0,60)};
}
/** This app's own bookings, already room and time only in the database. Anything else is refused. */
export function ownRooms(value:unknown,today:string):DisplayRooms{
 const rooms=parseDisplayRooms(value);
 if(!rooms||rooms.date!==today)throw Error('Unexpected room bookings.');
 return rooms;
}
