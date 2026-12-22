'use client';
// Asking members to cover (thread A1 Slice 4), the duty app's "Ask to cover": a leader asks one member or up to
// five in order; each has a day to answer (never later than 2 hours before the service). The member asked
// answers in Tasks. Accepting moves the duty at once, with every duty rule checked again by the database.
import {useCallback,useEffect,useState} from 'react';
import type {BoardClient} from './client';
import {askLine,NEXT_BEST,type CoverAsks,type CoverCandidates,type CoverNeed} from '../../../lib/worship-duty/cover-ask-contract';
import {dayShort,dutyName,vegasClock,vegasDay,WorshipError,type Catalog} from '../../../lib/worship-duty/board-contract';
import {Tag} from '../../ui-kit';
import {Sheet} from './sheet';
import './board.css';

const text=(e:unknown)=>e instanceof WorshipError?e.message:'Nothing was saved. Try again.';
function useAsks(client:BoardClient){
 const [asks,setAsks]=useState<CoverAsks|null>(null),[issue,setIssue]=useState('');
 const load=useCallback(async()=>{try{setAsks(await client.coverAsks());setIssue('');}catch(e){setIssue(text(e));}},[client]);
 useEffect(()=>{void load();},[load]);
 return{asks,issue,setIssue,load};
}
const until=(iso:string)=>`${dayShort(vegasDay(iso))}, ${vegasClock(iso)}`;

