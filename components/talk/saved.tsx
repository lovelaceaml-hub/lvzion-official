'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {type SavedView,spaceTitle} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {Bell,Clock3,MessageCircle} from '../home-icons';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import {reminderLabel} from './save';
import {useTalkRefresh} from './use-talk-refresh';
import './talk.css';
import './settings.css';

/** Loads the member's saved messages and refreshes on return to the page. */
export function useSaved(clearOnFailure=false,onRead?:(view:SavedView|null)=>void){
 const [view,setView]=useState<SavedView|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useTalkRefresh(useCallback(async(signal:AbortSignal)=>{
  if(clearOnFailure){setView(null);setError(null);}
  try{
   const r=await fetch('/api/talk/saved',{cache:'no-store',signal});
   const d=await r.json().catch(()=>null);
   if(signal.aborted)return false;
   if(!r.ok||!Array.isArray(d?.items)){
    if(clearOnFailure||r.status===401||r.status===403||r.status===404){setView(null);onRead?.(null);}
    setError({status:r.status,text:d?.error??'Saved messages could not be opened.'});
    return false;
   }
   const next=d as SavedView;
   onRead?.(next);
   setView(next);
   setError(null);
   return true;
  }catch{
   if(signal.aborted)return false;
   if(clearOnFailure){setView(null);onRead?.(null);}
   setError({status:0,text:'Could not reach the server. Check your connection and try again.'});
   return false;
  }
 },[clearOnFailure,onRead]));
 // Reload when the next reminder comes due, so the count and Done show without leaving the page.
 useEffect(()=>{
  const next=Math.min(...(view?.items??[]).filter(i=>i.remindAt&&!i.due).map(i=>Date.parse(i.remindAt as string)));
  if(!Number.isFinite(next))return;
  const timer=window.setTimeout(()=>{if(document.visibilityState==='visible')void load();},Math.min(Math.max(next-Date.now()+1000,1000),2**31-1));
  return()=>window.clearTimeout(timer);
 },[view,load]);
 return {view,error,load,conceal:()=>setView(null)};
}

const excerpt=(text:string|null,max=80)=>!text?'':text.length>max?text.slice(0,max-1).trimEnd()+'…':text;

/** The Saved page: due reminders first, each with Done; every row opens the message in its space. */
export default function TalkSaved({v2=false}:{v2?:boolean}={}){
 const [notice,setNotice]=useState('');
 const [pending,setPending]=useState(false);
 const status=useRef<HTMLParagraphElement>(null);
 const focusNotice=useRef(false);
 const write=useRef<{controller:AbortController;messageId:string}|null>(null);
 const checkWrite=useCallback((next:SavedView|null)=>{
  const active=write.current;
  if(!next)setNotice('');
  if(active&&!next?.items.some(item=>item.message.id===active.messageId)){
   active.controller.abort();
   write.current=null;
   setNotice('');
   setPending(false);
  }
 },[]);
 const {view,error,load,conceal}=useSaved(v2,checkWrite);
 useEffect(()=>()=>write.current?.controller.abort(),[]);
 useEffect(()=>{
  if(!pending&&view&&focusNotice.current){
   focusNotice.current=false;
   status.current?.focus();
  }
 },[pending,view]);

 async function save(messageId:string,saved:boolean){
  if(pending||write.current||!view?.items.some(item=>item.message.id===messageId))return;
  const controller=new AbortController();
  write.current={controller,messageId};
  setPending(true);
  setNotice('');
  try{
   const r=await fetch('/api/talk/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op:'message.save',requestId:newRequestId(),messageId,saved,...(saved?{remindAt:null}:{})}),
    signal:controller.signal}).catch(()=>null);
   const d=await r?.json().catch(()=>null);
   if(controller.signal.aborted)return;
   // The write settled. A successful Remove is expected to drop this row from the readback.
   write.current=null;
   if(r&&[401,403,404].includes(r.status))conceal();
   if(await load()){
    focusNotice.current=v2;
    setNotice(r?.ok?(v2?(saved?'Reminder cleared.':'Removed from Saved.'):''):d?.error??'This could not be saved.');
   }
  }finally{
   if(!controller.signal.aborted){
    write.current=null;
    setPending(false);
   }
  }
 }
 if(!view)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening saved messages'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk/saved')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 if(v2)return <>
  <p className="talk-setting-status" role="status" tabIndex={-1} ref={status}>{pending?'Saving…':notice}</p>
  {!view.items.length?<div className="talk-empty-box"><p>Save a message in Talk to find it here.</p></div>:
   [true,false].map(dueGroup=>{
    const items=view.items.filter(item=>item.due===dueGroup);
    if(!items.length)return null;
    return <section key={String(dueGroup)} aria-labelledby={dueGroup?'talk-saved-due':'talk-saved-messages'}>
     <h2 className="ui-section-title" id={dueGroup?'talk-saved-due':'talk-saved-messages'}>{dueGroup?'Reminder due':'Messages'}</h2>
     {items.map(({spaceId,spaceKind,spaceName,remindAt,due,message:m})=>{
      const what=excerpt(m.body)||(m.forward?'Forwarded message':'Picture or file');
      const where=spaceTitle(spaceKind,spaceName);
      return <article className="talk-saved-v2-card" key={m.id}>
       <h3>{what}</h3><p className="talk-setting-detail">{where}{remindAt?' · '+(due?'Reminder due':reminderLabel(remindAt)):''}</p>
       <div className="talk-saved-v2-actions">
        {due&&<button type="button" className="ui-button" disabled={pending} onClick={()=>{void save(m.id,true);}}
         aria-label={'Done with the reminder for '+what}>Done</button>}
        <a className="ui-button ui-button-secondary" href={'/talk/'+spaceId+(m.parentId?'#thread-'+m.parentId:'#m-'+m.id)}
         aria-label={'Open message: '+what}>Open message</a>
        <button type="button" className="ui-button ui-button-secondary" disabled={pending} onClick={()=>{void save(m.id,false);}}
         aria-label={'Remove '+what+' from saved'}>Remove</button>
       </div>
      </article>;
     })}
    </section>;
   })}
 </>;
 if(!view.items.length)return <div className="talk-empty-box"><p>Nothing saved. Press and hold a message and choose Save for later.</p></div>;
 return <>
  {notice&&<p role="status" className="ui-notice" data-tone="warning">{notice}</p>}
  <ul className="ui-list talk-saved" aria-label="Saved messages">
   {view.items.map(({spaceId,spaceKind,spaceName,remindAt,due,message:m})=>{
    const where=spaceTitle(spaceKind,spaceName);
    const what=(m.mine?'You':m.authorName??'Member')+': '+(excerpt(m.body)||(m.forward?'Forwarded message':'Picture or file'));
    const when=remindAt?(due?'Reminder due':'Reminder '+reminderLabel(remindAt)):'Saved';
    return <li key={m.id} data-due={due?'true':undefined}>
     <Row href={'/talk/'+spaceId+(m.parentId?'#thread-'+m.parentId:'#m-'+m.id)} lead={<IconBox>{remindAt?<Bell size={20}/>:<Clock3 size={20}/>}</IconBox>} title={what}
      detail={where+' · '+when} label={what+', in '+where+', '+when}/>
     {due?<button type="button" className="ui-button ui-button-secondary talk-saved-done" onClick={()=>{void save(m.id,true);}} aria-label={'Done with the reminder for '+what}>Done</button>
      :<button type="button" className="ui-text-action talk-saved-done" onClick={()=>{void save(m.id,false);}} aria-label={'Remove '+what+' from saved'}>Remove</button>}
    </li>;
   })}
  </ul>
 </>;
}
