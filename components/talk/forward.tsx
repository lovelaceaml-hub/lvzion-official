'use client';
import {useEffect,useRef,useState} from 'react';
import {MAX_TEXT,type Inbox,type InboxSpace,type Message} from '../../lib/talk/contract';
import type {Send} from './composer';
import {isGroupLeaderSpace} from './space-kind';

/**
 * Forward a message into another space the member can read (tk-f17). The card there always shows the original
 * as it is now, so an edit or a removal of the original shows on the card too. Files stay with the original.
 */
export default function ForwardSheet({message,spaceId,who,send,notice,onDone,onClose}:{
 message:Message|null;spaceId:string;who:string;send:Send;notice:string;onDone:(text:string)=>void;onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [spaces,setSpaces]=useState<InboxSpace[]|null>(null),[error,setError]=useState(''),[to,setTo]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(message&&!d.open){setTo('');setNote('');setError('');setSpaces(null);d.showModal();}
  if(!message&&d.open)d.close();
 },[message]);
 useEffect(()=>{
  if(!message)return;
  let live=true;
  fetch('/api/talk',{cache:'no-store'}).then(async r=>{
   const got=await r.json().catch(()=>null) as Inbox|null;
   if(!live)return;
   if(!r.ok||!got?.spaces){setError('Your conversations could not be loaded.');return;}
   setSpaces(got.spaces.filter(s=>s.id!==spaceId&&!isGroupLeaderSpace(s.kind)));
  }).catch(()=>{if(live)setError('Could not reach the server. Check your connection and try again.');});
  return()=>{live=false;};
 },[message,spaceId]);

 const target=spaces?.find(s=>s.id===to);
 async function submit(){
  if(!message||!target||busy)return;
  setBusy(true);
  const done=await send('message.forward',{messageId:message.id,spaceId:target.id,body:note.trim()||null},true);
  setBusy(false);
  if(done){onDone('Forwarded to '+target.name+'.');onClose();}
 }
 const files=message?.files.length??0;
 return <dialog ref={ref} className="ui-sheet talk-forward-sheet" aria-labelledby="talk-forward-title" onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}>
  {message&&<form className="ui-sheet-body" onSubmit={e=>{e.preventDefault();void submit();}}>
   <h2 id="talk-forward-title" className="talk-forward-title">Forward {who==='You'?'your':who+"'s"} message</h2>
   <blockquote className="talk-forward-preview">{message.body??(files?'Pictures or files':'Forwarded message')}</blockquote>
   {files>0&&<p className="talk-forward-hint">Pictures and files stay with the original. People who can open it there can see them.</p>}
   <fieldset className="talk-forward-to">
    <legend className="talk-forward-legend">Send to</legend>
    {error?<p role="alert" className="ui-notice" data-tone="warning">{error}</p>:spaces===null?<p role="status">Loading your conversations…</p>:
     spaces.length===0?<p className="talk-empty-box">There is no other conversation you can send this to.</p>:
     spaces.map(s=><label key={s.id} className="talk-forward-option">
      <input type="radio" name="talk-forward-to" value={s.id} checked={to===s.id} onChange={()=>setTo(s.id)}/>
      <span><strong>{s.name}</strong><small>{s.kind==='group'?'Group board':s.kind==='unit'?'Unit chat':'Department'}{s.groupName&&s.kind==='unit'?' · '+s.groupName:''}</small></span>
     </label>)}
   </fieldset>
   <label className="ui-field">Add a note (optional)
    <textarea className="ui-input" rows={2} maxLength={MAX_TEXT} value={note} onChange={e=>setNote(e.target.value)}/></label>
   {/* A failed forward explains itself here, not behind the sheet. */}
   {notice&&<p role="status" className="ui-notice talk-notice" data-tone="warning">{notice}</p>}
   {target&&<p className="talk-forward-hint" role="note">Everyone who can read {target.name} will see this message, who wrote it and where it came from. If it is removed where it came from, it disappears here too.</p>}
   <div className="talk-edit-actions">
    <button type="submit" className="ui-button" disabled={!target||busy}>{busy?'Forwarding…':'Forward'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>
   </div>
  </form>}
 </dialog>;
}
