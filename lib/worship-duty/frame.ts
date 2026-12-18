/**
 * Worship Duty's entry in the module sign-up point (lib/frame/modules.ts): the sheep's duty alerts.
 * Everything is worked out from the member's own workspace plus a small "seen" record on the device.
 */
import type {FrameModule} from '../frame/registry.ts';
import {WORSHIP_CHANGED,WORSHIP_GOTO} from '../frame/events.ts';
import {computeAlerts,parseSeen,seenFrom,type Seen} from './alerts.ts';
import {createHttpTransport} from './client-transport.ts';

const seenKey=(memberId:string)=>'lvz:wd-seen:'+memberId;
function readSeen(memberId:string):Seen|null{try{return parseSeen(window.localStorage.getItem(seenKey(memberId)));}catch{return null;}}
function writeSeen(memberId:string,seen:Seen){try{window.localStorage.setItem(seenKey(memberId),JSON.stringify(seen));}catch{/* private mode: the sheep resets next visit */}}

export const worshipDutyFrame:FrameModule={
 id:'worship-duty',
 sheep:{
  changedEvents:[WORSHIP_CHANGED],
  async load(){
   let data;
   try{data=await createHttpTransport().workspace();}catch{return null;}
   // The first visit on a device starts from what is there now, so nothing old lights the sheep.
   let seen=readSeen(data.memberId);
   if(!seen){seen=seenFrom(data);writeSeen(data.memberId,seen);}
   return{
    items:computeAlerts(data,seen).items,
    canPreside:data.services.some(s=>s.canPlan),
    canManage:data.manageDepartments.length>0,
    markSeen(){const now=seenFrom(data);writeSeen(data.memberId,now);return computeAlerts(data,now).items;},
   };
  },
  goTo(item){
   if(document.querySelector('[data-worship-workspace]')){window.dispatchEvent(new CustomEvent(WORSHIP_GOTO,{detail:item}));return;}
   const q=new URLSearchParams({goto:item.key});if(item.serviceId)q.set('service',item.serviceId);
   window.location.assign('/modules/worship-duty?'+q);
  },
 },
};
