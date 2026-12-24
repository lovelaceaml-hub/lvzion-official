/** Room use numbers for room managers (Anthony's plan choice sr-s05). Counts and hours only; the database never sends a name. */
export const USE_WEEKS=[4,8,12] as const;
export type RoomUse={weeks:number;from:string;to:string;bookings:number;minutes:number;cancelled:number;released:number;bumped:number;
 /** Minutes booked, Sunday first. */days:number[];/** Minutes booked in each hour from 10 AM to 10 PM. */hours:number[];
 rooms:{name:string;bookings:number;minutes:number}[]};
export const DAY_NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

const count=(v:unknown)=>{if(!Number.isSafeInteger(v)||(v as number)<0)throw Error('Invalid room use.');return v as number;};
const counts=(v:unknown,n:number)=>{if(!Array.isArray(v)||v.length!==n)throw Error('Invalid room use.');return v.map(count);};
export function parseRoomUse(raw:unknown):RoomUse{
 if(!raw||typeof raw!=='object')throw Error('Invalid room use.');
 const u=raw as Record<string,unknown>,text=(v:unknown)=>{if(typeof v!=='string'||v.length>80)throw Error('Invalid room use.');return v;};
 if(!Array.isArray(u.rooms))throw Error('Invalid room use.');
 return{weeks:count(u.weeks),from:text(u.from),to:text(u.to),bookings:count(u.bookings),minutes:count(u.minutes),cancelled:count(u.cancelled),released:count(u.released),bumped:count(u.bumped),
  days:counts(u.days,7),hours:counts(u.hours,13),
  rooms:u.rooms.map(r=>{const x=(r??{}) as Record<string,unknown>;return{name:text(x.name),bookings:count(x.bookings),minutes:count(x.minutes)};})};
}
/** "7 hr", "7.5 hr". */
export const hoursText=(minutes:number)=>minutes/60+' hr';
/** The busiest entries (ties share it), or none when nothing was booked. */
export const busiest=(values:number[])=>{const top=Math.max(0,...values);return top?values.flatMap((v,i)=>v===top?[i]:[]):[];};
