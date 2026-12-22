/**
 * Home cards (one app plan hm-p08, hm-d02 a: "a few, each member can hide them"). Each card belongs to one app,
 * shows only while that app is open to the member and has something to show, and can be hidden from Home.
 * Hidden cards are kept on this device (local storage); Settings › Home cards brings them back.
 */
import type {WeekItem} from '../my-week/week.ts';
import {bookingResources,isPlainObject,notOpenYet,type Schedule} from '../study-rooms/domain.ts';

export const HOME_CARDS_CHANGED='lvz:home-cards-changed';
const KEY='lvz:home-cards-hidden';
export type HomeCardId='next-duty'|'rooms-now'|'mothers-love';
export const HOME_CARD_LIST:readonly {id:HomeCardId;title:string;detail:string;route:string}[]=[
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
