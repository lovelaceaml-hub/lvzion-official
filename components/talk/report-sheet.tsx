'use client';

import {createContext,useContext,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import Picker from '../picker';
import {parseReportSubmission,reportReceipt} from '../../lib/talk/moderation';
import './reports.css';

const ReportingEnabled=createContext(false);
export const useTalkReporting=()=>useContext(ReportingEnabled);

export function TalkReporting({enabled,children}:{enabled:boolean;children:ReactNode}){
 return <ReportingEnabled.Provider value={enabled}>{children}</ReportingEnabled.Provider>;
}

const reasons=['Personal information','Harassment or disrespect','Something else'].map(label=>({label,value:label}));
const detailLimit=280;

export default function ReportSheet({messageId,onClose,onSubmitted,onUnavailable}:{
 messageId:string;onClose:()=>void;onSubmitted:()=>void;onUnavailable:()=>void;
}){
 const sheet=useRef<HTMLDialogElement>(null),active=useRef<AbortController|null>(null);
 const reasonField=useRef<HTMLDivElement>(null),detailsField=useRef<HTMLTextAreaElement>(null);
 const focusReason=()=>reasonField.current?.querySelector('button')?.focus();
 const title=useId(),disclosure=useId(),hint=useId();
 const [reason,setReason]=useState(''),[details,setDetails]=useState(''),[error,setError]=useState('');
 const [busy,setBusy]=useState(false);

 useLayoutEffect(()=>{
  const dialog=sheet.current;
  dialog?.showModal();
  focusReason();
  return()=>{dialog?.close();};
 },[]);
 useEffect(()=>()=>{active.current?.abort();},[]);
 useEffect(()=>{
  const dialog=sheet.current;
  const viewport=window.visualViewport;
  if(!dialog||!viewport)return;
  const fit=()=>{
   // Mobile keyboards can shrink the visible area without changing the layout viewport.
   if(viewport.scale!==1||window.innerHeight-viewport.height<120){
    dialog.style.removeProperty('--report-visible-top');
    dialog.style.removeProperty('--report-visible-height');
    return;
   }
   dialog.style.setProperty('--report-visible-top',viewport.offsetTop+'px');
   dialog.style.setProperty('--report-visible-height',viewport.height+'px');
  };
  fit();
  viewport.addEventListener('resize',fit);
  viewport.addEventListener('scroll',fit);
  window.addEventListener('resize',fit);
  return()=>{
   viewport.removeEventListener('resize',fit);
   viewport.removeEventListener('scroll',fit);
   window.removeEventListener('resize',fit);
  };
 },[]);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(active.current)return;
  if(!reasons.some(option=>option.value===reason)){setError('Choose a reason.');focusReason();return;}
  if(reason==='Something else'&&!details.trim()){setError('Add details for Something else.');detailsField.current?.focus();return;}
  const submission=parseReportSubmission({messageId,reason:[reason,details.trim()].filter(Boolean).join(' · ')});
  if(!submission){setError('Check your details and try again.');detailsField.current?.focus();return;}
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
   setError('Could not submit the report. Try again.');
  }catch{if(!request.signal.aborted)setError('Could not submit the report. Try again.');}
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
   <p id={disclosure} className="talk-report-disclosure">Authorized reviewers can see your identity, the post text, and your reason. The post stays visible during review.</p>
   <div ref={reasonField}>
    <Picker label="Reason" placeholder="Choose a reason" value={reason} options={reasons} disabled={busy}
     onChange={value=>{setReason(value);setError('');focusReason();}}/>
   </div>
   <label className="ui-field">Details
    {reason==='Something else'&&<span id={hint} className="talk-report-hint">Required for Something else.</span>}
    <textarea ref={detailsField} className="ui-input" aria-required={reason==='Something else'} rows={2} maxLength={detailLimit} aria-describedby={reason==='Something else'?hint:undefined} value={details} disabled={busy}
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
