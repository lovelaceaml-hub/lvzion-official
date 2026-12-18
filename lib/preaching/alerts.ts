/**
 * Preaching's sheep items, worked out from the member's own workspace (nothing stored). Items stay until the
 * member acts on them: answer a plan, say Coming or Cannot go on the day, record a result, or review a plan.
 * Titles carry no names, notes or reasons (the fields Little never receives).
 */
import type {AlertItem} from '../frame/sheep.ts';
import {nextAction,sessionDay,vegasDay,type Workspace} from './contract.ts';

export function preachingAlerts(data:Workspace,now:number):AlertItem[]{
 const items:AlertItem[]=[],today=vegasDay(new Date(now));
 for(const s of data.mine){
  const self=s.participants.find(p=>p.self),act=nextAction(s,now);
  if(act==='respond')items.push({state:'bell',key:'preach:respond:'+s.id,title:'Answer a preaching plan',detail:'Confirm or say you cannot go.',clearsOnSeen:false});
  else if(act==='report')items.push({state:'info',key:'preach:report:'+s.id,title:'Record a preaching result',detail:'Say how the session went.',clearsOnSeen:false});
  else if(s.phase==='published'&&self?.response==='accepted'&&!self.dayCheck&&sessionDay(s)===today&&Date.parse(s.end)>now)
   items.push({state:'bell',key:'preach:day:'+s.id,title:'Are you still going today?',detail:'Tell your partners Coming or Cannot go.',clearsOnSeen:false});
 }
 for(const s of data.review??[]){
  if(s.mine)continue;
  if(Date.parse(s.start)>now&&(s.phase==='proposal'||(s.phase==='published'&&!s.reviewed)))
   items.push({state:'mail',key:'preach:review:'+s.id,title:'Review a preaching plan',detail:'A plan by a member you lead.',clearsOnSeen:false});
 }
 return items;
}
/** The session an item is about. */
export const alertSession=(key:string)=>key.split(':')[2]??'';
