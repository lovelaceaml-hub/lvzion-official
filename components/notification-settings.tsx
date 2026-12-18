'use client';
import {useCallback,useEffect,useState} from 'react';
import {FrameControls} from './app-frame';
import {EmptyState,PageHeading} from './ui-kit';
import {Bell,CalendarDays} from './home-icons';
import {KINDS,deviceLabel,endpointKey,keyBytes,needsHomeScreen,parseState} from '../lib/notifications/contract';
import type {Kind,NotificationState,Preferences} from '../lib/notifications/contract';
import './appearance.css';
import './notification-settings.css';

const controls={title:'Notifications',left:{label:'Home',icon:'calendar' as const,href:'/members'},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

async function send(payload:unknown):Promise<Response>{
 return fetch('/api/notifications',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
}

/** An older offline-only worker may still be active: let the new one (it shows notifications) take over first. */
async function pushWorkerActive(registration:ServiceWorkerRegistration){
 await registration.update().catch(()=>{});
 const next=registration.installing??registration.waiting;
 if(next)await new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Worker did not start')),15000);
  const check=()=>{
   if(next.state==='installed')next.postMessage({type:'lvz-activate'});
   if(next.state==='activated'){clearTimeout(timer);resolve();}
   if(next.state==='redundant'){clearTimeout(timer);reject(new Error('Worker was replaced'));}
  };
  next.addEventListener('statechange',check);check();
 });
 await navigator.serviceWorker.ready;
}

