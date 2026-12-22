/**
 * Home's Needs you list and the manager review card (plan hm-f09, hm-p05, hm-s05; Anthony's choice hm-d01 a: on Home
 * as its own section). Only things with one clear action for this member go in; everything else stays a notice.
 * Pure, so the page and tests share it.
 */
import type {ModuleNotice,AuthorizedModule} from '../app-runtime.ts';
import type {OpenItem,WeekItem} from '../my-week/week.ts';
import {clock,hasStarted} from '../my-week/week.ts';

export type NeedRow={key:string;title:string;detail:string;action:string;href?:string;target?:'week'|'manage'|'notice';noticeId?:string;weekRow?:string};
export type ReviewCount={key:string;name:string;count:number;route?:string};

const dayName=(day:string,today:string,tomorrow:string)=>day===today?'Today':day===tomorrow?'Tomorrow':
 new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));

export function needsYou({notices,open,items,today,tomorrow,now='00:00',reviewTotal,managed=new Set<string>()}:{
 notices:readonly ModuleNotice[];open:readonly OpenItem[]|null;items:readonly WeekItem[];today:string;tomorrow:string;reviewTotal:number;
 /** Las Vegas clock time (HH:MM): a turn that has started can no longer be confirmed or offered for. */
 now?:string;
 /** Apps this member manages: their asks are counted in the review row instead of listed one by one. */
 managed?:ReadonlySet<string>;
}):NeedRow[]{
 const rows:NeedRow[]=[];
 // Hosting this member still has to confirm.
 for(const i of items)if(i.prayer&&!i.prayer.confirmed&&!i.prayer.requestId&&i.day>=today&&!hasStarted(i,today,now))
  rows.push({key:'host-'+i.key,title:'Confirm you are hosting',detail:dayName(i.day,today,tomorrow)+' · '+clock(i.start)+' · Morning Prayer'+(i.prayer.team?' · '+i.meta:''),action:'Confirm',target:'week',weekRow:i.key});
 // Duties this member is trained for that still need someone, from today on, not yet offered.
 for(const o of open??[])if(!o.offered&&o.day>=today&&!(o.day===today&&o.start<=now))
  rows.push({key:'cover-'+o.key,title:'Can you cover '+o.title+'?',detail:dayName(o.day,today,tomorrow)+' · '+clock(o.start)+' · '+o.meta,action:'Answer',target:'week',weekRow:o.key});
 // Module notices that ask for an action and are not read yet.
 for(const n of notices)if(n.requiresAction&&n.readAt===null&&!managed.has(n.moduleId))
  rows.push({key:'notice-'+n.id,title:n.title,detail:n.description,action:'Open',href:n.route,target:'notice',noticeId:n.id});
 if(reviewTotal>0)rows.push({key:'reviews',title:reviewTotal===1?'1 item waits for your review':reviewTotal+' items wait for your review',detail:'Managers and leaders',action:'Review',target:'manage'});
 return rows;
}

/** One card for managers: counts per app of what waits on them, plus member requests and transfers. */
export function reviewCounts({leadership,notices,modules}:{leadership:number;notices:readonly ModuleNotice[];modules:readonly AuthorizedModule[]}):ReviewCount[]{
 const counts:ReviewCount[]=[];
 if(leadership>0)counts.push({key:'members',name:'Members',count:leadership});
 for(const m of modules){
  if(!m.canManage)continue;
  const count=notices.filter(n=>n.moduleId===m.id&&n.requiresAction&&n.readAt===null).length;
  if(count)counts.push({key:m.id,name:m.name,count,route:m.route});
 }
 return counts;
}

/**
 * Where "To review" leads. Manage (which lists member requests and every app queue) for leaders with member
 * requests or several app queues; otherwise straight to the one app with something waiting.
 */
export function reviewDestination(reviews:readonly ReviewCount[],userManages:boolean):{section:'manage'}|{href:string}|null{
 const app=reviews.find(r=>r.route&&r.count>0);
 // Leaders open Manage when member requests wait (it also lists app queues); with only one app's queue, open that app.
 if(userManages&&(reviews.some(r=>!r.route&&r.count>0)||!app||reviews.filter(r=>r.route&&r.count>0).length>1))return{section:'manage'};
 const any=app??reviews.find(r=>r.route);
 return any?.route?{href:any.route}:null;
}
