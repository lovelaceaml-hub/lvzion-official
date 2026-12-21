'use client';
import {useEffect,useState} from 'react';
import './installation-panel.css';
import {ArrowRight,Check,ShieldCheck} from './home-icons';
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
export default function InstallationPanel(){
 const[event,setEvent]=useState<InstallEvent|null>(null),[installed,setInstalled]=useState(false),[offlineReady,setOfflineReady]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState<'install'|'offline'|null>(null);
 useEffect(()=>{
  setInstalled(window.matchMedia('(display-mode: standalone)').matches);
  const available=(e:Event)=>{e.preventDefault();setEvent(e as InstallEvent);};
  const done=()=>{setInstalled(true);setEvent(null);setMessage('');};
  window.addEventListener('beforeinstallprompt',available);window.addEventListener('appinstalled',done);
  return()=>{window.removeEventListener('beforeinstallprompt',available);window.removeEventListener('appinstalled',done);};
 },[]);
 async function install(){
  if(!event||busy)return;setBusy('install');setMessage('');
  try{await event.prompt();const result=await event.userChoice;setMessage(result.outcome==='accepted'?'Confirm the installation in your browser.':'Installation canceled. You can keep using this browser.');setEvent(null);}catch{setMessage('Use Add to Home Screen in your browser menu.');}finally{setBusy(null);}
 }
 async function offline(){
  if(busy)return;setBusy('offline');setMessage('');
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   if(!('serviceWorker'in navigator)||!window.isSecureContext)throw new Error('Unsupported');
   const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
   if(!registration.active){
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Timed out')),12000);})]);
   }
   setOfflineReady(true);setMessage('');
  }catch{setMessage('Couldn’t save the offline page. Check your connection and try again.');}finally{if(timer)clearTimeout(timer);setBusy(null);}
 }
 return <main className="lvz-install">
  <h1>{installed?'LV Zion is installed':'Install LV Zion'}</h1>
  {!installed&&<section aria-label="Installation">
   {event?<button type="button" className="ui-button" disabled={!!busy} onClick={()=>void install()}>{busy==='install'?'Opening installer…':'Install LV Zion'}</button>:<>
    <h2>iPhone or iPad</h2>
    <p>In Safari, choose <strong>Share</strong> → <strong>Add to Home Screen</strong>.</p>
    <h2>Android</h2>
    <p>In your browser menu, choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
   </>}
  </section>}
  <aside><ShieldCheck size={18}/><span>Installation doesn’t create an account. Your account permissions apply on every device.</span></aside>
  <section aria-labelledby="offline-guide">
   <h2 id="offline-guide">Offline page</h2>
   <p>Only the notice and icons are saved offline. Member data and unsent changes aren’t saved.</p>
   <button type="button" className="ui-button" aria-live="polite" disabled={!!busy||offlineReady} onClick={()=>void offline()}>
    {offlineReady?<><Check size={18}/>Offline page saved</>:busy==='offline'?'Saving…':'Save offline page'}
   </button>
  </section>
  <p className="lvz-install-message" role="status">{message}</p>
  <a className="lvz-install-back" href="/members">Go to Home <ArrowRight size={17}/></a>
 </main>;
}
