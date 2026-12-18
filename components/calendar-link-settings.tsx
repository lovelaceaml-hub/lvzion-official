'use client';
import {useCallback,useEffect,useState} from 'react';
import {FrameControls} from './app-frame';
import {EmptyState,PageHeading} from './ui-kit';
import {CalendarDays} from './home-icons';
import './appearance.css';
import './notification-settings.css';

type Link={link:{https:string;webcal:string}|null;createdAt:string|null;lastReadAt:string|null};
const controls={title:'Calendar link',left:{label:'Home',icon:'calendar' as const,href:'/members'},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

/** Settings > Calendar link (docs/notifications/PRIVACY.md section 3): Copy, Add to calendar, Reset, Remove. */
export default function CalendarLinkSettings(){
 const [data,setData]=useState<Link|null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[confirmReset,setConfirmReset]=useState(false);
 const load=useCallback(async()=>{
  try{
   const response=await fetch('/api/calendar-link',{cache:'no-store',credentials:'same-origin'}),raw=await response.json();
   if(response.status===401){setError('Sign in to see your calendar link.');return;}
   if(!response.ok){setError(raw?.error??'Your calendar link is unavailable right now.');return;}
   setData(raw as Link);setError('');
  }catch{setError('Your calendar link is unavailable right now. Check your connection.');}
 },[]);
 useEffect(()=>{void load();},[load]);
 async function run(op:'create'|'reset'|'remove',done:string){
  if(busy)return;setBusy(true);setStatus('');setConfirmReset(false);
  try{
   const response=await fetch('/api/calendar-link',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({op})});
   const raw=await response.json();
   if(!response.ok){setStatus(raw?.error??'That did not work. Please try again.');return;}
   setData(raw as Link);setStatus(done);
  }catch{setStatus('The connection dropped. Reload to check whether it changed.');}
  finally{setBusy(false);}
 }
 async function copy(){
  if(!data?.link)return;
  try{await navigator.clipboard.writeText(data.link.https);setStatus('Link copied. Keep it private.');}
  catch{setStatus('Copy did not work here. Press and hold the link to copy it.');}
 }
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main notify-main">
  <FrameControls {...controls}/>
  <PageHeading title="Calendar link" lede="Your duties, room bookings, the mornings you host prayer and anything an app schedules for you, kept current in your phone's calendar with a reminder one hour before."/>
  {error&&<div className="ui-glass"><EmptyState icon={<CalendarDays/>} title="Not available" role="alert">{error}</EmptyState></div>}
  {!data&&!error&&<p className="ui-hint" role="status">Loading…</p>}
  {data&&!data.link&&<div className="settings-card notify-card">
   <p className="notify-note">You do not have a calendar link yet. It is private to you: only your own things are in it, and no names of other people.</p>
   <div className="calendar-actions"><button type="button" className="ui-button" disabled={busy} onClick={()=>void run('create','Your calendar link is ready.')}>Make my link</button></div>
  </div>}
  {data?.link&&<>
   <div className="settings-card notify-card">
    <code className="calendar-link-text">{data.link.https}</code>
    <div className="calendar-actions">
     <a className="ui-button" href={data.link.webcal}>Add to calendar</a>
     <button type="button" className="ui-button ui-button-secondary" onClick={()=>void copy()}>Copy</button>
    </div>
   </div>
   <p className="ui-hint">Anyone who has this link can see these entries, so treat it like a password. {data.lastReadAt?'Your calendar last checked it '+new Date(data.lastReadAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'.':'No calendar has used it yet.'}</p>
   <h2 className="settings-label">If you shared it by mistake</h2>
   <div className="settings-card notify-card">
    <div className="notify-row"><span className="settings-text"><strong>Reset</strong><small>Makes a new link. The old one stops working; add the new one to your calendar again.</small></span>
     {confirmReset?<button type="button" className="ui-button" disabled={busy} onClick={()=>void run('reset','A new link is ready. Add it to your calendar again.')}>Yes, reset</button>
      :<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>setConfirmReset(true)}>Reset</button>}</div>
    <div className="notify-row"><span className="settings-text"><strong>Remove</strong><small>Turns the link off. Your calendar stops updating.</small></span>
     <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void run('remove','Your calendar link is off.')}>Remove</button></div>
   </div>
  </>}
  <p className="ui-hint notify-status" role="status" aria-live="polite">{status}</p>
 </div></main>;
}
