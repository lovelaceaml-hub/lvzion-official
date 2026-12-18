/**
 * The sheep button's notification light, shared by every module (one app plan hm-p02).
 * The most important waiting item picks the sheep (red > yellow > orange > blue > purple > pink > green > white).
 * Modules add items through the sign-up point in lib/frame/modules.ts; this file has no network or storage access.
 */
export type SheepState='x'|'warning'|'bell'|'info'|'sync'|'mail'|'check'|'white';
export const SHEEP_ORDER:readonly SheepState[]=['x','warning','bell','info','sync','mail','check','white'];
export const SHEEP_COLOR:Record<SheepState,string>={x:'#e2413b',warning:'#e0a210',bell:'#f0862a',info:'#3b7de3',sync:'#9558d8',mail:'#ef6aa6',check:'#3faa4a',white:'transparent'};
export const SHEEP_NAME:Record<SheepState,string>={x:'Red',warning:'Yellow',bell:'Orange',info:'Blue',sync:'Purple',mail:'Pink',check:'Green',white:'White'};

/** One waiting item. key is the module's own; serviceId is kept for Worship Duty's links. */
export type AlertItem={state:SheepState;key:string;title:string;detail:string;serviceId?:string;clearsOnSeen:boolean};
export type Alerts={state:SheepState;label:string;items:AlertItem[]};

/** Sorts items by importance and words the sheep's label after the top one. */
export function alertsFrom(items:readonly AlertItem[]):Alerts{
 const sorted=[...items].sort((a,b)=>SHEEP_ORDER.indexOf(a.state)-SHEEP_ORDER.indexOf(b.state)),top=sorted[0];
 return{state:top?.state??'white',label:top?'Ask Little Assistant: '+top.title.charAt(0).toLowerCase()+top.title.slice(1):'Ask Little Assistant',items:sorted};
}
