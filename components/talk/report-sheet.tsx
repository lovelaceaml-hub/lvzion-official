'use client';

import {createContext,useContext,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {parseReportSubmission,reportReceipt} from '../../lib/talk/moderation';

const ReportingEnabled=createContext(false);
export const useTalkReporting=()=>useContext(ReportingEnabled);

export function TalkReporting({enabled,children}:{enabled:boolean;children:ReactNode}){
 return <ReportingEnabled.Provider value={enabled}>{children}</ReportingEnabled.Provider>;
}

const reasons=['Personal information','Harassment or disrespect','Something else'] as const;
const detailLimit=280;

export default function ReportSheet({messageId,onClose,onSubmitted,onUnavailable}:{
 messageId:string;onClose:()=>void;onSubmitted:()=>void;onUnavailable:()=>void;
}){
 const sheet=useRef<HTMLDialogElement>(null),active=useRef<AbortController|null>(null);
 const title=useId(),disclosure=useId(),hint=useId();
 const [reason,setReason]=useState(''),[details,setDetails]=useState(''),[error,setError]=useState('');
 const [busy,setBusy]=useState(false);

 useLayoutEffect(()=>{
  const dialog=sheet.current;
  dialog?.showModal();
  return()=>{dialog?.close();};
 },[]);
 useEffect(()=>()=>{active.current?.abort();},[]);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(active.current)return;
  if(reason==='Something else'&&!details.trim()){setError('Add details for Something else.');return;}
  const submission=parseReportSubmission({messageId,reason:[reason,details.trim()].filter(Boolean).join(' · ')});
  if(!submission||!reasons.some(option=>option===reason)){setError('Choose a reason and check your details.');return;}
  const request=new AbortController();
  active.current=request;setBusy(true);setError('');
  try{
   const response=await fetch('/api/talk/reports',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(submission),signal:request.signal});
   if(request.signal.aborted)return;
   if([401,403,404].includes(response.status)){onUnavailable();return;}
   const receipt=await response.json().catch(()=>null);
   if(request.signal.aborted)return;
   if(response.ok&&reportReceipt(receipt)){onSubmitted();return;}
   setError('The report could not be sent. Try again.');
  }catch{if(!request.signal.aborted)setError('The report could not be sent. Try again.');}
  finally{if(active.current===request){active.current=null;if(!request.signal.aborted)setBusy(false);}}
 }
 function cancel(){
  active.current?.abort();
  onClose();
 }
 return <dialog ref={sheet} className="ui-sheet talk-report-sheet" aria-labelledby={title} aria-describedby={disclosure}
  onCancel={event=>{event.preventDefault();cancel();}}>
  <form className="ui-sheet-body" onSubmit={event=>void submit(event)}>
   <h2 id={title}>Report this post</h2>
   <p id={disclosure} className="talk-report-disclosure">Authorized reviewers can see your identity, the reported text, and your reason. The post stays visible while they review it.</p>
   <label className="ui-field">Reason
    <select className="ui-input" autoFocus required value={reason} disabled={busy} onChange={event=>{setReason(event.target.value);setError('');}}>
     <option value="">Choose a reason</option>
     {reasons.map(option=><option key={option}>{option}</option>)}
    </select>
   </label>
   <label className="ui-field">Details
    <span id={hint} className="talk-report-hint">Required for Something else.</span>
    <textarea className="ui-input" rows={2} maxLength={detailLimit} aria-describedby={hint} value={details} disabled={busy}
     onChange={event=>{setDetails(event.target.value);setError('');}}/>
   </label>
   {error&&<p className="ui-notice" data-tone="warning" role="alert">{error}</p>}
   <div className="talk-report-buttons">
    <button type="submit" className="ui-button" disabled={busy}>{busy?'Submitting…':'Submit report'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={cancel}>Cancel</button>
   </div>
  </form>
 </dialog>;
}
