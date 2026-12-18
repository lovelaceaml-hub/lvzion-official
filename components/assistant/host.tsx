'use client';
/**
 * Puts the sheep button and Little Assistant on every member page (December 2026 redesign).
 * The sheep's notification light reads the member's own Worship Duty workspace; pages and the
 * drawer talk to it through window events, so no page has to import it.
 */
import {useCallback,useEffect,useMemo,useState} from 'react';
import {AssistantSheet,SheepButton,type AssistantRequest} from './sheet';
import {SHEEP_ORDER,computeAlerts,parseSeen,seenFrom,type AlertItem,type Alerts,type Seen} from '../../lib/worship-duty/alerts';
import {createAssistantTransport} from '../../lib/worship-duty/assistant-client';
import {createHttpTransport} from '../../lib/worship-duty/client-transport';
import type {Workspace} from '../../lib/worship-duty/api-contract';

/** Open the assistant: a given chat, or a new one. */
export const ASSISTANT_OPEN='lvz:assistant-open';
/** The assistant saved a change (pages reload their data). */
export const ASSISTANT_SAVED='lvz:assistant-saved';
/** A page changed Worship Duty data (the sheep re-reads it). */
export const WORSHIP_CHANGED='lvz:worship-changed';
/** A "What's new" item was chosen while the Worship Duty workspace is on screen. */
export const WORSHIP_GOTO='lvz:worship-goto';
/** Open the assistant on a chat, a new chat, or a new chat that asks `ask` straight away. */
export function openAssistant(chatId?:string,ask?:string){window.dispatchEvent(new CustomEvent(ASSISTANT_OPEN,{detail:{chatId,ask}}));}

const seenKey=(memberId:string)=>'lvz:wd-seen:'+memberId;
function readSeen(memberId:string):Seen|null{try{return parseSeen(window.localStorage.getItem(seenKey(memberId)));}catch{return null;}}
function writeSeen(memberId:string,seen:Seen){try{window.localStorage.setItem(seenKey(memberId),JSON.stringify(seen));}catch{/* private mode: the sheep resets next visit */}}
const WHITE:Alerts={state:'white',label:'Ask Little Assistant',items:[]};
/** Pink mail: Little answered after the member closed the sheet. It clears when the sheet opens. */
const REPLY:AlertItem={state:'mail',key:'reply',title:'Little has a reply for you',detail:'Open Little Assistant to read it.',clearsOnSeen:true};
function withReply(base:Alerts):Alerts{
 const items=[...base.items,REPLY].sort((a,b)=>SHEEP_ORDER.indexOf(a.state)-SHEEP_ORDER.indexOf(b.state));
 const top=items[0];
 return top===base.items[0]?{...base,items}:{state:top.state,label:'Ask Little Assistant: '+top.title.charAt(0).toLowerCase()+top.title.slice(1),items};
}

export default function AssistantHost({context}:{context:string}){
 const worship=useMemo(()=>createHttpTransport(),[]),assistant=useMemo(()=>createAssistantTransport(),[]);
 const [data,setData]=useState<Workspace|null>(null),[seen,setSeen]=useState<Seen|null>(null);
 const [open,setOpen]=useState(false),[request,setRequest]=useState<AssistantRequest|null>(null),[reply,setReply]=useState(false);
 const load=useCallback(async()=>{try{setData(await worship.workspace());}catch{setData(null);}},[worship]);
 useEffect(()=>{
  void load();
  const reload=()=>void load();
  const show=(e:Event)=>{const d=(e as CustomEvent<{chatId?:string;ask?:string}>).detail;setRequest({chatId:d?.chatId,ask:d?.ask,n:Date.now()});setOpen(true);setReply(false);};
  window.addEventListener(WORSHIP_CHANGED,reload);window.addEventListener('focus',reload);window.addEventListener(ASSISTANT_OPEN,show);
  return()=>{window.removeEventListener(WORSHIP_CHANGED,reload);window.removeEventListener('focus',reload);window.removeEventListener(ASSISTANT_OPEN,show);};
 },[load]);
 // The first visit on a device starts from what is there now, so nothing old lights the sheep.
 useEffect(()=>{if(!data)return;const stored=readSeen(data.memberId);if(stored)setSeen(stored);else{const now=seenFrom(data);writeSeen(data.memberId,now);setSeen(now);}},[data]);
 const base=useMemo(()=>data?computeAlerts(data,seen):WHITE,[data,seen]);
 const alerts=useMemo(()=>reply?withReply(base):base,[base,reply]);
 const close=()=>{setOpen(false);if(data){const now=seenFrom(data);writeSeen(data.memberId,now);setSeen(now);}};
 const goTo=(item:AlertItem)=>{
  close();
  if(document.querySelector('[data-worship-workspace]')){window.dispatchEvent(new CustomEvent(WORSHIP_GOTO,{detail:item}));return;}
  const q=new URLSearchParams({goto:item.key});if(item.serviceId)q.set('service',item.serviceId);
  window.location.assign('/modules/worship-duty?'+q);
 };
 const saved=()=>{window.dispatchEvent(new Event(ASSISTANT_SAVED));void load();};
 const canPreside=!!data?.services.some(s=>s.canPlan),canManage=!!data?.manageDepartments.length;
 return <>
  <SheepButton alerts={alerts} onOpen={()=>{setRequest(null);setOpen(true);setReply(false);}}/>
  <AssistantSheet open={open} onClose={close} onReplyWhileClosed={()=>setReply(true)} alerts={alerts} transport={assistant} canPreside={canPreside} canManage={canManage} onSaved={saved} onGoTo={goTo} request={request} context={context}/>
 </>;
}
