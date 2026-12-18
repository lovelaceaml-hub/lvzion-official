'use client';
import {useEffect,useRef,useState} from 'react';
import {type Message} from '../../lib/talk/contract';
import type {Send} from './composer';

type Choice='none'|'hour'|'evening'|'morning'|'pick';
const at=(d:Date,h:number)=>{const x=new Date(d);x.setHours(h,0,0,0);return x;};
/** The local time for a reminder choice, worked out on the phone so it follows the member's own clock. */
function remindFor(choice:Choice,picked:string,now=new Date()):Date|null{
 if(choice==='hour')return new Date(now.getTime()+3600e3);
 if(choice==='evening')return at(now,20);
 if(choice==='morning'){const d=at(now,9);d.setDate(d.getDate()+1);return d;}
 if(choice==='pick'){const d=new Date(picked);return Number.isNaN(d.getTime())?null:d;}
 return null;
}
const pad=(n:number)=>String(n).padStart(2,'0');
const localInput=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** "today at 5:00 PM" or "Saturday, December 19 at 9:00 AM" on the phone's own clock, the same clock the times are picked on. */
export function reminderLabel(iso:string,now=new Date()):string{
 const d=new Date(iso),day=(x:Date)=>x.toLocaleDateString('en-CA');
 return (day(d)===day(now)?'today':d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}))+' at '+d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
}

/** Save a message for later, with an optional reminder. Only the member sees what they saved. */
export default function SaveSheet({message,send,notice,onDone,onClose}:{
 message:Message|null;send:Send;notice:string;onDone:(text:string)=>void;onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [choice,setChoice]=useState<Choice>('none'),[picked,setPicked]=useState(''),[busy,setBusy]=useState(false);
 const evening=new Date().getHours()<19;
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(message&&!d.open){
   setChoice(message.remindAt?'pick':'none');
   setPicked(localInput(message.remindAt?new Date(message.remindAt):new Date(Date.now()+3600e3)));
   d.showModal();
  }
  if(!message&&d.open)d.close();
 },[message]);
 async function submit(){
  if(!message||busy)return;
  const when=remindFor(choice,picked);
  if(choice!=='none'&&!when)return;
  setBusy(true);
  const done=await send('message.save',{messageId:message.id,saved:true,remindAt:when?when.toISOString():null});
  setBusy(false);
  if(done){onDone(when?'Saved. Reminder '+reminderLabel(when.toISOString())+'.':'Saved for later.');onClose();}
 }
 const option=(value:Choice,label:string)=><label className="talk-forward-option">
  <input type="radio" name="talk-remind" value={value} checked={choice===value} onChange={()=>setChoice(value)}/><span><strong>{label}</strong></span></label>;
 return <dialog ref={ref} className="ui-sheet talk-forward-sheet" aria-labelledby="talk-save-title" onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}>
  {message&&<form className="ui-sheet-body" onSubmit={e=>{e.preventDefault();void submit();}}>
   <h2 id="talk-save-title" className="talk-forward-title">{message.saved?'Change reminder':'Save for later'}</h2>
   <p className="talk-forward-hint">Only you can see what you save. Saved messages are on the Saved page in Talk.</p>
   <fieldset className="talk-forward-to">
    <legend className="talk-forward-legend">Remind me</legend>
    {option('none','No reminder')}
    {option('hour','In 1 hour')}
    {evening&&option('evening','This evening, 8 PM')}
    {option('morning','Tomorrow morning, 9 AM')}
    {option('pick','Pick a time')}
   </fieldset>
   {choice==='pick'&&<label className="ui-field">Date and time
    <input className="ui-input" type="datetime-local" value={picked} min={localInput(new Date())} onChange={e=>setPicked(e.target.value)}/></label>}
   {notice&&<p role="status" className="ui-notice talk-notice" data-tone="warning">{notice}</p>}
   <div className="talk-edit-actions">
    <button type="submit" className="ui-button" disabled={busy}>{busy?'Saving…':'Save'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>
   </div>
  </form>}
 </dialog>;
}
