/**
 * Preaching's entry in the module sign-up point (lib/frame/modules.ts): the sheep's Preaching items, read from
 * the member's own workspace through /api/preaching (which checks access on the server).
 */
import type {FrameModule} from '../frame/registry.ts';
import {ASSISTANT_SAVED} from '../frame/events.ts';
import {PREACHING_CHANGED,mondayOf,vegasDay,type Workspace} from './contract.ts';
import {alertSession,preachingAlerts} from './alerts.ts';

export const preachingFrame:FrameModule={
 id:'preaching',
 sheep:{
  changedEvents:[PREACHING_CHANGED,ASSISTANT_SAVED],
  async load(){
   let data:Workspace;
   try{
    const response=await fetch('/api/preaching?week='+encodeURIComponent(mondayOf(vegasDay())),{cache:'no-store'});
    if(!response.ok)return null;
    data=await response.json() as Workspace;
    if(!data?.me||!Array.isArray(data.mine))return null;
   }catch{return null;}
   const now=Date.parse(data.now)||Date.now(),items=preachingAlerts(data,now);
   return{items,markSeen:()=>items};
  },
  goTo(item){window.location.assign('/modules/preaching?session='+encodeURIComponent(alertSession(item.key)));},
 },
};
