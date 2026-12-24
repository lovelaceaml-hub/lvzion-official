/**
 * Header search (Anthony's plan choice tk-d19 a): people, announcements, Talk posts, services and songs, next to
 * the apps and Little chats the drawer already lists. The database decides what this member may find
 * (public.app_search); this file only checks the answer and says where each row opens.
 */
import {MANAGE,MY_GROUP} from './home/member-area.ts';
import {spaceTitle,type SpaceKind} from './talk/contract.ts';
import {localTime} from './las-vegas-time.ts';
import {clock} from './my-week/week.ts';

export const SEARCH_MIN=2,SEARCH_MAX=80;
/** The database sends one more than this, so the list can say there is more. */
export const SEARCH_SHOWN=8;
export type SearchRow={key:string;title:string;detail?:string;href:string};
export type SearchKind='people'|'announcements'|'posts'|'services'|'songs';
export type SearchSection={kind:SearchKind;label:string;rows:SearchRow[];more:boolean};

/** The words as sent: one line, or null when there is too little or too much to look for. */
export function searchTerm(raw:unknown):string|null{
 if(typeof raw!=='string'||raw.length>400)return null;
 const q=raw.replace(/\s+/g,' ').trim();
 return [...q].length<SEARCH_MIN||[...q].length>SEARCH_MAX?null:q;
}

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const bad=()=>new Error('Invalid search answer.');
const text=(v:unknown,max=400)=>{if(typeof v!=='string'||v.length>max)throw bad();return v;};
const id=(v:unknown)=>{if(typeof v!=='string'||!uuid.test(v))throw bad();return v;};
const day=(v:unknown,now:Date)=>{
 const at=new Date(text(v,40));if(!Number.isFinite(at.getTime()))throw bad();
 const year=(d:Date)=>localTime(d.getTime()).slice(0,4);
 return at.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/Los_Angeles',...(year(at)===year(now)?{}:{year:'numeric' as const})});
};
const weekday=(v:unknown)=>new Date(text(v,40)).toLocaleDateString('en-US',{weekday:'short',timeZone:'America/Los_Angeles'});
const KINDS:SpaceKind[]=['group','unit','department','group_leaders'];
const spaceKind=(v:unknown)=>{if(!KINDS.includes(v as SpaceKind))throw bad();return v as SpaceKind;};

type Row=Record<string,unknown>;
const SECTIONS:{kind:SearchKind;label:string;row:(r:Row,now:Date)=>SearchRow}[]=[
 {kind:'people',label:'People',row:r=>({key:id(r.id),title:text(r.name),detail:r.group===null?'Unassigned':text(r.group),
  href:(r.managed===true?MANAGE+'&view=members':MY_GROUP)+'#person-'+id(r.id)})},
 {kind:'announcements',label:'Announcements',row:(r,now)=>({key:id(r.id),title:text(r.title),detail:r.line===null?day(r.at,now):text(r.line),
  href:'/modules/announcements#notice-'+id(r.id)})},
 {kind:'posts',label:'Talk',row:(r,now)=>({key:id(r.id),title:text(r.line),
  detail:[text(r.who),spaceTitle(spaceKind(r.kind),text(r.space)),day(r.at,now)].join(' · '),
  href:'/talk/'+id(r.spaceId)+(r.parentId===null?'#m-'+id(r.id):'#thread-'+id(r.parentId))})},
 {kind:'services',label:'Services',row:(r,now)=>({key:id(r.id),title:text(r.title)+' · '+text(r.period),
  detail:weekday(r.at)+', '+day(r.at,now)+', '+clock(localTime(Date.parse(text(r.at,40))).slice(11,16)),
  href:'/modules/worship-duty?goto=soon&service='+id(r.id)})},
 {kind:'songs',label:'Songs',row:r=>({key:id(r.id),title:text(r.title),detail:text(r.code),
  href:'/modules/worship-duty?goto=songs&song='+encodeURIComponent(text(r.code))})},
];

/** Checks the database's answer and leaves out empty kinds. */
export function parseSearch(raw:unknown,now=new Date()):SearchSection[]{
 if(!raw||typeof raw!=='object')throw bad();
 return SECTIONS.flatMap(({kind,label,row})=>{
  const list=(raw as Record<string,unknown>)[kind];
  if(!Array.isArray(list)||list.length>50)throw bad();
  if(!list.length)return[];
  return[{kind,label,rows:list.slice(0,SEARCH_SHOWN).map(r=>{if(!r||typeof r!=='object')throw bad();return row(r as Row,now);}),more:list.length>SEARCH_SHOWN}];
 });
}
