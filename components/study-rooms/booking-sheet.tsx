'use client';
import {useEffect,useRef,useState} from 'react';
import {X} from '../home-icons';
import {PRIVATE_CONTACT,bookingResources,clock,needsGroup,noticeSentence,purposeLabel,resourceNames,validReason} from '../../lib/study-rooms/domain';
import type {Booking,BookingCommand,Schedule} from '../../lib/study-rooms/domain';
import {longDay} from './parts';
import {LinkedContact} from './contact-choice';

type Props={booking:Booking|null;schedule:Schedule;submit:(command:BookingCommand)=>Promise<void>;onClose:()=>void;
 /** Starts a priority booking for this booking's time. Shown only when priority booking is on. */onPriority?:(booking:Booking)=>void};

/**
 * What a tap on a booked time shows. A placed member sees the short name and purpose (Anthony, 2026-12-17);
 * a room manager also sees the full detail, keeps a private note and can release the booking with a reason.
 */
export function BookingSheet({booking:b,schedule:s,submit,onClose,onPriority}:Props){
 const dialog=useRef<HTMLDialogElement>(null),releaseReason=useRef<HTMLInputElement>(null),requestId=useRef('');
 const [note,setNote]=useState(''),[savedNote,setSavedNote]=useState(''),[reason,setReason]=useState(''),[releasing,setReleasing]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{
  if(!b)return;
  setNote(b.note??'');setSavedNote(b.note??'');setReason('');setReleasing(false);setError('');setMessage('');requestId.current=crypto.randomUUID();
  if(!dialog.current?.open)dialog.current?.showModal();
 },[b]);
 useEffect(()=>{if(releasing)releaseReason.current?.focus();},[releasing]);
 if(!b)return <dialog ref={dialog} className="ui-sheet sr-dialog" aria-label="Booking" onClose={onClose}/>;

 const names=resourceNames(s.resources,bookingResources(b),'Resource');
 const live=b.state==='confirmed'&&(b.day>s.today||b.end>s.nowMinute);
 const canRelease=s.canManage&&!b.mine&&!b.hold&&live;
 const canPriority=!!onPriority&&!!s.takeover&&!needsGroup(s)&&!b.mine&&!b.hold&&b.state==='confirmed'&&b.purpose!=='contact';
 const who=b.hold?'Unavailable':b.mine?'Your booking':b.label;

 async function run(command:BookingCommand,done:string){
  setBusy(true);setError('');setMessage('');
  try{await submit(command);setMessage(done);requestId.current=crypto.randomUUID();return true;}
  catch(e){setError(e instanceof Error?e.message:'That could not be saved.');return false;}
  finally{setBusy(false);}
 }
 async function saveNote(){if(await run({requestId:requestId.current,action:'note',bookingId:b!.id,note},note.trim()?'Note saved.':'Note removed.'))setSavedNote(note.trim());}
 async function release(){if(await run({requestId:requestId.current,action:'release',bookingId:b!.id,reason,expectedVersion:b!.version??1},'Booking released. The member is told.'))setReleasing(false);}

 return <dialog ref={dialog} className="ui-sheet sr-dialog sr-booking-sheet" aria-label={`${who}, ${names}`} onClose={onClose} onCancel={e=>{if(busy)e.preventDefault();}}><div className="ui-sheet-body">
  <div className="sr-sheet-head">
   <p className="ui-eyebrow">{names}</p>
   <button type="button" disabled={busy} className="ui-button ui-button-quiet sr-close" aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button>
  </div>
  <h2>{who}</h2>
  <p className="ui-hint">{longDay(b.day)}, {clock(b.start)} to {clock(b.end)}</p>
  {error&&<p role="alert" className="ui-notice sr-error" data-tone="danger">{error}</p>}
  {message&&<p role="status" className="ui-notice sr-success" data-tone="success">{message}</p>}
  {(b.purpose||b.detail)&&<dl className="ui-pairs sr-summary">
   {b.purpose&&<><dt>Purpose</dt><dd>{purposeLabel(b.purpose)}</dd></>}
   {b.contact?<><dt>Your contact</dt><dd><LinkedContact contact={b.contact}/></dd></>:null}
   {b.detail&&!(b.contact&&b.detail===PRIVATE_CONTACT)&&<><dt>{b.hold?'Reason':b.purpose==='other'?'For':'Detail'}</dt><dd>{b.detail}</dd></>}
  </dl>}
  {!b.mine&&!b.hold&&!s.canManage&&!b.shared&&<p className="ui-hint">Booked by another member.</p>}
  {s.canManage&&!b.hold&&<form className="sr-note" onSubmit={e=>{e.preventDefault();void saveNote();}}>
   <label className="ui-field">Note for room managers<textarea className="ui-input" rows={2} maxLength={1000} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
   <p className="ui-hint sr-field-note">Only room managers see this note.</p>
   <button className="ui-button ui-button-secondary" disabled={busy||note.trim()===savedNote}>Save note</button>
  </form>}
  {canRelease&&!releasing&&<button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy} onClick={()=>setReleasing(true)}>Release this booking</button>}
  {canRelease&&releasing&&<div className="sr-release">
   <p className="ui-hint">{b.day===s.today&&b.start<s.nowMinute?'It is under way, so it ends at the next half-hour.':'It is cancelled.'} The member is told, with your reason.</p>
   <label className="ui-field">Reason<input ref={releaseReason} className="ui-input" required minLength={5} maxLength={240} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
   <div className="sr-sheet-actions">
    <button type="button" className="ui-button ui-button-danger ui-button-block" disabled={busy||!validReason(reason)} onClick={()=>{void release();}}>Confirm release</button>
    <button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy} onClick={()=>setReleasing(false)}>Keep booking</button>
   </div>
  </div>}
  {canPriority&&<div className="sr-priority-offer">
   <p className="ui-hint">Need this time for a Contact or New Member? When every room is taken, a lower booking gives way: it moves to a free room if it can.</p>
   <button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy} onClick={()=>{const target=b;dialog.current?.close();onPriority!(target);}}>Ask for this time</button>
  </div>}
 </div></dialog>;
}

/** What happened to your bookings, newest first, until you dismiss it. */
export function NoticeList({schedule:s,submit,onReserve}:{schedule:Schedule;submit:(command:BookingCommand)=>Promise<void>;onReserve:(day:string)=>void}){
 const [busy,setBusy]=useState('');
 const [error,setError]=useState<{id:string;message:string}|null>(null);
 const notices=s.notices??[];
 if(!notices.length)return null;
 return <section className="sr-notices" aria-label="Changes to your bookings">
  {notices.map(n=><article key={n.id} className="ui-notice sr-notice" data-tone="warning">
   <p>{noticeSentence(n)}</p>
   {n.reason&&<p className="sr-notice-reason">Reason: {n.reason}</p>}
   {error?.id===n.id&&<p role="alert" className="sr-notice-reason">{error.message}</p>}
   <div className="sr-notice-actions">
    {n.day>=s.today&&!needsGroup(s)&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>onReserve(n.day)}>Reserve another time</button>}
    <button type="button" className="ui-button ui-button-quiet" disabled={Boolean(busy)} onClick={()=>{setBusy(n.id);setError(null);void submit({requestId:crypto.randomUUID(),action:'notice_seen',noticeId:n.id}).catch(()=>setError({id:n.id,message:'Could not dismiss this notice. Try again.'})).finally(()=>setBusy(''));}}>{busy===n.id?'Dismissing…':'Dismiss'}</button>
   </div>
  </article>)}
 </section>;
}
