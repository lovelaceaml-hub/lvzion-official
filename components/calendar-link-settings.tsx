'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {FrameControls} from './app-frame';
import {PageHeading} from './ui-kit';
import {CalendarDays} from './home-icons';
import './appearance.css';
import './notification-settings.css';
import {MY_WEEK} from '../lib/home/member-area';

type Link={link:{https:string;webcal:string}|null;createdAt:string|null;lastReadAt:string|null};
const controls={title:'Calendar link',left:{label:'My Week',icon:'calendar' as const,href:MY_WEEK},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

/** Settings > Calendar link (docs/notifications/PRIVACY.md section 3): Copy, Add to calendar, Reset, Remove. */
export default function CalendarLinkSettings(){
 const [data,setData]=useState<Link|null>(null),[error,setError]=useState<{message:string;kind:'off'|'sign-in'|'retry'}|null>(null),[status,setStatus]=useState(''),[failure,setFailure]=useState(''),[busy,setBusy]=useState(''),[confirmReset,setConfirmReset]=useState(false);
 const resetButton=useRef<HTMLButtonElement>(null),cancelButton=useRef<HTMLButtonElement>(null);
 const addButton=useRef<HTMLAnchorElement>(null),createButton=useRef<HTMLButtonElement>(null);
 const restoreReset=useRef(false),focusAfterChange=useRef<'create'|'remove'|null>(null);
 useEffect(()=>{
  if(busy||!focusAfterChange.current)return;
  if(focusAfterChange.current==='create')addButton.current?.focus();
  else createButton.current?.focus();
  focusAfterChange.current=null;
 },[busy]);
 useEffect(()=>{
  if(confirmReset)cancelButton.current?.focus();
  else if(restoreReset.current){resetButton.current?.focus();restoreReset.current=false;}
 },[confirmReset]);
 const load=useCallback(async()=>{
  setError(null);
  try{
   const response=await fetch('/api/calendar-link',{cache:'no-store',credentials:'same-origin'});
   const raw=await response.json().catch(()=>null);
   if(!response.ok){
    setData(null);
    setError(response.status===401?{kind:'sign-in',message:'Sign in to see your calendar link.'}:
     raw?.code==='disabled'?{kind:'off',message:'Calendar subscriptions are off for LV Zion.'}:
     {kind:'retry',message:'Your calendar link is unavailable right now.'});
    return;
   }
   if(!raw||!('link' in raw))throw new Error('Missing calendar link response');
   setData(raw as Link);
  }catch{
   setData(null);
   setError({kind:'retry',message:'Could not load your calendar link. Check your connection.'});
  }
 },[]);
 useEffect(()=>{void load();},[load]);
 async function run(op:'create'|'reset'|'remove',done:string){
  if(busy)return;
  setBusy(op==='create'?'Making your link…':op==='reset'?'Resetting your link…':'Removing your link…');
  setStatus('');setFailure('');
  try{
   const response=await fetch('/api/calendar-link',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({op})});
   const raw=await response.json().catch(()=>null);
   if(!response.ok){
    if(response.status===401||response.status===403||raw?.code==='disabled'){
     setConfirmReset(false);
     await load();
    }else setFailure(raw?.error??'That did not work. Please try again.');
    return;
   }
   if(!raw||!('link' in raw))throw new Error('Missing calendar link response');
   if(op!=='reset')focusAfterChange.current=op;
   setData(raw as Link);setStatus(done);
   if(op==='reset'){restoreReset.current=true;setConfirmReset(false);}
  }catch{
   setConfirmReset(false);
   await load();
   setFailure('Could not confirm the change. Check the current link before trying again.');
  }
  finally{setBusy('');}
 }
 async function copy(){
  if(!data?.link||busy)return;
  setStatus('');setFailure('');
  try{await navigator.clipboard.writeText(data.link.https);setStatus('Link copied. Keep it private.');}
  catch{setFailure('Copy did not work here. Select the link to copy it.');}
 }
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main settings-wide notify-main compact-settings">
  <FrameControls {...controls}/>
  <PageHeading title="Calendar link" lede="Subscribe to your duties, bookings and other activities. Timed events have a one-hour reminder."/>
  {error&&<div className="notify-row">
   <span className="settings-text" role={error.kind==='off'?'status':'alert'}>{error.message}</span>
   {error.kind==='sign-in'&&<a className="ui-button ui-button-secondary" href="/sign-in">Sign in</a>}
   {error.kind==='retry'&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>void load()}>Try again</button>}
  </div>}
  <p className="ui-hint notify-status" role="status">{busy||status}</p>
  {failure&&<p className="settings-notice" role="alert">{failure}</p>}
  {!data&&!error&&<p className="ui-hint" role="status">Loading…</p>}
  {data&&!data.link&&<div className="settings-card">
   <p className="notify-note">Anyone with your link can view your calendar entries. Treat it like a password.</p>
   <div className="calendar-actions"><button type="button" ref={createButton} className="ui-button" disabled={Boolean(busy)} onClick={()=>void run('create','Your calendar link is ready.')}>Make my link</button></div>
  </div>}
  {data?.link&&<div className="settings-columns">
   <div>
     <div className="settings-card">
      <code className="calendar-link-text">{data.link.https}</code>
      <div className="calendar-actions">
       <a ref={addButton} className="ui-button" href={data.link.webcal} aria-disabled={Boolean(busy)} onClick={e=>{if(busy)e.preventDefault();}}>Add to calendar</a>
       <button type="button" className="ui-button ui-button-secondary" disabled={Boolean(busy)} onClick={()=>void copy()}>Copy</button>
      </div>
     </div>
     <p className="settings-notice"><CalendarDays size={18} aria-hidden="true"/><span>Anyone with your link can view your entries. Treat it like a password.
      {data.lastReadAt&&<small>Last checked {new Date(data.lastReadAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</small>}
     </span></p>
   </div>
   <div>
     <h2 className="settings-label">Manage link</h2>
     <div className="settings-card">
      <div className="notify-row"><span className="settings-text"><small id="calendar-reset-warning">The old link stops working. Add the new link to your calendar.</small></span>
       {confirmReset?<div className="notify-actions">
        <button type="button" className="ui-button" aria-describedby="calendar-reset-warning" disabled={Boolean(busy)} onClick={()=>void run('reset','A new link is ready. Add it to your calendar again.')}>Yes, reset</button>
        <button type="button" ref={cancelButton} className="ui-button ui-button-secondary" disabled={Boolean(busy)} onClick={()=>{restoreReset.current=true;setConfirmReset(false);}}>Cancel</button>
       </div>
        :<button type="button" ref={resetButton} aria-describedby="calendar-reset-warning" className="ui-button ui-button-secondary" disabled={Boolean(busy)} onClick={()=>setConfirmReset(true)}>Reset</button>}</div>
      <div className="notify-row"><span className="settings-text"><small>Stops calendar updates.</small></span>
       <button type="button" className="ui-button ui-button-secondary" disabled={Boolean(busy)||confirmReset} onClick={()=>void run('remove','Your calendar link is off.')}>Remove</button></div>
     </div>
   </div>
  </div>}
 </div></main>;
}