/** Tasks: what a leader asked this member to cover. Shows nothing when nothing waits. */
export function AskedToCover({client,catalog,onAnswered}:{client:BoardClient;catalog:Catalog;onAnswered?:()=>void}){
 const {asks,issue,setIssue,load}=useAsks(client);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const answer=async(askId:string,decision:'accept'|'decline')=>{
  setBusy(true);setIssue('');setMessage('');
  try{const r=await client.write('coverAsk',{op:'answer',askId,decision}) as {result?:{outcome?:string}};
   const outcome=r?.result?.outcome;
   setMessage(outcome==='accepted'?'Thank you. The duty is yours now.':outcome==='declined'?'You said no. Your leader asks someone else.':outcome==='could-not'?'You cannot take this duty then, so your leader asks someone else.':'That ask already ended.');
   await load();onAnswered?.();
  }catch(e){setIssue(text(e));}finally{setBusy(false);}
 };
 if(!asks?.forMe.length&&!message&&!issue)return null;
 return <div className="wdb-task-group">
  <h2 className="ui-section-title">Asked to cover</h2>
  {message&&<p className="ui-notice" data-tone="success" role="status">{message}</p>}
  {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
  <ul className="wdb-task-list">{asks?.forMe.map(a=><li key={a.askId}><div><strong>{dutyName(catalog,a.dutyId)}</strong>
   <small>{dayShort(vegasDay(a.startsAt))}, {vegasClock(a.startsAt)} · {a.worship} {a.period} · answer by {until(a.expiresAt)}</small></div>
   <div className="wdb-row-actions"><button type="button" className="ui-button" disabled={busy} onClick={()=>void answer(a.askId,'accept')}>I'll cover</button>
    <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void answer(a.askId,'decline')}>I can't</button></div></li>)}</ul>
 </div>;
}

/** Manage › Cover: duties that need someone, asks in progress and how recent ones ended. */
export function LeaderCover({client,catalog,department,isHeld}:{client:BoardClient;catalog:Catalog;department:string;isHeld:(serviceId:string,dutyId:string)=>boolean}){
 const {asks,issue,setIssue,load}=useAsks(client);
 const [asking,setAsking]=useState<CoverNeed|null>(null),[busy,setBusy]=useState(false);
 const inDept=(dutyId:string)=>!!catalog.departments.find(d=>d.key===department)?.duties.some(d=>d.id===dutyId);
 const stop=async(askId:string)=>{setBusy(true);try{await client.write('coverAsk',{op:'stop',askId});await load();}catch(e){setIssue(text(e));}finally{setBusy(false);}};
 if(!asks)return <p className="wdb-note" role="status">{issue||'Loading…'}</p>;
 const needs=asks.needs.filter(n=>inDept(n.dutyId)&&!isHeld(n.serviceId,n.dutyId)),led=asks.led.filter(a=>inDept(a.dutyId));
 const open=led.filter(a=>a.status==='asking'),ended=led.filter(a=>a.status!=='asking');
 return <div className="wdb-checks">
  <p className="wdb-note">Ask one member, or up to {NEXT_BEST} in order: when one says no or does not answer within a day (never later than 2 hours before the service), the next is asked. The member who asked off stays on the duty until someone says yes.</p>
  {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
  <h3 className="ui-section-title">Needs someone <Tag tone="warning">{needs.length}</Tag></h3>
  {!needs.length?<p className="wds-empty">No empty or asked-off duties in the next four weeks.</p>:
   <ul className="wdb-task-list" aria-label="Duties that need someone">{needs.map(n=><li key={n.serviceId+n.dutyId}><div><strong>{dutyName(catalog,n.dutyId)}</strong>
    <small>{dayShort(vegasDay(n.startsAt))}, {vegasClock(n.startsAt)} · {n.worship} {n.period} · {n.holder?`${n.holder} asked off`:'empty'}</small></div>
    <div className="wdb-row-actions">{n.asking?<Tag>Asking</Tag>:<button type="button" className="ui-button ui-button-secondary" onClick={()=>setAsking(n)}>Ask to cover</button>}</div></li>)}</ul>}
  {open.length>0&&<><h3 className="ui-section-title">Asking now</h3><ul className="wdb-task-list" aria-label="Asks in progress">{open.map(a=><li key={a.askId}><div><strong>{dutyName(catalog,a.dutyId)}, {dayShort(vegasDay(a.startsAt))}</strong><small>{askLine(a)} · until {until(a.expiresAt)}</small></div>
   <div className="wdb-row-actions"><button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void stop(a.askId)}>Stop asking</button></div></li>)}</ul></>}
  {ended.length>0&&<><h3 className="ui-section-title">Recent</h3><ul className="wdb-task-list" aria-label="Recent asks">{ended.map(a=><li key={a.askId}><div><strong>{dutyName(catalog,a.dutyId)}, {dayShort(vegasDay(a.startsAt))}</strong><small>{askLine(a)}</small></div></li>)}</ul></>}
  {asking&&!isHeld(asking.serviceId,asking.dutyId)&&<AskSheet need={asking} client={client} catalog={catalog} onClose={()=>setAsking(null)} onAsked={()=>{setAsking(null);void load();}}/>}
 </div>;
}

function AskSheet({need,client,catalog,onClose,onAsked}:{need:CoverNeed;client:BoardClient;catalog:Catalog;onClose:()=>void;onAsked:()=>void}){
 const [list,setList]=useState<CoverCandidates|null>(null),[chosen,setChosen]=useState<string[]>([]),[issue,setIssue]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;client.coverCandidates(need.serviceId,need.dutyId).then(c=>{if(live)setList(c);}).catch(e=>{if(live)setIssue(text(e));});return()=>{live=false;};},[client,need]);
 const toggle=(id:string)=>setChosen(c=>c.includes(id)?c.filter(x=>x!==id):c.length<NEXT_BEST?[...c,id]:c);
 const ask=async()=>{setBusy(true);setIssue('');try{await client.write('coverAsk',{op:'ask',serviceId:need.serviceId,dutyId:need.dutyId,requestId:need.requestId,memberIds:chosen,expectedVersion:list?.version??need.version});onAsked();}catch(e){setIssue(text(e));}finally{setBusy(false);}};
 const title=`Ask to cover ${dutyName(catalog,need.dutyId)}`;
 return <Sheet open title={title} onClose={onClose}>
  <p className="wdb-note">{dayShort(vegasDay(need.startsAt))}, {vegasClock(need.startsAt)} · {need.worship} {need.period}. Tap members in the order to ask (up to {NEXT_BEST}). Fewest duties around that day first.</p>
  {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
  {!list?<p className="wdb-note" role="status">{issue?'':'Loading…'}</p>:!list.candidates.length?<p className="wds-empty">No one trained and free for this duty then.</p>:
   <ul className="wdb-task-list" aria-label="Members who may cover">{list.candidates.map(c=>{const n=chosen.indexOf(c.memberId);return <li key={c.memberId}>
    <button type="button" className="wdb-ask-pick" aria-pressed={n>=0} onClick={()=>toggle(c.memberId)}><span className="wdb-ask-order" aria-hidden="true">{n>=0?n+1:''}</span><span>{c.name}</span><small>{c.load} {c.load===1?'duty':'duties'} around then</small></button></li>;})}</ul>}
  <div className="wdb-actions"><button type="button" className="ui-button" disabled={busy||!chosen.length} onClick={()=>void ask()}>{chosen.length>1?`Ask ${chosen.length} in order`:'Ask'}</button><button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button></div>
 </Sheet>;
}
