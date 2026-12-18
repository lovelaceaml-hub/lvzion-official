'use client';
import {useCallback,useEffect,useState} from 'react';
import {type SavedView} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {Bell,Clock3,MessageCircle} from '../home-icons';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import {reminderLabel} from './save';
import './talk.css';

/** Loads the member's saved messages and refreshes on return to the page. */
export function useSaved(){
 const [view,setView]=useState<SavedView|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useCallback(async()=>{
  try{
   const r=await fetch('/api/talk/saved',{cache:'no-store'});
   const d=await r.json().catch(()=>null);
   if(!r.ok||!Array.isArray(d?.items)){setError({status:r.status,text:d?.error??'Saved messages could not be opened.'});return;}
   setView(d as SavedView);setError(null);
  }catch{setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 // Reload when the next reminder comes due, so the count and Done show without leaving the page.
 useEffect(()=>{
  const next=Math.min(...(view?.items??[]).filter(i=>i.remindAt&&!i.due).map(i=>Date.parse(i.remindAt as string)));
  if(!Number.isFinite(next))return;
  const timer=window.setTimeout(()=>{if(document.visibilityState==='visible')void load();},Math.min(Math.max(next-Date.now()+1000,1000),2**31-1));
  return()=>window.clearTimeout(timer);
 },[view,load]);
 return {view,error,load};
}

const excerpt=(text:string|null,max=80)=>!text?'':text.length>max?text.slice(0,max-1).trimEnd()+'…':text;

/** The Saved page: due reminders first, each with Done; every row opens the message in its space. */
export default function TalkSaved(){
 const {view,error,load}=useSaved();
 const [notice,setNotice]=useState('');
 async function save(messageId:string,saved:boolean){
  const r=await fetch('/api/talk/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({op:'message.save',requestId:newRequestId(),messageId,saved,...(saved?{remindAt:null}:{})})}).catch(()=>null);
  const d=await r?.json().catch(()=>null);
  setNotice(r?.ok?'':d?.error??'This could not be saved.');
  await load();
 }
 if(!view)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening saved messages'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk/saved')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 if(!view.items.length)return <div className="talk-empty-box"><p>Nothing saved. Press and hold a message and choose Save for later.</p></div>;
 return <>
  {notice&&<p role="status" className="ui-notice" data-tone="warning">{notice}</p>}
  <ul className="ui-list talk-saved" aria-label="Saved messages">
   {view.items.map(({spaceId,spaceKind,spaceName,remindAt,due,message:m})=>{
    const where=spaceKind==='group'?spaceName+' board':spaceName+' chat';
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
