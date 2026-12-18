'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {SCHEDULE_DAYS,type ScheduledView} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {Clock3,MessageCircle} from '../home-icons';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import {reminderLabel} from './save';
import type {Send} from './composer';
import './talk.css';

/** Loads the member's scheduled posts, refreshing on return to the page and when the next one goes out. */
export function useScheduled(){
 const [view,setView]=useState<ScheduledView|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useCallback(async()=>{
  try{
   const r=await fetch('/api/talk/scheduled',{cache:'no-store'});
   const d=await r.json().catch(()=>null);
   if(!r.ok||!Array.isArray(d?.items)){setError({status:r.status,text:d?.error??'Scheduled posts could not be opened.'});return;}
   setView(d as ScheduledView);setError(null);
  }catch{setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 useEffect(()=>{
  const next=Math.min(...(view?.items??[]).filter(i=>!i.notSent).map(i=>Date.parse(i.sendAt)));
  if(!Number.isFinite(next))return;
  // The database sends within a minute of the time; look again a little after that.
  const timer=window.setTimeout(()=>{if(document.visibilityState==='visible')void load();},Math.min(Math.max(next-Date.now()+75e3,5e3),2**31-1));
  return()=>window.clearTimeout(timer);
 },[view,load]);
 return {view,error,load};
}

const excerpt=(text:string,max=90)=>text.length>max?text.slice(0,max-1).trimEnd()+'…':text;

/** The Scheduled page: each waiting post with where and when it goes, and Cancel. */
export default function TalkScheduled(){
 const {view,error,load}=useScheduled();
 const [notice,setNotice]=useState('');
 async function cancel(id:string){
  const r=await fetch('/api/talk/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({op:'schedule.cancel',requestId:newRequestId(),scheduleId:id})}).catch(()=>null);
  const d=await r?.json().catch(()=>null);
  setNotice(r?.ok?'':d?.error??'This could not be cancelled.');
  await load();
 }
 if(!view)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening scheduled posts'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk/scheduled')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 if(!view.items.length)return <div className="talk-empty-box"><p>Nothing scheduled. Write a message, then tap the clock beside it to send it later.</p></div>;
 return <>
  {notice&&<p role="status" className="ui-notice" data-tone="warning">{notice}</p>}
  <ul className="ui-list talk-saved" aria-label="Scheduled posts">
   {view.items.map(i=>{
    const where=i.spaceKind==='group'?i.spaceName+' board':i.spaceName+' chat';
    const when=i.notSent==='access'?'Not sent: you can no longer post there':i.notSent==='limit'?'Not sent: the daily limit was reached':'Goes out '+reminderLabel(i.sendAt);
    return <li key={i.id} data-due={i.notSent?'true':undefined}>
     <Row href={'/talk/'+i.spaceId} lead={<IconBox><Clock3 size={20}/></IconBox>} title={excerpt(i.body)} detail={where+' · '+when} label={excerpt(i.body)+', in '+where+', '+when}/>
     <button type="button" className="ui-text-action talk-saved-done" onClick={()=>{void cancel(i.id);}} aria-label={(i.notSent?'Remove ':'Cancel ')+excerpt(i.body,40)}>{i.notSent?'Remove':'Cancel'}</button>
    </li>;
   })}
  </ul>
 </>;
}

type Choice='hour'|'morning'|'evening'|'pick';
const at=(d:Date,h:number)=>{const x=new Date(d);x.setHours(h,0,0,0);return x;};
function sendFor(c:Choice,picked:string,now=new Date()):Date|null{
 if(c==='hour')return new Date(now.getTime()+3600e3);
 if(c==='evening')return at(now,19);
 if(c==='morning'){const d=at(now,9);d.setDate(d.getDate()+1);return d;}
 const d=new Date(picked);return Number.isNaN(d.getTime())?null:d;
}
const pad=(n:number)=>String(n).padStart(2,'0');
const localInput=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Send what is in the composer later. Only the writer sees it until then. */
export function ScheduleSheet({draft,spaceId,send,notice,onDone,onClose}:{
 draft:{text:string;clear:()=>void}|null;spaceId:string;send:Send;notice:string;onDone:(text:string)=>void;onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [choice,setChoice]=useState<Choice>('morning'),[picked,setPicked]=useState(''),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
 const evening=new Date().getHours()<18;
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(draft&&!d.open){setChoice('morning');setProblem('');setPicked(localInput(at(new Date(Date.now()+864e5),9)));d.showModal();}
  if(!draft&&d.open)d.close();
 },[draft]);
 async function submit(){
  if(!draft||busy)return;
  const when=sendFor(choice,picked);
  if(!when||when.getTime()<Date.now()+60e3){setProblem('Choose a time at least a minute from now.');return;}
  setProblem('');setBusy(true);
  const done=await send('schedule.create',{spaceId,body:draft.text.trim(),sendAt:when.toISOString()});
  setBusy(false);
  if(done){draft.clear();onDone('Scheduled. It goes out '+reminderLabel(when.toISOString())+'.');onClose();}
 }
 const option=(value:Choice,label:string)=><label className="talk-forward-option">
  <input type="radio" name="talk-schedule" value={value} checked={choice===value} onChange={()=>setChoice(value)}/><span><strong>{label}</strong></span></label>;
 return <dialog ref={ref} className="ui-sheet talk-forward-sheet" aria-labelledby="talk-schedule-title" onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}>
  {draft&&<form className="ui-sheet-body" onSubmit={e=>{e.preventDefault();void submit();}}>
   <h2 id="talk-schedule-title" className="talk-forward-title">Send later</h2>
   <blockquote className="talk-forward talk-schedule-preview"><p className="talk-body">{excerpt(draft.text,240)}</p></blockquote>
   <p className="talk-forward-hint">Only you can see it until then, on the Scheduled page in Talk. Pictures, @names and pins are for sending now.</p>
   <fieldset className="talk-forward-to">
    <legend className="talk-forward-legend">Send it</legend>
    {option('hour','In 1 hour')}
    {evening&&option('evening','This evening, 7 PM')}
    {option('morning','Tomorrow morning, 9 AM')}
    {option('pick','Pick a time')}
   </fieldset>
   {choice==='pick'&&<label className="ui-field">Date and time
    <input className="ui-input" type="datetime-local" value={picked} min={localInput(new Date())} max={localInput(new Date(Date.now()+SCHEDULE_DAYS*864e5))} onChange={e=>setPicked(e.target.value)}/></label>}
   {(problem||notice)&&<p role="status" className="ui-notice talk-notice" data-tone="warning">{problem||notice}</p>}
   <div className="talk-edit-actions">
    <button type="submit" className="ui-button" disabled={busy}>{busy?'Scheduling…':'Schedule'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>
   </div>
  </form>}
 </dialog>;
}
