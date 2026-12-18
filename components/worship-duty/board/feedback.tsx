'use client';
// Feedback (thread A1 Slice 5, wd-p07), the duty app's "Send feedback": any member sends a short note from My
// Duties (or through Little after they tap Yes); the owner reads every note in Manage and marks it read or done.
import {useCallback,useEffect,useState} from 'react';
import type {BoardClient} from './client';
import {FEEDBACK_DAILY,FEEDBACK_MAX,FEEDBACK_TOPICS,type Feedback,type FeedbackStatus,type FeedbackTopic} from '../../../lib/worship-duty/feedback-contract';
import {dayShort,vegasClock,vegasDay,WorshipError} from '../../../lib/worship-duty/board-contract';
import {EmptyState,Glass,Tag} from '../../ui-kit';
import {MessageCircle} from '../../home-icons';
import Picker from '../../picker';
import {Sheet} from './sheet';
import './board.css';

const say=(e:unknown,fallback:string)=>e instanceof WorshipError?e.message:fallback;
const topicName=(t:FeedbackTopic)=>FEEDBACK_TOPICS.find(x=>x[0]===t)?.[1]??'The app';
const when=(iso:string)=>`${dayShort(vegasDay(iso))}, ${vegasClock(iso)}`;
const STATUS_WORDS:Record<FeedbackStatus,string>={new:'New',read:'Read',done:'Done'};

/** My Duties: one quiet row that opens a short form. */
export function SendFeedback({client}:{client:BoardClient}){
 const [open,setOpen]=useState(false),[text,setText]=useState(''),[topic,setTopic]=useState<FeedbackTopic>('app');
 const [requestId,setRequestId]=useState(()=>crypto.randomUUID()),[busy,setBusy]=useState(false),[issue,setIssue]=useState(''),[sent,setSent]=useState('');
 const close=()=>{setOpen(false);setIssue('');};
 const send=async()=>{
  if(busy)return;setBusy(true);setIssue('');
  try{await client.write('feedback',{op:'send',text,topic,requestId});setSent('Thank you. Your note went to the app owner.');setText('');setTopic('app');setRequestId(crypto.randomUUID());setOpen(false);}
  catch(e){setIssue(say(e,'Your note was not sent. Try again.'));}finally{setBusy(false);}
 };
 const ready=text.trim().length>=3&&text.length<=FEEDBACK_MAX;
 return <div className="wdb-feedback-row">
  <button type="button" className="wdb-text-button" onClick={()=>{setSent('');setOpen(true);}}>Send feedback</button>
  {sent&&<p className="ui-notice" data-tone="success" role="status">{sent}</p>}
  <Sheet open={open} title="Send feedback" onClose={close}>
   <p className="wdb-note">Tell the app owner what works, what is hard or what you would like. Only the owner reads it.</p>
   <Picker label="About" value={topic} options={FEEDBACK_TOPICS.map(([value,label])=>({value,label}))} onChange={v=>setTopic(v as FeedbackTopic)}/>
   <label className="ui-field">Your note
    <textarea className="ui-input" rows={5} maxLength={FEEDBACK_MAX} value={text} onChange={e=>setText(e.target.value)} placeholder="A few words are enough"/></label>
   {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
   <div className="wdb-actions"><button type="button" className="ui-button" disabled={!ready||busy} onClick={()=>void send()}>{busy?'Sending':'Send'}</button></div>
   <small className="wdb-note">Up to {FEEDBACK_DAILY} notes a day.</small>
  </Sheet>
 </div>;
}

/** Manage, owner only: every note, newest first, marked read or done. */
export function FeedbackInbox({client}:{client:BoardClient}){
 const [data,setData]=useState<Feedback|null>(null),[issue,setIssue]=useState(''),[busy,setBusy]=useState('');
 const load=useCallback(async()=>{try{setData(await client.feedback());setIssue('');}catch(e){setIssue(say(e,'Feedback could not be loaded.'));}},[client]);
 useEffect(()=>{void load();},[load]);
 const mark=async(id:string,status:FeedbackStatus)=>{
  setBusy(id);setIssue('');
  try{await client.write('feedback',{op:'mark',id,status});await load();}catch(e){setIssue(say(e,'Nothing was saved. Try again.'));}finally{setBusy('');}
 };
 if(issue&&!data)return <p className="ui-notice" data-tone="danger" role="alert">{issue}</p>;
 if(!data)return <p className="wdb-note" role="status">Loading…</p>;
 const notes=data.notes;
 return <div className="wdb-feedback">
  {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
  {!notes.length?<Glass className="wdb-empty"><EmptyState icon={<MessageCircle/>} title="No feedback yet">Notes members send from My Duties show here.</EmptyState></Glass>:<>
   <h3 className="ui-section-title">{notes.filter(n=>n.status==='new').length} new</h3>
   <ul className="wdb-task-list">{notes.map(n=><li key={n.id} data-status={n.status}>
    <div><strong>{n.from??'You'}</strong> <Tag>{topicName(n.topic)}</Tag>{n.viaLittle&&<Tag>Through Little</Tag>}
     <p className="wdb-feedback-text">{n.text}</p>
     <small>{when(n.createdAt)} · {STATUS_WORDS[n.status]}</small></div>
    <div className="wdb-row-actions">
     {n.status==='new'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy===n.id} onClick={()=>void mark(n.id,'read')}>Mark read</button>}
     {n.status!=='done'?<button type="button" className="ui-button ui-button-secondary" disabled={busy===n.id} onClick={()=>void mark(n.id,'done')}>Done</button>
      :<button type="button" className="wdb-text-button" disabled={busy===n.id} onClick={()=>void mark(n.id,'new')}>Mark new</button>}
    </div></li>)}</ul></>}
 </div>;
}
