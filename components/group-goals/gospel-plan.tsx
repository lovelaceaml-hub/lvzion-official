'use client';
/**
 * Our Group, Gospel plan section: the leaders' parts that came from Groups & Gospel Planning in the group
 * merge (one app plan, build thread B1). Gospel Review counts come from the Preaching module (sessions with a
 * partner from this group, no names); the plan draft stays with leaders until published; Request for Overseer
 * is shared only between the requesting leader and the assigned overseer. Member Updates became follow-ups in
 * Care (og-d02 b), and sessions are in Preaching.
 */
import {ChevronLeft,ChevronRight} from '../home-icons';
import {useState} from 'react';
import Picker from '../picker';
import {addDays,dayLabel,mondayOf,weekTitle,type OverseerRequest,type Workspace,type Action} from '../../lib/gospel-planning/contract';
import {CardAction,Empty,Section,Sheet,useConfirm} from './kit';

/** Sends one Gospel plan command; resolves true when saved. */
export type LeaderSend=(action:Action,payload:Record<string,unknown>)=>Promise<boolean>;
type Props={data:Workspace|null;error:string|null;week:string;onWeek:(week:string)=>void;send:LeaderSend;busy:boolean};

const requestStatus={open:'Waiting for the overseer',clarification:'Overseer asked a question',answered:'Answered',withdrawn:'Withdrawn'} as const;
const eventLabel={submitted:'Request',clarification:'Question',reply:'Reply',answer:'Answer',withdrawn:'Withdrawn'} as const;

export default function GospelPlan({data,error,week,onWeek,send,busy}:Props){
 if(!data)return <div className="gg-stack">
  {week&&<WeekSwitch week={week} today={week} onWeek={onWeek} busy/>}
  {error?<Empty title={error}/>:<p className="gg-loading-status" role="status">Opening the Gospel plan…</p>}
 </div>;
 const leader=data.me.groupLeader||data.me.unitLeader;
 return <div className="gg-stack">
  <WeekSwitch week={data.week} today={data.today} onWeek={onWeek} busy={busy}/>
  <div className="gg-duo">
   <GospelReview data={data} leader={leader}/>
   <PlanSection data={data} send={send} busy={busy}/>
  </div>
  <OverseerRequests data={data} send={send} busy={busy} leader={leader}/>
 </div>;
}

/** A week always runs Monday to Sunday, so the weekday names only made the line wrap. */
const monthDay=(day:string)=>dayLabel(day).replace(/^\w+, /,'');

function WeekSwitch({week,today,onWeek,busy}:{week:string;today:string;onWeek:(week:string)=>void;busy:boolean}){
 const current=mondayOf(today);
 return <div className="gg-week" role="group" aria-label="Week">
  <button type="button" className="gg-round" aria-label="Previous week" disabled={busy} onClick={()=>onWeek(addDays(week,-7))}><ChevronLeft size={20}/></button>
  <p><strong>{weekTitle(week,today)}</strong><span>{monthDay(week)} to {monthDay(addDays(week,6))}</span></p>
  <button type="button" className="gg-round" aria-label="Next week" disabled={busy} onClick={()=>onWeek(addDays(week,7))}><ChevronRight size={20}/></button>
  {week!==current&&<button type="button" className="ui-button ui-button-secondary gg-small-action gg-week-current" disabled={busy} onClick={()=>onWeek(current)}>This week</button>}
 </div>;
}

