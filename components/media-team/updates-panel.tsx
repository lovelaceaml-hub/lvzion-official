'use client';
import {useState,type FormEvent} from 'react';
import {AI_MODELS} from '../../lib/media-team/mentions';
import {slackChannelHref,type MediaAiJob,type MediaEvent,type MediaNote} from '../../lib/media-team/model';
import type {MediaCommandData} from '../../lib/media-team/requests';
import {pacificDisplay} from '../../lib/media-team/time';
import styles from './workspace.module.css';

type Save=(action:string,data:MediaCommandData,jump?:boolean)=>Promise<void>;

const jobStatusLabel:Record<MediaAiJob['status'],string>={
 queued:'Queued',
 running:'Running',
 completed:'Done',
 failed:'Failed',
 cancelled:'Cancelled',
};

export default function UpdatesPanel({
 event,notes,aiJobs,manager,save,onRefresh,
}:{
 event:MediaEvent;
 notes:MediaNote[];
 aiJobs:MediaAiJob[];
 manager:boolean;
 save:Save;
 onRefresh:()=>Promise<void>;
}){
 const [updateText,setUpdateText]=useState('');
 const [decisionText,setDecisionText]=useState('');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [failed,setFailed]=useState(false);
 const [dispatchingId,setDispatchingId]=useState<string|null>(null);
 const [dispatchMsg,setDispatchMsg]=useState('');

 const decisions=notes.filter(n=>n.kind==='decision');
 const discussion=notes.filter(n=>n.kind==='discussion');
 const slackHref=slackChannelHref(event);

 function insertMention(handle:string){
  const tag=`@${handle} `;
  setUpdateText(curr=>curr.includes(tag)?curr:(curr?`${curr.trimEnd()} ${tag}`:tag));
 }

 async function postUpdate(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||!updateText.trim())return;
  setBusy(true);setFailed(false);setStatus('');
  try{
   await save('discussion',{event:event.id,body:updateText.trim()});
   setUpdateText('');
   setStatus('Posted.');
  }catch(err){
   setFailed(true);
   setStatus(err instanceof Error?err.message:'Could not post update.');
  }finally{setBusy(false);}
 }

 async function postDecision(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||!decisionText.trim())return;
  setBusy(true);setFailed(false);setStatus('');
  try{
   await save('decision',{event:event.id,body:decisionText.trim()});
   setDecisionText('');
   setStatus('Decision pinned.');
  }catch(err){
   setFailed(true);
   setStatus(err instanceof Error?err.message:'Could not pin decision.');
  }finally{setBusy(false);}
 }

 async function runAiJob(job:MediaAiJob){
  if(dispatchingId)return;
  setDispatchingId(job.id);
  setDispatchMsg('');
  try{
   const res=await fetch('/api/media-team/ai-dispatch',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({event:event.id,job:job.id}),
   });
   const data=await res.json().catch(()=>null) as {executed?:boolean;message?:string;error?:string}|null;
   if(!res.ok)throw new Error(data?.error??'Could not dispatch AI job.');
   setDispatchMsg(data?.executed?`@${job.model_handle} completed.`:(data?.message??'Still queued for worker.'));
   await onRefresh();
  }catch(err){
   setDispatchMsg(err instanceof Error?err.message:'Could not dispatch AI job.');
  }finally{
   setDispatchingId(null);
  }
 }

 return <div className={styles.panes}>
  <div className={styles.pane}>
   <section className={styles.section} aria-labelledby="media-discussion">
    <h2 id="media-discussion">Project discussion</h2>
    <form className={styles.form} onSubmit={postUpdate}>
     <fieldset disabled={busy} aria-busy={busy}>
      <label>
       Update (mention an AI model to queue work)
       <textarea rows={3} maxLength={2000} required value={updateText} onChange={e=>setUpdateText(e.target.value)} placeholder="Post a status update, or type @claude / @gemini / @resolve to queue AI work…"/>
      </label>
      <div className={styles.mentionStrip} role="group" aria-label="Insert AI model mention">
       {AI_MODELS.map(m=><button key={m.handle} type="button" className={styles.chip} title={m.role} onClick={()=>insertMention(m.handle)}>
        {m.label}
       </button>)}
      </div>
      <button type="submit" className="ui-button">{busy?'Posting…':'Post update'}</button>
     </fieldset>
     {status&&<p role={failed?'alert':'status'}>{status}</p>}
    </form>

    {discussion.length===0?<p className={styles.empty}>No project updates yet.</p>
     :discussion.map(n=><article key={n.id} className={styles.note}>
      <div className={styles.taskHead}>
       <strong>{n.author_name}</strong>
       <time dateTime={n.created_at}>{pacificDisplay(n.created_at)}</time>
      </div>
      <p className={styles.prose}>{n.body}</p>
     </article>)}
   </section>
  </div>

  <div className={styles.pane}>
   <section className={styles.section} aria-labelledby="media-slack-channel">
    <h2 id="media-slack-channel">Slack channel</h2>
    {event.slack_channel_name?<div className={styles.slackBar}>
     <div className={styles.rowText}>
      <strong>#{event.slack_channel_name}</strong>
      <span>{event.slack_sync_enabled?'Live sync enabled · @model mentions queue here':'Linked channel · Configure in Setup for live sync'}</span>
     </div>
     {slackHref&&<a className="ui-button ui-button-secondary" href={slackHref} target="_blank" rel="noreferrer">Open Slack</a>}
    </div>:<p className={styles.empty}>No Slack channel linked yet. Coordinators can link or create one under Setup.</p>}
   </section>

   <section className={styles.section} aria-labelledby="media-ai-queue">
    <h2 id="media-ai-queue">AI work queue</h2>
    {dispatchMsg&&<p role="status" className={styles.hint}>{dispatchMsg}</p>}
    {aiJobs.length===0?<p className={styles.empty}>Mention @claude, @gemini, @codex, @gpt, @resolve, or @little in an update or Slack to queue AI work.</p>
     :<ul className={styles.taskList}>{aiJobs.map(job=><li key={job.id}>
      <article className={styles.task}>
       <div className={styles.taskHead}>
        <h3>@{job.model_handle}</h3>
        <span data-stage={job.status==='completed'?'delivered':job.status==='running'?'review':undefined}>
         {jobStatusLabel[job.status]}
        </span>
       </div>
       <p className={styles.metaLine}>
        {job.requester_name} via {job.source==='slack'?'Slack':'LVZ'} · <time dateTime={job.created_at}>{pacificDisplay(job.created_at)}</time>
       </p>
       <p className={styles.prose}>{job.prompt}</p>
       {job.result_summary&&<details open={job.status==='completed'}>
        <summary>Result</summary>
        <p className={styles.prose}>{job.result_summary}</p>
       </details>}
       {job.status==='queued'&&<div className={styles.actions}>
        {manager&&job.model_handle==='gpt'&&<button type="button" className="ui-button ui-button-secondary" disabled={dispatchingId===job.id} onClick={()=>void runAiJob(job)}>
         {dispatchingId===job.id?'Running…':'Run now'}
        </button>}
        {manager&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>void save('ai-job-cancel',{event:event.id,job:job.id})}>
         Cancel
        </button>}
       </div>}
      </article>
     </li>)}</ul>}
   </section>

   <section className={styles.section} aria-labelledby="media-decisions">
    <h2 id="media-decisions">Pinned decisions</h2>
    {decisions.length===0&&<p className={styles.empty}>No decisions pinned yet.</p>}
    {decisions.map(n=><p key={n.id} className={styles.prose}><strong>{n.author_name}</strong>: {n.body}</p>)}
    {manager&&<form className={styles.form} onSubmit={postDecision}>
     <fieldset disabled={busy} aria-busy={busy}>
      <label>Decision<textarea rows={2} maxLength={2000} required value={decisionText} onChange={e=>setDecisionText(e.target.value)}/></label>
      <button type="submit" className="ui-button ui-button-secondary">Pin decision</button>
     </fieldset>
    </form>}
   </section>
  </div>
 </div>;
}
