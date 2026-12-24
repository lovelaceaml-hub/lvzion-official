'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {FrameControls} from './app-frame';
import {PageHeading} from './ui-kit';
import {CalendarDays} from './home-icons';
import {KINDS,deviceLabel,endpointKey,keyBytes,needsHomeScreen,parseState} from '../lib/notifications/contract';
import type {Kind,NotificationState,Preferences} from '../lib/notifications/contract';
import './appearance.css';
import './notification-settings.css';
import {MY_WEEK} from '../lib/home/member-area';

const controls={title:'Notifications',left:{label:'My Week',icon:'calendar' as const,href:MY_WEEK},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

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
export default function NotificationSettings({talkSettingsAvailable}:{talkSettingsAvailable:boolean}){
 const [state,setState]=useState<NotificationState|null>(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[failure,setFailure]=useState(''),[busy,setBusy]=useState('');
 const writing=useRef(false);
 const [thisPhone,setThisPhone]=useState<string|null>(null),[thisKey,setThisKey]=useState<string|null>(null),[support,setSupport]=useState<'unknown'|'ok'|'home-screen'|'unsupported'|'blocked'|'error'>('unknown');
 const load=useCallback(async()=>{
  setError('');
  try{
   const response=await fetch('/api/notifications',{cache:'no-store',credentials:'same-origin'});
   const raw=await response.json().catch(()=>null);
   if(response.status===401){setState(null);setError('Sign in to change your notifications.');return;}
   if(!response.ok){setState(null);setError(raw?.error??'Notifications are unavailable right now.');return;}
   setState(parseState(raw));setError('');
  }catch{setState(null);setError('Notifications are unavailable right now. Check your connection.');}
 },[]);
 useEffect(()=>{
  void load();
  const standalone=window.matchMedia('(display-mode: standalone)').matches||(navigator as {standalone?:boolean}).standalone===true;
  if(needsHomeScreen(navigator.userAgent,standalone)){setSupport('home-screen');return;}
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)||!window.isSecureContext){setSupport('unsupported');return;}
  void navigator.serviceWorker.getRegistration('/').then(r=>r?.pushManager.getSubscription()).then(async subscription=>{
   if(subscription){
    setThisPhone(subscription.endpoint);
    setThisKey(await endpointKey(subscription.endpoint));
   }
   setSupport(Notification.permission==='denied'?'blocked':'ok');
  }).catch(()=>setSupport('error'));
 },[load]);

 // Back from the phone's own settings: the answer may have changed there.
 useEffect(()=>{
  const look=()=>{if(document.visibilityState==='visible'&&'Notification'in window)setSupport(now=>now==='ok'||now==='blocked'?Notification.permission==='denied'?'blocked':'ok':now);};
  document.addEventListener('visibilitychange',look);
  return()=>document.removeEventListener('visibilitychange',look);
 },[]);

 async function run(pending:string,action:()=>Promise<void>){
  if(writing.current)return;
  writing.current=true;
  setBusy(pending);setStatus('');setFailure('');
  try{await action();}
  catch{
   await load();
   setFailure('Could not confirm the change. Check the current settings before trying again.');
  }
  finally{writing.current=false;setBusy('');}
 }
 async function apply(payload:unknown,done:string){
  const response=await send(payload),raw=await response.json().catch(()=>null);
  if(!response.ok){
   if(response.status===409||response.status===401||response.status===403)await load();
   setFailure(response.status===409?'These settings changed on another device. Check the current choices and try again.':
    raw?.error??'That did not save. Please try again.');
   return false;
  }
  setState(parseState(raw));setStatus(done);return true;
 }
 function turnOn(){
  const publicKey=state?.push.publicKey;
  if(!publicKey)return;
  void run('Turning on…',async()=>{
   const permission=await Notification.requestPermission();
   if(permission!=='granted'){
    if(permission==='denied')setSupport('blocked');
    else setFailure('Not turned on yet. Press Turn on when you are ready.');
    return;
   }
   const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
   await pushWorkerActive(registration);
   const subscription=await registration.pushManager.getSubscription()??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
   const json=subscription.toJSON() as {endpoint:string;keys:{p256dh:string;auth:string}};
   setThisKey(await endpointKey(json.endpoint));
   setThisPhone(json.endpoint);
   await apply({op:'subscribe',endpoint:json.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth,label:deviceLabel(navigator.userAgent)},'Phone notifications are on for this phone.');
  });
 }
 function turnOff(){
  if(!thisPhone)return;
  // Keep the browser subscription reusable. The member's server registration controls delivery.
  void run('Turning off…',async()=>{await apply({op:'unsubscribe',endpoint:thisPhone},'Phone notifications are off for this phone.');});
 }
 function toggle(key:Kind|'showDetails',value:boolean){
  if(!state)return;
  const s:Preferences={...state.settings,[key]:value};
  const {version,...flags}=s;
  void run('Saving…',async()=>{await apply({op:'save',expectedVersion:version,...flags},'Saved.');});
 }

 // On only when this browser's own subscription is one of the member's listed phones.
 const currentDevice=thisKey?state?.devices.find(d=>d.key===thisKey):undefined;
 const otherDevices=state?.devices.filter(d=>d!==currentDevice)??[];
 const available=Boolean(state?.push.available&&state.push.publicKey);
 const pending=Boolean(busy);
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main settings-wide notify-main compact-settings">
  <FrameControls {...controls}/>
  <PageHeading title="Notifications"/>
  {error&&<div className="notify-row">
   <span className="settings-text" role="alert">{error}</span>
   {error.startsWith('Sign in')?<a className="ui-button ui-button-secondary" href="/sign-in">Sign in</a>:
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>void load()}>Try again</button>}
  </div>}
  {!state&&!error&&<p className="ui-hint" role="status">Loading your settings…</p>}
  <p className="ui-hint notify-status" role="status">{busy||status}</p>
  {failure&&<p className="settings-notice" role="alert">{failure}</p>}
  {state&&<>
   <div className="settings-columns">
    <div>
     <h2 className="settings-label">This phone</h2>
     <div className="settings-card">
      {currentDevice&&<div className="notify-row">
       <span className="settings-text"><strong>{available&&support==='ok'?'On':'Registered'}</strong></span>
       <button type="button" className="ui-button ui-button-secondary" disabled={pending} onClick={turnOff}>Turn off</button>
      </div>}
      {!available?<p className="notify-note">Phone delivery is off for LV Zion. You can still save your preferences.</p>
       :support==='home-screen'?<p className="notify-note">Add LV Zion to your Home Screen, then open it there to turn on alerts. <a href="/install">How to install</a></p>
       :support==='unsupported'?<p className="notify-note">This browser cannot show LV Zion notifications.</p>
       :support==='blocked'?<p className="notify-note" role="status">Notifications are blocked on this phone. Open the phone’s Settings, then Notifications, then LV Zion, and allow them.</p>
       :support==='error'?<p className="notify-note">Could not check this phone. Reload to try again.</p>
       :support==='unknown'?<p className="notify-note" role="status">Checking this phone…</p>
       :!currentDevice?<div className="notify-row"><span className="settings-text"><strong>Off</strong><small>Hear the evening before your duty, and when it changes. When your phone asks, choose Allow.</small></span>
        <button type="button" className="ui-button" disabled={pending} onClick={turnOn}>Turn on</button></div>:null}
      {available&&currentDevice&&support==='ok'&&<div className="notify-row">
       <span className="settings-text"><strong>Test notification</strong><small>Goes to your registered devices</small></span>
       <button type="button" className="ui-button ui-button-secondary" disabled={pending} onClick={()=>void run('Queuing test…',async()=>{
        await apply({op:'test'},'Test queued.');
       })}>Send</button>
      </div>}
     </div>

     <h2 className="settings-label">Alerts</h2>
     <div className="settings-card">
      {KINDS.filter(k=>!('managers'in k)||state.manages).map(k=><label key={k.key} className="notify-row notify-switch">
       <span className="settings-text"><strong>{k.name}</strong><small>{k.detail}</small></span>
       <input type="checkbox" role="switch" checked={state.settings[k.key]} disabled={pending} onChange={e=>toggle(k.key,e.target.checked)}/>
      </label>)}
     </div>

    </div>
    <div>
     <h2 className="settings-label">Lock screen</h2>
     <div className="settings-card">
      <label className="notify-row notify-switch">
       <span className="settings-text"><strong>Show details</strong><small>Show times and details for your own duties, bookings and hosting. Alerts about others stay generic.</small></span>
       <input type="checkbox" role="switch" checked={state.settings.showDetails} disabled={pending} onChange={e=>toggle('showDetails',e.target.checked)}/>
      </label>
      {talkSettingsAvailable&&<p className="notify-note">
       Ordinary Talk message text requires Show details and the preview switch in <a href="/talk/settings">Talk settings</a>.
       {' '}Leader room, prayer, care, student and review alerts stay generic.
      </p>}
     </div>

     {otherDevices.length>0&&<><h2 className="settings-label">Other devices</h2>
      <div className="settings-card">{otherDevices.map(d=><div key={d.id} className="notify-row">
       <span className="settings-text"><strong>{d.label}</strong><small>Added {new Date(d.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</small></span>
       <button type="button" className="ui-button ui-button-secondary" disabled={pending} aria-label={'Remove '+d.label} onClick={()=>void run('Removing device…',async()=>{await apply({op:'unsubscribe',id:d.id},'Device removed.');})}>Remove</button>
      </div>)}</div></>}

     <h2 className="settings-label">Calendar</h2>
     <div className="settings-card"><a className="settings-row" href="/settings/calendar"><span className="settings-tile" aria-hidden="true"><CalendarDays size={18}/></span>
      <span className="settings-text"><strong>Calendar link</strong></span></a></div>
    </div>
   </div>
  </>}
 </div></main>;
}