/** Settings > Notifications: phone notifications for this phone, which kinds arrive, and lock screen details. */
export default function NotificationSettings(){
 const [state,setState]=useState<NotificationState|null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const [thisPhone,setThisPhone]=useState<string|null>(null),[thisKey,setThisKey]=useState<string|null>(null),[support,setSupport]=useState<'unknown'|'ok'|'home-screen'|'unsupported'|'blocked'>('unknown');
 const load=useCallback(async()=>{
  try{
   const response=await fetch('/api/notifications',{cache:'no-store',credentials:'same-origin'});
   const raw=await response.json();
   if(response.status===401){setError('Sign in to change your notifications.');return;}
   if(!response.ok){setError(raw?.error??'Notifications are unavailable right now.');return;}
   setState(parseState(raw));setError('');
  }catch{setError('Notifications are unavailable right now. Check your connection.');}
 },[]);
 useEffect(()=>{
  void load();
  const standalone=window.matchMedia('(display-mode: standalone)').matches||(navigator as {standalone?:boolean}).standalone===true;
  if(needsHomeScreen(navigator.userAgent,standalone)){setSupport('home-screen');return;}
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)||!window.isSecureContext){setSupport('unsupported');return;}
  if(Notification.permission==='denied'){setSupport('blocked');return;}
  setSupport('ok');
  void navigator.serviceWorker.getRegistration('/').then(r=>r?.pushManager.getSubscription()).then(s=>setThisPhone(s?.endpoint??null)).catch(()=>{});
 },[load]);

 useEffect(()=>{let live=true;if(!thisPhone){setThisKey(null);return;}void endpointKey(thisPhone).then(k=>{if(live)setThisKey(k);}).catch(()=>{});return()=>{live=false;};},[thisPhone]);

 async function apply(payload:unknown,done:string){
  setBusy(true);setStatus('');
  try{
   const response=await send(payload),raw=await response.json();
   if(!response.ok){setStatus(raw?.error??'That did not save. Please try again.');if(response.status===409)await load();return false;}
   setState(parseState(raw));setStatus(done);return true;
  }catch{setStatus('The connection dropped. Check below whether it saved.');return false;}
  finally{setBusy(false);}
 }
 async function turnOn(){
  if(!state?.push.publicKey||busy)return;
  setBusy(true);setStatus('');
  try{
   const permission=await Notification.requestPermission();
   if(permission!=='granted'){setSupport(permission==='denied'?'blocked':'ok');setStatus('Notifications were not allowed on this phone.');return;}
   const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
   await pushWorkerActive(registration);
   const subscription=await registration.pushManager.getSubscription()??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(state.push.publicKey)});
   const json=subscription.toJSON() as {endpoint:string;keys:{p256dh:string;auth:string}};
   setBusy(false);
   if(await apply({op:'subscribe',endpoint:json.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth,label:deviceLabel(navigator.userAgent)},'Phone notifications are on for this phone.'))setThisPhone(json.endpoint);
  }catch{setStatus('This phone could not turn notifications on. Try again, or add LV Zion to your Home Screen first.');}
  finally{setBusy(false);}
 }
 async function turnOff(){
  if(busy)return;
  try{
   const registration=await navigator.serviceWorker.getRegistration('/');
   const subscription=await registration?.pushManager.getSubscription();
   const endpoint=subscription?.endpoint??thisPhone;
   if(endpoint&&await apply({op:'unsubscribe',endpoint},'Phone notifications are off for this phone.'))setThisPhone(null);
   await subscription?.unsubscribe();
  }catch{setStatus('This phone could not turn notifications off. Try again.');}
 }
 function toggle(key:Kind|'showDetails',value:boolean){
  if(!state)return;
  const s:Preferences={...state.settings,[key]:value};
  const {version,...flags}=s;
  void apply({op:'save',expectedVersion:version,...flags},'Saved.');
 }

 // On only when this browser's own subscription is one of the member's listed phones.
 const on=Boolean(thisKey&&state?.devices.some(d=>d.key===thisKey));
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main notify-main">
  <FrameControls {...controls}/>
  <PageHeading title="Notifications" lede="Choose what reaches your phone. Everything also stays in the app under Home."/>
  {error&&<div className="ui-glass"><EmptyState icon={<Bell/>} title="Not available" role="alert">{error}{error.startsWith('Sign in')&&<> <a href="/sign-in?next=/settings/notifications">Sign in</a></>}</EmptyState></div>}
  {!state&&!error&&<p className="ui-hint" role="status">Loading your settings…</p>}
  {state&&<>
   <h2 className="settings-label">This phone</h2>
   <div className="settings-card notify-card">
    {!state.push.available?<p className="notify-note">Phone notifications are not turned on for LV Zion yet. You will see everything on Home in the meantime.</p>
     :support==='home-screen'?<p className="notify-note">On iPhone, add LV Zion to your Home Screen first: open it in Safari, tap Share, then Add to Home Screen. Then open it from the Home Screen and come back here. <a href="/install">How to install</a></p>
     :support==='unsupported'?<p className="notify-note">This browser cannot show notifications from LV Zion.</p>
     :support==='blocked'?<p className="notify-note">Notifications are blocked for LV Zion in this phone's settings. Allow them there, then come back.</p>
     :<div className="notify-row"><span className="settings-text"><strong>Phone notifications</strong><small>{on?'On for this phone':'Off for this phone'}</small></span>
      {on?<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void turnOff()}>Turn off</button>
       :<button type="button" className="ui-button" disabled={busy||support==='unknown'} onClick={()=>void turnOn()}>Turn on</button>}</div>}
    {on&&state.push.available&&<div className="notify-row"><span className="settings-text"><strong>Send a test</strong><small>Check that this phone shows LV Zion notifications</small></span>
     <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void apply({op:'test'},'A test is on its way.')}>Send</button></div>}
   </div>

   <h2 className="settings-label">What reaches your phone</h2>
   <div className="settings-card notify-card">
    {KINDS.filter(k=>!('managers'in k)||state.manages).map(k=><label key={k.key} className="notify-row notify-switch">
     <span className="settings-text"><strong>{k.name}</strong><small>{k.detail}</small></span>
     <input type="checkbox" role="switch" checked={state.settings[k.key]} disabled={busy} onChange={e=>toggle(k.key,e.target.checked)}/>
    </label>)}
   </div>

   <h2 className="settings-label">Lock screen</h2>
   <div className="settings-card notify-card">
    <label className="notify-row notify-switch">
     <span className="settings-text"><strong>Show details</strong><small>What and when, for your own duty, booking or hosting. Anything about other people always says only that something needs you.</small></span>
     <input type="checkbox" role="switch" checked={state.settings.showDetails} disabled={busy} onChange={e=>toggle('showDetails',e.target.checked)}/>
    </label>
   </div>

   {state.devices.length>0&&<><h2 className="settings-label">Your phones</h2>
    <div className="settings-card notify-card">{state.devices.map(d=><div key={d.id} className="notify-row">
     <span className="settings-text"><strong>{d.label}</strong><small>Added {new Date(d.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</small></span>
     <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void apply({op:'unsubscribe',id:d.id},'That phone will not get notifications any more.')}>Remove</button>
    </div>)}</div></>}

   <h2 className="settings-label">Calendar</h2>
   <div className="settings-card"><a className="settings-row" href="/settings/calendar"><span className="settings-tile" aria-hidden="true"><CalendarDays size={18}/></span>
    <span className="settings-text"><strong>Your calendar link</strong><small>Keep your phone's calendar up to date, with a reminder one hour before</small></span></a></div>
   <p className="ui-hint">No email is sent for these. <a href="/members">Back to Home</a></p>
  </>}
  <p className="ui-hint notify-status" role="status" aria-live="polite">{status}</p>
 </div></main>;
}
