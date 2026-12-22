'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useCallback,useEffect,useRef,useState} from 'react';
import {isUuid} from '../../lib/talk/contract';
import {reportDetail,reportQueue,reportResolutionReceipt,type ReportCase,type ReportDetail,type ReportQueue,type ReportResolutionOutcome} from '../../lib/talk/moderation';
import {signInFrom} from '../../lib/sign-in-return';
import {ChevronLeft,ChevronRight} from '../home-icons';
import TalkFrameControls from './frame-controls';
import {useTalkRefresh} from './use-talk-refresh';
import './talk.css';
import './reports.css';

const route='/talk/reports';
const api='/api/talk/reports';
const labels={dismissed:'Report dismissed',removed:'Post removed',expired:'Report expired'};
const dateFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric'});
const date=(value:string|number)=>dateFormat.format(new Date(value));
const retention=90*86_400_000;

type View={
 selection:string|null;
 queue:ReportQueue|null;
 queueStatus:number;
 detail:ReportDetail|null;
 detailStatus:number;
};

async function read(path:string,signal:AbortSignal){
 const response=await fetch(path,{cache:'no-store',signal});
 return {status:response.status,data:response.ok?await response.json().catch(()=>null):null};
}

function CaseList({cases,selected}:{cases:ReportCase[];selected:string|null}){
 return <ul className="ui-list">{cases.map(item=><li key={item.id}>
  <Link className="ui-row" href={route+'?case='+item.id} prefetch={false} scroll={false}
   data-report-id={item.id} aria-current={item.id===selected?'page':undefined}>
   <span className="ui-row-body"><strong>{item.outcome?labels[item.outcome]:'Talk report'}</strong>
    <small>{item.closedAt?'Closed '+date(item.closedAt):'Reported '+date(item.createdAt)}</small></span>
   <ChevronRight size={18}/>
  </Link>
 </li>)}</ul>;
}

function CaseFacts({detail}:{detail:ReportDetail}){
 return <dl className="talk-report-facts">
  {detail.closedAt===null&&<div><dt>Reason</dt><dd>{detail.reason}</dd></div>}
  <div><dt>Reported by</dt><dd>{detail.reporter.name}</dd></div>
  <div><dt>Reported</dt><dd>{date(detail.createdAt)}</dd></div>
  {detail.closedAt!==null&&<>
   <div><dt>Closed</dt><dd>{date(detail.closedAt)}</dd></div>
   <div><dt>Expires</dt><dd>{date(Date.parse(detail.closedAt)+retention)}</dd></div>
  </>}
 </dl>;
}

