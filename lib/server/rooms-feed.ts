import 'server-only';
import {churchToday,ownRooms,projectRooms,ROOMS_FEED_URL} from '../continuous-display/rooms.ts';
import type {DisplayRooms} from '../continuous-display/live-contract';

/** LVZ_ROOMS_TV_SOURCE=lvz shows this app's own Study Rooms bookings. Unset keeps the public lobby feed. */
const ownSource=()=>process.env.LVZ_ROOMS_TV_SOURCE==='lvz';
let cached:{at:number;date:string;own:boolean;result:Promise<DisplayRooms|null>}|undefined;

async function readOwnBookings():Promise<unknown>{
 const {authAdminClient}=await import('./supabase');
 const {data,error}=await authAdminClient().rpc('study_rooms_tv_today');
 if(error)throw Error('Study Rooms bookings unavailable.');
 return data;
}
async function readLobbyFeed():Promise<unknown>{
 const response=await fetch(ROOMS_FEED_URL,{cache:'no-store',signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Room feed unavailable.');
 return response.json();
}
/** One source at a time: if it fails the TV says so, and never falls back to the other calendar. */
async function readRooms(date:string,own:boolean,readOwn:()=>Promise<unknown>):Promise<DisplayRooms|null>{
 try{return own?ownRooms(await readOwn(),date):projectRooms(await readLobbyFeed(),date);}
 catch{return null;}
}

export function todaysRooms(now=Date.now(),readOwn=readOwnBookings):Promise<DisplayRooms|null>{
 const date=churchToday(now),own=ownSource();
 // Parallel TV polls share one read. A failed refresh shows the unavailable state until the next read.
 if(!cached||cached.date!==date||cached.own!==own||now<cached.at||now-cached.at>=60000){
  cached={at:now,date,own,result:readRooms(date,own,readOwn)};
 }
 return cached.result;
}
