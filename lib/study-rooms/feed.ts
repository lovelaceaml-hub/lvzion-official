/**
 * The public rooms feed for the iPhone "Study Rooms Today" widget: today and the next three days,
 * rooms only, each booking as a room name and a start and end time. Who booked never leaves the database
 * (Anthony's plan choices, 2026-12-17). Anything unexpected is refused rather than passed on.
 */
export type RoomsFeedBooking={room:string;start:string;end:string};
export type RoomsFeedDay={date:string;bookings:RoomsFeedBooking[];/** No room means every room. */closed:{room?:string;start:string;end:string}[]};
export type RoomsFeed={version:1;timeZone:'America/Los_Angeles';today:string;rooms:string[];days:RoomsFeedDay[]};
const clock=/^([01]\d|2[0-3]):[0-5]\d$/,date=/^\d{4}-\d{2}-\d{2}$/;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const only=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k));
const name=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&[...v].length<=40&&!/[\u0000-\u001f]/.test(v);
function span(v:unknown):{start:string;end:string}{
 if(!record(v)||typeof v.start!=='string'||typeof v.end!=='string'||!clock.test(v.start)||!clock.test(v.end))throw Error('Invalid time.');
 return{start:v.start,end:v.end};
}
export function toRoomsFeed(value:unknown):RoomsFeed{
 if(!record(value)||!only(value,['version','timeZone','today','rooms','days'])||value.version!==1||value.timeZone!=='America/Los_Angeles'
  ||typeof value.today!=='string'||!date.test(value.today)||!Array.isArray(value.rooms)||value.rooms.length>12||!value.rooms.every(name)
  ||!Array.isArray(value.days)||value.days.length>4)throw Error('Unexpected rooms feed.');
 const days=value.days.map(d=>{
  if(!record(d)||!only(d,['date','bookings','closed'])||typeof d.date!=='string'||!date.test(d.date)||!Array.isArray(d.bookings)||d.bookings.length>200||!Array.isArray(d.closed))throw Error('Unexpected rooms day.');
  return{date:d.date,bookings:d.bookings.map(b=>{if(!record(b)||!only(b,['room','start','end'])||!name(b.room))throw Error('Unexpected booking.');return{room:b.room,...span(b)};}),closed:d.closed.map(c=>{if(!record(c)||!only(c,['room','start','end'])||(c.room!==undefined&&!name(c.room)))throw Error('Unexpected closed time.');return c.room===undefined?span(c):{room:c.room as string,...span(c)};})};
 });
 return{version:1,timeZone:'America/Los_Angeles',today:value.today,rooms:value.rooms as string[],days};
}