export default function TalkReports(){
 const selection=useSearchParams().get('case');
 const selected=isUuid(selection)?selection.toLowerCase():null;
 const [loaded,setLoaded]=useState<View|null>(null);
 const [message,setMessage]=useState<{text:string;error?:boolean}|null>(null);
 const [saving,setSaving]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const write=useRef<{controller:AbortController;id:string}|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const removeButton=useRef<HTMLButtonElement>(null);
 const detailHeading=useRef<HTMLHeadingElement>(null);
 const reportCard=useRef<HTMLElement>(null);
 const queueHeading=useRef<HTMLHeadingElement>(null);
 const queuePanel=useRef<HTMLElement>(null);
 const previousSelection=useRef<string|null>(null);
 const restoreRow=useRef<string|null>(null);
 const latestSelection=useRef<string|null>(selection);

 const current=loaded?.selection===selection?loaded:null;
 const detail=current?.detail??null;
 const queue=current?.queue??null;

 const load=useTalkRefresh(useCallback(async(signal:AbortSignal)=>{
  // Keep focus on the stable heading when a fresh read conceals the case or closes its confirmation.
  const sheet=dialog.current;
  if(sheet?.open||reportCard.current?.contains(document.activeElement)){
   sheet?.close();
   detailHeading.current?.focus();
  }
  setLoaded(null);
  setConfirm(false);
  setMessage(null);
  const [list,item]=await Promise.all([
   read(api,signal).catch(()=>({status:503,data:null})),
   selected?read(api+'/'+selected,signal).catch(()=>({status:503,data:null})):null,
  ]);
  if(signal.aborted)return false;
  const queue=reportQueue(list.data);
  const detail=queue&&selected?reportDetail(item?.data,selected):null;
  if(write.current&&(!detail||detail.closedAt!==null||detail.id!==write.current.id)){
   write.current.controller.abort();
   write.current=null;
   setSaving(false);
  }
  setLoaded({selection,queue,queueStatus:queue?200:list.status===200?503:list.status,detail,
   detailStatus:detail?200:!selected?403:item?.status===200?503:item?.status??503});
  return Boolean(queue&&(!selection||detail));
 },[selection,selected]));

 useEffect(()=>{
  latestSelection.current=selection;
  setSaving(false);
  setMessage(null);
  setConfirm(false);
  return ()=>{
   write.current?.controller.abort();
   write.current=null;
  };
 },[selection]);

 useEffect(()=>{
  if(previousSelection.current!==selection){
   if(selection!==null)detailHeading.current?.focus();
   else restoreRow.current=previousSelection.current;
   previousSelection.current=selection;
  }
  if(selection===null&&current&&restoreRow.current!==null){
   const row=[...queuePanel.current?.querySelectorAll<HTMLAnchorElement>('[data-report-id]')??[]]
    .find(link=>link.dataset.reportId===restoreRow.current?.toLowerCase());
   (row??queueHeading.current)?.focus();
   restoreRow.current=null;
  }
 },[selection,current]);

 useEffect(()=>{
  const sheet=dialog.current;
  if(confirm&&sheet&&!sheet.open){
   sheet.showModal();
   sheet.querySelector('button')?.focus();
  }
 },[confirm]);

 function closeConfirm(){
  dialog.current?.close();
  setConfirm(false);
  removeButton.current?.focus();
 }

 async function resolve(outcome:ReportResolutionOutcome){
  if(!detail||detail.closedAt!==null||write.current||saving)return;
  if(outcome==='removed'&&(!detail.canRemove||!confirm))return;
  const id=detail.id;
  const controller=new AbortController();
  write.current={controller,id};
  setSaving(true);
  setMessage(null);
  if(confirm)closeConfirm();
  try{
   const response=await fetch(api+'/'+id,{method:'POST',cache:'no-store',signal:controller.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({outcome,confirmed:true})}).catch(()=>null);
   const receipt=reportResolutionReceipt(await response?.json().catch(()=>null),id,outcome);
   if(controller.signal.aborted)return;
   // A settled write may legitimately return a closed case on readback.
   write.current=null;
   const refreshed=await load();
   if(!refreshed||latestSelection.current!==selection)return;
   if(response?.ok&&receipt)setMessage({text:labels[outcome]+'.'});
   else if(response?.status===409)setMessage({text:'This case changed. Review the updated case before trying again.',error:true});
   else setMessage({text:'The change could not be saved. Check the case and try again.',error:true});
   detailHeading.current?.focus();
  }finally{
   if(!controller.signal.aborted&&latestSelection.current===selection)setSaving(false);
  }
 }

 const open=queue?.cases.filter(item=>item.closedAt===null)??[];
 const closed=queue?.cases.filter(item=>item.closedAt!==null)??[];
 const denied=(status:number)=>status===403||status===404;
 const retry=<button type="button" className="ui-button ui-button-secondary" onClick={()=>{void load();}}>Try again</button>;

 return <main className="ui-main talk-page talk-reports-page">
  <TalkFrameControls/>
  <header className="ui-heading talk-heading">
   <Link className="talk-back" href="/talk" prefetch={false}><ChevronLeft size={18}/>Talk</Link>
   <h1>Talk reports</h1>
  </header>
  <div className="talk-reports-layout" data-case-open={selection!==null||undefined}>
   <section className="talk-report-queue" aria-labelledby="talk-queue-title" ref={queuePanel}>
    <h2 className="ui-section-title" id="talk-queue-title" tabIndex={-1} ref={queueHeading}>Queue</h2>
    {!current?<p className="talk-empty-box" role="status">Loading reports…</p>:!queue?
     <div className="talk-empty-box" role="status">
      {current.queueStatus===401?<a href={signInFrom(route)}>Sign in to see Talk reports</a>:
       denied(current.queueStatus)?<p>Talk reports are unavailable for your account.</p>:<><p>Talk reports could not be opened.</p>{retry}</>}
     </div>:!open.length&&!closed.length?<p className="talk-empty-box">No reports to review.</p>:<>
      {!!open.length&&<section aria-label="Open reports">
       <h3 className="ui-section-title">Open</h3><CaseList cases={open} selected={selected}/>
      </section>}
      {!!closed.length&&<section aria-label="Closed reports">
       <h3 className="ui-section-title">Closed</h3><CaseList cases={closed} selected={selected}/>
      </section>}
     </>}
   </section>
   <section className="talk-report-panel" aria-labelledby="talk-report-title">
    {selection!==null&&<Link className="talk-back" href={route} prefetch={false} scroll={false}><ChevronLeft size={18}/>All reports</Link>}
    <h2 className="ui-section-title" id="talk-report-title" tabIndex={-1} ref={detailHeading}>{detail?.closedAt?'Closed case':detail?'Open case':'Case'}</h2>
    {selection===null?(queue?.cases.length?<p className="talk-empty-box">Choose a report.</p>:null):!current?<p className="talk-empty-box" role="status">Loading case…</p>:
     !detail?<div className="talk-empty-box" role="status">
      {current.queueStatus===401||current.detailStatus===401?<a href={signInFrom(route)}>Sign in to see Talk reports</a>:
       !selected||denied(current.queueStatus)||denied(current.detailStatus)?<p>This report is unavailable for your account.</p>:
        <><p>This report could not be opened.</p>{retry}</>}
     </div>:<article className="talk-report-card" ref={reportCard}>
      <h3>{detail.outcome?labels[detail.outcome]:'Reported post'}</h3>
      {detail.closedAt===null&&<blockquote>{detail.text??'This post has no text to display.'}</blockquote>}
      <CaseFacts detail={detail}/>
      {detail.closedAt===null&&<div className="talk-report-actions">
       <button type="button" className="ui-button ui-button-secondary" disabled={saving}
        onClick={()=>{void resolve('dismissed');}}>Dismiss</button>
       {detail.canRemove&&<button type="button" className="ui-button ui-button-secondary talk-report-danger" disabled={saving}
        ref={removeButton} onClick={()=>setConfirm(true)}>Remove post</button>}
      </div>}
     </article>}
    <p className="talk-report-status" role="status" data-error={message?.error||undefined}>{saving?'Saving…':message?.text??''}</p>
   </section>
  </div>
  {confirm&&detail?.closedAt===null&&detail.canRemove&&<dialog className="ui-sheet talk-report-confirm"
   aria-labelledby="talk-report-confirm-title" ref={dialog} onCancel={event=>{event.preventDefault();closeConfirm();}}
   onClick={event=>{if(event.target===event.currentTarget)closeConfirm();}}>
   <div className="ui-sheet-body">
    <h2 id="talk-report-confirm-title">Remove this post?</h2>
    <p>This removes only the reported post and closes the case.</p>
    <div className="talk-report-actions">
     <button type="button" className="ui-button ui-button-secondary" onClick={closeConfirm}>Cancel</button>
     <button type="button" className="ui-button" onClick={()=>{void resolve('removed');}}>Confirm removal</button>
    </div>
   </div>
  </dialog>}
 </main>;
}
