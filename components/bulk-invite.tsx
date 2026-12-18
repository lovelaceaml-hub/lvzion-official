'use client';
/**
 * Invite several existing members at once (one app plan ac-p06). Each row is one ordinary invitation through
 * /api/members/invitations, sent one after another, so every rule of a single invitation still applies. Each person
 * keeps one request id until their invitation is accepted, so tapping Send again after a failure never sends twice.
 * At most 25 per tap: the mail plan is free with a daily limit and overages off.
 */
import {useRef,useState} from 'react';
import type {Person} from '../lib/contracts';
import type {InvitationInput} from './onboarding-panel';
import {IconBox,Row,SearchField,Tag,initialsOf} from './ui-kit';

export const BULK_LIMIT=25;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
type Status='sent'|'failed'|'sending';
export default function BulkInvite({people,invited,place,invite,demo}:{people:Person[];invited:ReadonlySet<string>;place:(p:Person)=>string;invite:(p:InvitationInput)=>Promise<void>;demo:boolean}){
 const [emails,setEmails]=useState<Record<string,string>>({});const [reason,setReason]=useState('');const [find,setFind]=useState('');
 const [status,setStatus]=useState<Record<string,Status>>({});const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const ids=useRef(new Map<string,{body:string;id:string}>());
 const q=find.trim().toLowerCase();
 const shown=people.filter(p=>!q||p.name.toLowerCase().includes(q));
 const ready=people.filter(p=>status[p.id]!=='sent'&&EMAIL.test((emails[p.id]??'').trim()));
 const batch=ready.slice(0,BULK_LIMIT);
 async function send(){
  if(reason.trim().length<5){setMessage('Add a short reason, at least 5 characters.');return;}
  setBusy(true);setMessage('');let sent=0,failed=0;
  for(const p of batch){
   const input={memberId:p.id,email:(emails[p.id]??'').trim(),reason:reason.trim()};const body=JSON.stringify(input);
   const prior=ids.current.get(p.id);if(prior?.body!==body)ids.current.set(p.id,{body,id:crypto.randomUUID()});
   setStatus(s=>({...s,[p.id]:'sending'}));
   try{await invite({...input,requestId:ids.current.get(p.id)!.id});ids.current.delete(p.id);sent++;setStatus(s=>({...s,[p.id]:'sent'}));}
   catch{failed++;setStatus(s=>({...s,[p.id]:'failed'}));}
  }
  setBusy(false);
  setMessage(`${demo?'Simulated':'Sent'} ${sent}${failed?`, ${failed} failed (tap Send again to retry them)`:''}.${ready.length>batch.length?` ${ready.length-batch.length} more are ready for the next send.`:''}`);
 }
 return <div className="bulk-invite">
  <p className="member-quiet">Type each person's verified personal email, then send. Up to {BULK_LIMIT} per send.</p>
  <SearchField label="Find a member" placeholder="Find a member" value={find} onChange={e=>setFind(e.target.value)}/>
  <ul className="ui-list bulk-invite-rows">{shown.map(p=><li key={p.id}>
   <Row lead={<IconBox>{initialsOf(p.name)}</IconBox>} title={p.name} detail={place(p)} end={status[p.id]==='sent'?<Tag tone="success">{demo?'Simulated':'Sent'}</Tag>:status[p.id]==='failed'?<Tag tone="danger">Failed</Tag>:status[p.id]==='sending'?<Tag>Sending</Tag>:invited.has(p.id)?<Tag>Invited</Tag>:null}/>
   {status[p.id]!=='sent'&&<input className="ui-input" type="email" aria-label={`Personal email for ${p.name}`} maxLength={254} placeholder={demo?'test@example.invalid':'Personal email'} value={emails[p.id]??''} disabled={busy} onChange={e=>setEmails({...emails,[p.id]:e.target.value})}/>}
  </li>)}</ul>
  {!shown.length&&<p className="member-quiet">No matching members.</p>}
  <label className="ui-field">Reason for these invitations<input className="ui-input" value={reason} disabled={busy} minLength={5} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="For example: verified in person at church"/></label>
  <button type="button" className="ui-button ui-button-block" disabled={busy||!batch.length} onClick={()=>void send()}>{busy?'Sending…':`${demo?'Simulate':'Send'} ${batch.length} invitation${batch.length===1?'':'s'}`}</button>
  {message&&<p role="status" className="ui-notice member-message">{message}</p>}
  <p className="fine-print">A member who already has an open invitation gets a new one and the old link stops working.</p>
 </div>;
}