function GospelReview({data,leader}:{data:Workspace;leader:boolean}){
 const s=data.weekSummary,published=data.plan?.published;
 const cells:[string,number][]=s?[['Sessions',s.sessions],['Proposed',s.proposed],['Awaiting partner',s.awaiting],['Confirmed',s.confirmed],['Results in',s.resultsRecorded],['Result needed',s.resultsNeeded]]:[];
 return <Section title="Gospel review" note={leader?'Group totals from Preaching.':undefined}>
  {leader&&s&&<dl className="gg-totals gg-summary" aria-label="Preaching this week">{cells.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
  {published?.review?<p className="gg-published">{published.review}</p>
   :<Empty title="No review published this week."/>}
 </Section>;
}

function PlanSection({data,send,busy}:{data:Workspace;send:(a:Action,p:Record<string,unknown>)=>Promise<boolean>;busy:boolean}){
 const plan=data.plan,published=plan?.published,draft=plan?.draft;
 const [editing,setEditing]=useState(false);
 const [form,setForm]=useState({review:'',plan:'',nextAction:'',responsibleId:''});
 const changed=draft&&draft.version!==draft.publishedVersion;
 return <Section title="Gospel plan" note={plan?.canEdit?'Drafts stay with leaders until published.':undefined}
  action={plan?.canEdit?<CardAction disabled={busy} onClick={()=>{setForm({review:draft?.review??'',plan:draft?.plan??'',nextAction:draft?.nextAction??'',responsibleId:draft?.responsibleId??''});setEditing(true);}}>{draft?'Edit draft':'Start draft'}</CardAction>:undefined}>
  {published?<div className="gg-published">
   <p>{published.plan||'No activities listed.'}</p>
   {published.nextAction&&<p><strong>Next:</strong> {published.nextAction}{published.responsible?' · '+published.responsible:''}</p>}
   <p className="gg-fine">Published {dayLabel(published.publishedAt.slice(0,10))}</p>
  </div>:<Empty title="No plan published this week."/>}
  {draft&&<div className="gg-draft">
   <p className="gg-fine"><strong>Leader draft</strong>{changed?' · Unpublished':' · Published'}</p>
   {draft.plan&&<p>{draft.plan}</p>}
   {plan?.canPublish&&changed&&<button type="button" className="ui-button ui-button-block" disabled={busy} onClick={()=>send('plan.publish',{week:data.week,expected:draft.version})}>Publish to group</button>}
   {!plan?.canPublish&&changed&&<p className="gg-fine">A leader with publishing authority publishes the draft.</p>}
   <p className="gg-fine">Publishing shares only the review, plan and next action. Follow-ups and overseer requests are never included.</p>
  </div>}
  {plan?.canEdit&&<Sheet open={editing} title="Week draft" onClose={()=>setEditing(false)}>
   <form className="gg-form" onSubmit={async e=>{e.preventDefault();
    if(await send('plan.save',{week:data.week,expected:draft?.version??0,review:form.review,plan:form.plan,nextAction:form.nextAction,responsibleId:form.responsibleId||null}))setEditing(false);}}>
    <label className="ui-field">Gospel review<textarea className="ui-input" rows={4} maxLength={1200} value={form.review} onChange={e=>setForm({...form,review:e.target.value})}/></label>
    <label className="ui-field">Gospel plan<textarea className="ui-input" rows={4} maxLength={1200} value={form.plan} onChange={e=>setForm({...form,plan:e.target.value})}/></label>
    <label className="ui-field">Next action<input className="ui-input" maxLength={300} value={form.nextAction} onChange={e=>setForm({...form,nextAction:e.target.value})}/></label>
    <Picker label="Responsible (optional)" value={form.responsibleId} onChange={v=>setForm({...form,responsibleId:v})}
     options={[{value:'',label:'Not assigned'},...(data.candidates??[]).map(c=>({value:c.id,label:c.self?'You':c.name}))]}/>
    <p className="ui-hint">Keep private member details out of the plan. Use a leaders-only follow-up in Care for those.</p>
    <button className="ui-button ui-button-block" disabled={busy}>Save draft</button>
   </form>
  </Sheet>}
 </Section>;
}

function OverseerRequests({data,send,busy,leader}:{data:Workspace;send:LeaderSend;busy:boolean;leader:boolean}){
 const [creating,setCreating]=useState(false),[openId,setOpenId]=useState<string|null>(null);
 const [reviewerId,setReviewerId]=useState(''),[body,setBody]=useState('');
 const open=data.requests.find(r=>r.id===openId)??null;
 const reviewers=data.reviewers??[];
 const visible=leader||data.me.overseer||data.requests.length>0;
 if(!visible)return null;
 return <Section title="Request for overseer" note="Shared only between the requesting leader and the assigned overseer."
  action={leader&&reviewers.length?<CardAction disabled={busy} onClick={()=>{setReviewerId(reviewers[0].id);setBody('');setCreating(true);}}>New request</CardAction>:undefined}>
  {leader&&!reviewers.length&&<Empty title="No overseer assigned to this group."/>}
  {data.requests.length?<ul className="gg-rows">{data.requests.map(r=><li key={r.id}><button type="button" className="gg-row" onClick={()=>setOpenId(r.id)}>
   <strong>{r.asReviewer?'From '+r.author+' · '+r.groupName:'To '+r.reviewer}</strong>
   <span className="gg-row-meta">{requestStatus[r.status]}{r.nextActor===(r.asReviewer?'reviewer':'requester')?' · your turn':''}</span>
   <span className="gg-clamp">{r.events[0]?.body}</span>
  </button></li>)}</ul>:reviewers.length||!leader?<Empty title="No open requests."/>:null}
  <Sheet open={creating} title="New request for overseer" onClose={()=>setCreating(false)}>
   <form className="gg-form" onSubmit={async e=>{e.preventDefault();if(await send('request.create',{week:data.week,reviewerId,body}))setCreating(false);}}>
    <Picker label="Overseer" value={reviewerId} onChange={setReviewerId} options={reviewers.map(r=>({value:r.id,label:r.name}))}/>
    <label className="ui-field">Request<textarea className="ui-input" rows={4} required maxLength={1200} value={body} onChange={e=>setBody(e.target.value)}/></label>
    <button className="ui-button ui-button-block" disabled={busy||!reviewerId||!body.trim()}>Send request</button>
   </form>
  </Sheet>
  <RequestSheet request={open} send={send} busy={busy} onClose={()=>setOpenId(null)}/>
 </Section>;
}

function RequestSheet({request,send,busy,onClose}:{request:OverseerRequest|null;send:LeaderSend;busy:boolean;onClose:()=>void}){
 const [body,setBody]=useState('');
 const confirm=useConfirm();
 if(!request)return <Sheet open={false} title="Request" onClose={onClose}>{null}</Sheet>;
 const reviewerTurn=request.asReviewer&&request.status==='open',requesterTurn=request.asAuthor&&request.status==='clarification';
 const done=()=>{setBody('');onClose();};
 return <Sheet open title="Request for overseer" onClose={done}>
  <p className="gg-fine">{request.groupName} · to {request.reviewer} · {requestStatus[request.status]}</p>
  <ol className="gg-history">{request.events.map((e,i)=><li key={i}><strong>{eventLabel[e.kind]} · {e.self?'You':e.actor}</strong>{e.body&&<p>{e.body}</p>}
   <small className="ui-hint">{new Date(e.recordedAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</small></li>)}</ol>
  {request.nextActor&&<p className="ui-hint">Next: {request.nextActor==='reviewer'?(request.asReviewer?'your answer':request.reviewer):(request.asAuthor?'your reply':request.author)}.</p>}
  {(reviewerTurn||requesterTurn)&&<form className="gg-form" onSubmit={e=>e.preventDefault()}>
   <label className="ui-field">{reviewerTurn?'Your response':'Your reply'}<textarea className="ui-input" rows={3} required maxLength={1200} value={body} onChange={e=>setBody(e.target.value)}/></label>
   <div className="gg-actions">
    {reviewerTurn&&<><button type="button" className="ui-button" disabled={busy||!body.trim()} onClick={async()=>{if(await send('request.respond',{id:request.id,expected:request.version,decision:'answer',body}))done();}}>Send answer</button>
     <button type="button" className="ui-button ui-button-secondary" disabled={busy||!body.trim()} onClick={async()=>{if(await send('request.respond',{id:request.id,expected:request.version,decision:'clarification',body}))done();}}>Ask a question</button></>}
    {requesterTurn&&<button type="button" className="ui-button" disabled={busy||!body.trim()} onClick={async()=>{if(await send('request.reply',{id:request.id,expected:request.version,body}))done();}}>Send reply</button>}
   </div>
  </form>}
  {request.asAuthor&&(request.status==='open'||request.status==='clarification')&&<p><button type="button" className="ui-button ui-button-quiet" disabled={busy}
   onClick={()=>confirm({title:'Withdraw this request?',message:'Its history is kept.',action:'Withdraw',run:async()=>{if(await send('request.withdraw',{id:request.id,expected:request.version}))done();}})}>Withdraw request</button></p>}
 </Sheet>;
}
