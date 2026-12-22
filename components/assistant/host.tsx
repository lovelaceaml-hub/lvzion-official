'use client';
/**
 * Puts the sheep button and Little Assistant on every member page (December 2026 redesign).
 * The sheep's notification light gathers what each module offers through the sign-up point
 * (lib/frame/modules.ts); pages and the drawer talk to it through window events (lib/frame/events.ts),
 * so no page has to import it and it imports no module code.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AssistantSheet,SheepButton,type AssistantRequest} from './sheet';
import {alertsFrom,type AlertItem,type Alerts} from '../../lib/frame/sheep';
import type {SheepSnapshot,SheepSource} from '../../lib/frame/registry';
import {FRAME_MODULES} from '../../lib/frame/modules';
import {ASSISTANT_OPEN,ASSISTANT_SAVED,NEEDS_CHANGED} from '../../lib/frame/events';
import {readNeeds} from '../../lib/frame/needs';
import {createAssistantTransport} from '../../lib/assistant/client';

export {ASSISTANT_OPEN,ASSISTANT_SAVED,WORSHIP_CHANGED,WORSHIP_GOTO,openAssistant} from '../../lib/frame/events';

/** Pink mail: Little answered after the member closed the sheet. It clears when the sheet opens. */
const REPLY:AlertItem={state:'mail',key:'reply',title:'Little has a reply for you',detail:'Open Little Assistant to read it.',clearsOnSeen:true};
const SOURCES:readonly SheepSource[]=FRAME_MODULES.flatMap(m=>m.sheep?[m.sheep]:[]);
type Loaded={source:SheepSource;snapshot:SheepSnapshot;items:AlertItem[]};

export default function AssistantHost({context}:{context:string}){
 const assistant=useMemo(()=>createAssistantTransport(),[]);
 const [loaded,setLoaded]=useState<Loaded[]>([]),run=useRef(0);
 const [needs,setNeeds]=useState(0);
 useEffect(()=>{
  const read=()=>setNeeds(readNeeds());read();
  // A count older than its limit leaves the sheep on its own, even with the page left open.
  const timer=setInterval(read,60000);
  window.addEventListener(NEEDS_CHANGED,read);window.addEventListener('focus',read);
  return()=>{clearInterval(timer);window.removeEventListener(NEEDS_CHANGED,read);window.removeEventListener('focus',read);};
 },[]);
 const [open,setOpen]=useState(false),[request,setRequest]=useState<AssistantRequest|null>(null),[reply,setReply]=useState(false);
 const load=useCallback(async()=>{
  const current=++run.current;
  const results=await Promise.all(SOURCES.map(async source=>{try{const snapshot=await source.load();return snapshot?{source,snapshot,items:snapshot.items}:null;}catch{return null;}}));
  if(current===run.current)setLoaded(results.filter((r):r is Loaded=>r!==null));
 },[]);
 useEffect(()=>{
  void load();
  const reload=()=>void load();
  const show=(e:Event)=>{const d=(e as CustomEvent<{chatId?:string;ask?:string}>).detail;setRequest({chatId:d?.chatId,ask:d?.ask,n:Date.now()});setOpen(true);setReply(false);};
  const events=[...new Set(SOURCES.flatMap(s=>s.changedEvents??[]))];
  for(const name of events)window.addEventListener(name,reload);
  window.addEventListener('focus',reload);window.addEventListener(ASSISTANT_OPEN,show);
  return()=>{for(const name of events)window.removeEventListener(name,reload);window.removeEventListener('focus',reload);window.removeEventListener(ASSISTANT_OPEN,show);};
 },[load]);
 const alerts:Alerts=useMemo(()=>alertsFrom([...loaded.flatMap(l=>l.items),...(reply?[REPLY]:[])]),[loaded,reply]);
 const close=()=>{setOpen(false);setLoaded(list=>list.map(l=>({...l,items:l.snapshot.markSeen()})));};
 const goTo=(item:AlertItem)=>{
  const owner=loaded.find(l=>l.items.includes(item));
  close();
  owner?.source.goTo(item);
 };
 const saved=()=>{window.dispatchEvent(new Event(ASSISTANT_SAVED));void load();};
 const canPreside=loaded.some(l=>l.snapshot.canPreside),canManage=loaded.some(l=>l.snapshot.canManage);
 return <>
  <SheepButton alerts={alerts} needs={needs} onOpen={()=>{setRequest(null);setOpen(true);setReply(false);}}/>
  <AssistantSheet open={open} onClose={close} onReplyWhileClosed={()=>setReply(true)} alerts={alerts} transport={assistant} canPreside={canPreside} canManage={canManage} onSaved={saved} onGoTo={goTo} request={request} context={context}/>
 </>;
}
