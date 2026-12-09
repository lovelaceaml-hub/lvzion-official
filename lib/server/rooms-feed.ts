import 'server-only';
import {churchToday,projectRooms,ROOMS_FEED_URL} from '../continuous-display/rooms.ts';
import type {DisplayRooms} from '../continuous-display/live-contract';

let cached:{at:number;date:string;result:Promise<DisplayRooms|null>}|undefined;

async function readRooms(date:string):Promise<DisplayRooms|null>{
 try{
  const response=await fetch(ROOMS_FEED_URL,{cache:'no-store',signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}});
  return response.ok?projectRooms(await response.json(),date):null;
 }catch{return null;}
}

export function todaysRooms(now=Date.now()):Promise<DisplayRooms|null>{
 const date=churchToday(now);
 // Parallel TV polls share one read. A failed refresh shows the unavailable state until the next read.
 if(!cached||cached.date!==date||now<cached.at||now-cached.at>=60000){
  cached={at:now,date,result:readRooms(date)};
 }
 return cached.result;
}
