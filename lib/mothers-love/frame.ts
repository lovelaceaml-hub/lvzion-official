/**
 * Mother's Love in the module sign-up point (lib/frame/modules.ts), plan ml-s03: reviewers see on the sheep how
 * many recognitions wait in review, until none do. A count only: no names or messages leave Manage.
 */
import type {FrameModule} from '../frame/registry.ts';
import type {AlertItem} from '../frame/sheep.ts';

export const MANAGE_PATH='/modules/mothers-love/manage';
/** Manage sent a review or settings change (the sheep reads the waiting count again). */
export const ML_CHANGED='lvz:mothers-love-changed';

/** The sheep item for a waiting count, or none. */
export function waitingItems(count:number|null):AlertItem[]{
 if(!count||count<1)return[];
 return[{state:'bell',key:'ml-waiting',title:count===1?'1 recognition waits for review':count+' recognitions wait for review',detail:'Mother\'s Love · Manage',clearsOnSeen:false}];
}

export const mothersLoveFrame:FrameModule={
 id:'mothers-love',
 sheep:{
  changedEvents:[ML_CHANGED],
  async load(){
   let count:number|null=null;
   try{
    const r=await fetch('/api/mothers-love/waiting',{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)return null;
    const body=await r.json() as {waiting?:unknown};
    count=typeof body.waiting==='number'?body.waiting:null;
   }catch{return null;}
   if(count===null)return null;
   const items=waitingItems(count);
   return{items,markSeen:()=>items};
  },
  goTo(){window.location.assign(MANAGE_PATH);},
 },
};
