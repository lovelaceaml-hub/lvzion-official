'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Bell} from '../home-icons';
import Picker from '../picker';
import {EmptyState} from '../ui-kit';
import {newRequestId} from '../gospel-planning/shared';
import {signInFrom} from '../../lib/sign-in-return';
import {spaceTitle,type TalkNotificationLevel} from '../../lib/talk/contract';
import {isTalkQuietHours,type TalkQuietHours,type TalkSettingsView} from '../../lib/talk/settings';
import {useTalkRefresh} from './use-talk-refresh';
import './talk.css';
import './settings.css';

const levels=[
 {value:'everything',label:'Everything'},
 {value:'for_me',label:'For me'},
 {value:'muted',label:'Muted'},
];
const defaultWindow={enabled:false,start:'21:00',end:'07:00'};
const settingsPath='/api/talk/settings';

export default function TalkSettings(){
 const [view,setView]=useState<TalkSettingsView|null>(null);
 const [quiet,setQuiet]=useState(defaultWindow);
 const [error,setError]=useState<{status:number;message:string}|null>(null);
 const [pending,setPending]=useState(false);
 const [notice,setNotice]=useState<{text:string;error?:boolean}|null>(null);

 const write=useRef<{controller:AbortController;spaceId?:string}|null>(null);
 const confirmedQuiet=useRef<typeof defaultWindow|null>(null);

 const cancelWrite=useCallback(()=>{
  write.current?.controller.abort();
  write.current=null;
  setPending(false);
  setNotice(null);
 },[]);

 const load=useTalkRefresh(useCallback(async(signal:AbortSignal)=>{
  setView(null);
  setError(null);
  setNotice(null);
  try{
   const response=await fetch(settingsPath,{cache:'no-store',signal});
   const data=await response.json().catch(()=>null);
   if(signal.aborted)return false;
   if(!response.ok||!data){
    cancelWrite();
    confirmedQuiet.current=null;
    setError({status:response.status,message:data?.error??'Talk settings could not be opened.'});
    return false;
   }
   const next=data as TalkSettingsView;
   const spaceId=write.current?.spaceId;
   if(spaceId&&!next.spaces?.some(space=>space.id===spaceId))cancelWrite();
   const previous=confirmedQuiet.current;
   const times={enabled:next.quietHours?.enabled??false,start:next.quietHours?.start??defaultWindow.start,end:next.quietHours?.end??defaultWindow.end};
   setQuiet(draft=>previous&&(draft.enabled!==previous.enabled||draft.start!==previous.start||draft.end!==previous.end)?draft:times);
   confirmedQuiet.current=times;
   setView(next);
   return true;
  }catch{
   if(signal.aborted)return false;
   cancelWrite();
   confirmedQuiet.current=null;
   setError({status:0,message:'Could not reach the server. Check your connection and try again.'});
   return false;
  }
 },[cancelWrite]));

 useEffect(()=>()=>write.current?.controller.abort(),[]);

 async function save(path:string,command:object,success:string,spaceId?:string){
  if(pending||write.current||!view)return;
  const controller=new AbortController();
  write.current={controller,spaceId};
  setPending(true);
  setNotice(null);
  try{
   const response=await fetch(path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(command),signal:controller.signal});
   const data=await response.json().catch(()=>null);
   if(controller.signal.aborted)return;
   if(response.ok||[401,403,404,409,503].includes(response.status)){
    if(!await load()||controller.signal.aborted)return;
   }
   setNotice(response.ok?{text:success}:{text:data?.error??'This setting could not be saved. Try again.',error:true});
  }catch{
   if(!controller.signal.aborted)setNotice({text:'This setting could not be saved. Check your connection and try again.',error:true});
  }finally{
   if(write.current?.controller===controller){
    write.current=null;
    setPending(false);
   }
  }
 }

 function changeLevel(spaceId:string,level:TalkNotificationLevel){
  void save('/api/talk/command',{op:'space.level',requestId:newRequestId(),spaceId,level},'Space level saved.',spaceId);
 }
 function changeOrdinaryText(enabled:boolean){
  void save(settingsPath,{op:'ordinary-text',enabled},enabled?'Talk opt-in saved.':'Talk opt-in turned off.');
 }
 function enableSharedDetails(){
  void save(settingsPath,{op:'enable-shared-details'},'Show details enabled.');
 }
 function saveQuietHours(){
  const draft:TalkQuietHours=quiet;
  if(!isTalkQuietHours(draft)){
   setNotice({text:'Choose different start and end times.',error:true});
   return;
  }
  void save(settingsPath,{op:'quiet-hours',...draft},'Quiet hours saved.');
 }

 if(!view)return <div className="ui-glass talk-empty">
  <EmptyState icon={<Bell/>} title={error?'Talk settings unavailable':'Opening Talk settings'} role="status"
   action={error?.status===401?<a className="ui-button" href={signInFrom('/talk/settings')}>Sign in</a>
    :error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>
   {error?.message??'One moment…'}
  </EmptyState>
 </div>;

 const quietChanged=quiet.enabled!==view.quietHours?.enabled||
  quiet.start!==(view.quietHours?.start??defaultWindow.start)||quiet.end!==(view.quietHours?.end??defaultWindow.end);
 return <>
  <p className="talk-setting-status" role="status" data-error={notice?.error||undefined}>{pending?'Saving…':notice?.text??''}</p>
  <div className="talk-settings-grid">
   <section aria-labelledby="talk-space-levels">
    <h2 className="ui-section-title" id="talk-space-levels">Space levels</h2>
    {view.spaces===null?<p className="talk-empty-box">Space levels are unavailable right now.</p>:view.spaces.length===0?
     <p className="talk-empty-box">Your spaces will appear here when you can access them.</p>:<>
      <p className="talk-setting-detail">For me includes mentions, replies to you, asks and announcements. Muted keeps unread counts in Talk.</p>
      {view.spaces.map(space=><div className="talk-setting-card talk-setting-space" key={space.id}>
       <strong>{spaceTitle(space.kind,space.name)}</strong>
       <Picker hideLabel label={'Notification level for '+spaceTitle(space.kind,space.name)} value={space.level}
        options={levels} onChange={value=>changeLevel(space.id,value as TalkNotificationLevel)} disabled={pending}/>
      </div>)}
     </>}
   </section>
   <section aria-labelledby="talk-phone-alerts">
    <h2 className="ui-section-title" id="talk-phone-alerts">Phone alerts</h2>
    <div className="talk-setting-card">
     {view.ordinaryText===null||view.showDetails===null?<p className="talk-setting-detail">Talk message previews are unavailable right now.</p>:
      <label className="talk-setting-toggle"><input type="checkbox" checked={view.ordinaryText} disabled={pending||(!view.showDetails&&!view.ordinaryText)}
       onChange={event=>changeOrdinaryText(event.target.checked)}/>Show ordinary Talk message text</label>}
     <p className="talk-setting-detail">Generic by default. Ordinary message text also requires Show details in Notifications. Prayer, care, student and review alerts stay generic.</p>
     {view.showDetails===false&&<>
      <p className="talk-setting-detail">Talk alerts stay generic until you enable Show details and opt in here. Show details applies to all phone notifications.</p>
      <button type="button" className="ui-button ui-button-secondary" disabled={pending} onClick={enableSharedDetails}>Enable Show details</button>
     </>}
     <a className="ui-text-action" href="/settings/notifications">Notifications settings</a>
    </div>
    {view.quietHours===null?<p className="talk-empty-box">Quiet hours are unavailable right now.</p>:
     <form className="talk-setting-card" onSubmit={event=>{event.preventDefault();saveQuietHours();}}>
      <label className="talk-setting-toggle"><input type="checkbox" checked={quiet.enabled} disabled={pending}
       onChange={event=>setQuiet({...quiet,enabled:event.target.checked})}/>Quiet hours</label>
      <p className="talk-setting-detail">Times are in Las Vegas. Quieted alerts stay in Activity and are skipped for phone delivery, including after quiet hours end.</p>
      {quiet.enabled&&<div className="talk-setting-window">
       <label className="ui-field">From<input className="ui-input" type="time" value={quiet.start} required disabled={pending}
        onChange={event=>setQuiet({...quiet,start:event.target.value})}/></label>
       <label className="ui-field">Until<input className="ui-input" type="time" value={quiet.end} required disabled={pending}
        onChange={event=>setQuiet({...quiet,end:event.target.value})}/></label>
      </div>}
      <button type="submit" className="ui-button ui-button-secondary" disabled={pending||!quietChanged}>Save quiet hours</button>
     </form>}
    <h2 className="ui-section-title">Lock-screen example</h2>
    <div className="talk-empty-box"><strong>Talk</strong><p>New activity in Talk.</p></div>
   </section>
  </div>
 </>;
}
