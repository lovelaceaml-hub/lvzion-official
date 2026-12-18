/**
 * The count on the sheep (one app plan hm-s01): how many things on Home's Needs you list wait for the member.
 * Home works the list out from the apps' own endpoints and publishes only the number here, in this tab's session
 * storage, so the sheep can show it on every page without loading those apps again. A count older than
 * MAX_AGE_MS is not shown; it refreshes the next time Home is open. Signing in or out forgets it. Nothing about the items is stored.
 */
import {NEEDS_CHANGED} from './events.ts';

const KEY='lvz:needs-count';
export const MAX_AGE_MS=30*60*1000;
type Stored={count:number;at:number};

export function parseNeeds(raw:string|null,now=Date.now()):number{
 if(!raw)return 0;
 try{
  const s=JSON.parse(raw) as Stored;
  if(!Number.isSafeInteger(s?.count)||s.count<0||!Number.isFinite(s.at)||s.at>now+60000||now-s.at>MAX_AGE_MS)return 0;
  return Math.min(s.count,99);
 }catch{return 0;}
}
export function readNeeds():number{try{return parseNeeds(window.sessionStorage.getItem(KEY));}catch{return 0;}}
export function publishNeeds(count:number){
 try{window.sessionStorage.setItem(KEY,JSON.stringify({count:Math.max(0,Math.floor(count)),at:Date.now()}));}catch{/* private mode: no count */}
 window.dispatchEvent(new Event(NEEDS_CHANGED));
}
/** Forget the count, so the next member in this tab never sees the last one's. Signing in or out, and intake, call it. */
export function clearNeeds(){
 try{if(window.sessionStorage.getItem(KEY)===null)return;window.sessionStorage.removeItem(KEY);}catch{return;}
 window.dispatchEvent(new Event(NEEDS_CHANGED));
}
/** "3 things need you" for the sheep's label. */
export const needsLabel=(count:number)=>count===1?'1 thing needs you':count+' things need you';
