/**
 * Home cards (one app plan hm-p08, hm-d02 a: "a few, each member can hide them"). Each card belongs to one app,
 * shows only while that app is open to the member and has something to show, and can be hidden from Home.
 * Hidden cards are kept on this device (local storage); Settings › Home cards brings them back.
 */
import type {WeekItem} from '../my-week/week.ts';
import {localTime} from '../las-vegas-time.ts';
import {bookingResources,isPlainObject,notOpenYet,type Schedule} from '../study-rooms/domain.ts';

export const HOME_CARDS_CHANGED='lvz:home-cards-changed';
const KEY='lvz:home-cards-hidden';
export type HomeCardId='get-started'|'services'|'next-duty'|'rooms-now'|'mothers-love';
export const HOME_CARD_LIST:readonly {id:HomeCardId;title:string;detail:string;route:string}[]=[
 {id:'get-started',title:'Get set up',detail:'Add LV Zion to this phone and turn on notifications',route:''},
 {id:'services',title:'Services',detail:'Worship service times for the next seven days',route:'/modules/worship-duty'},
 {id:'next-duty',title:'Next duty',detail:'Your next Worship Duty after today, this week',route:'/modules/worship-duty'},
 {id:'rooms-now',title:'Rooms free now',detail:'Study rooms available right now',route:'/modules/study-rooms'},
 {id:'mothers-love',title:"Mother's Love",detail:'The newest recognition',route:'/modules/mothers-love'},
];
const IDS=new Set<string>(HOME_CARD_LIST.map(c=>c.id));

export function parseHidden(raw:string|null):HomeCardId[]{
 try{const v=JSON.parse(raw??'[]');return Array.isArray(v)?[...new Set(v.filter((x):x is HomeCardId=>typeof x==='string'&&IDS.has(x)))]:[];}catch{return [];}
}
export function readHidden():HomeCardId[]{try{return parseHidden(window.localStorage.getItem(KEY));}catch{return [];}}
export function setHidden(id:HomeCardId,hidden:boolean):boolean{
 const now=readHidden().filter(x=>x!==id);if(hidden)now.push(id);
 let saved=true;try{window.localStorage.setItem(KEY,JSON.stringify(now));}catch{saved=false;}
 window.dispatchEvent(new CustomEvent(HOME_CARDS_CHANGED,{detail:{id,hidden,saved}}));return saved;
}

/** The member's next duty this week that has not ended, from My Week's items. */
export function nextDuty(items:readonly WeekItem[],today:string,now:string):WeekItem|null{
 return items.find(i=>i.kind==='duty'&&(i.day>today||(i.day===today&&(i.allDay||i.end>now))))??null;
}

/** A card with no route belongs to no app: every signed-in member may see it. */
export const cardAvailable=(card:{route:string},routes:{has(route:string):boolean})=>!card.route||routes.has(card.route);
export type SetupStep='install'|'notifications';
/**
 * What is still worth doing on this device: adding the app to the Home Screen on a phone or tablet that has not, and
 * allowing notifications where the browser can ask and has not been answered. Nothing is left once both are done or
 * the browser cannot do them, so the card goes away by itself.
 */
export function setupSteps(device:{touch:boolean;standalone:boolean;permission:'default'|'granted'|'denied'|null}):SetupStep[]{
 return [...(device.touch&&!device.standalone?['install' as const]:[]),...(device.permission==='default'?['notifications' as const]:[])];
}

export type ServiceDay={day:string;worship:string;times:string[]};
/**
 * Published worship services that have not ended, for today and the six days after it, one line per day with its start
 * times in order (Las Vegas time). Only what Worship Duty already gave this member; drafts and cancelled services are left out.
 */
export function comingServices(services:readonly {worship:string;startsAt:string;endsAt:string;status:string}[]|null|undefined,today:string,now:string):ServiceDay[]{
 const last=new Date(Date.parse(today+'T12:00:00Z')+6*86400000).toISOString().slice(0,10),days=new Map<string,ServiceDay>();
 const rows=(services??[]).flatMap(s=>{
  const start=Date.parse(s.startsAt),end=Date.parse(s.endsAt);
  if(s.status!=='published'||!Number.isFinite(start)||!Number.isFinite(end))return [];
  const at=localTime(start),until=localTime(end);
  return until<=today+'T'+now||at.slice(0,10)<today||at.slice(0,10)>last?[]:[{at,worship:s.worship}];
 }).sort((a,b)=>a.at.localeCompare(b.at));
 for(const r of rows){
  const day=r.at.slice(0,10),time=r.at.slice(11,16),entry=days.get(day)??{day,worship:r.worship,times:[]};
  if(!entry.times.includes(time))entry.times.push(time);
  if(entry.worship!==r.worship&&!entry.worship.split(' and ').includes(r.worship))entry.worship+=' and '+r.worship;
  days.set(day,entry);
 }
 return [...days.values()];
}

export type FreeRoom={id:string;name:string;until:number};
/**
 * Study rooms free right now from the member's own schedule answer (GET /api/study-rooms?day=today): bookable rooms
 * (not whiteboards or TVs) with no confirmed booking or closure at this minute, inside opening hours, each with the
 * minute it stays free until. Anything unexpected gives an empty list, so the card stays away.
 */
export function freeRoomsNow(raw:unknown,requestedDay:string):FreeRoom[]{
 if(!isPlainObject(raw))return [];
 const schedule=raw as unknown as Schedule;
 const {day,today,nowMinute,open,close,resources,bookings,blocks}=schedule;
 if(day!==requestedDay||day!==today||schedule.bookingsOpen!==true||schedule.ready!==true||notOpenYet(schedule))return [];
 if(![nowMinute,open,close].every(Number.isInteger)||nowMinute<open||nowMinute>=close)return [];
 if(!Array.isArray(resources)||!Array.isArray(bookings)||!Array.isArray(blocks))return [];

 return resources.flatMap(room=>{
  if(room?.kind!=='room'||room.active===false||typeof room.id!=='string'||typeof room.name!=='string')return [];
  const reservations=bookings.filter(booking=>booking&&
   (booking.state==='confirmed'||booking.state==='ended')&&
   (!booking.day||booking.day===day)&&bookingResources(booking).includes(room.id));
  const closures=blocks.filter(block=>block&&(!block.resourceId||block.resourceId===room.id));
  const busy=[...reservations,...closures].filter(({start,end})=>Number.isInteger(start)&&Number.isInteger(end)&&end>start);
  if(busy.some(({start,end})=>start<=nowMinute&&nowMinute<end))return [];
  const until=Math.min(close,...busy.filter(({start})=>start>nowMinute).map(({start})=>start));
  return until-nowMinute>=15?[{id:room.id,name:room.name,until}]:[];
 });
}
