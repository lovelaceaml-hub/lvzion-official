'use client';
import {useEffect,useRef,useState} from 'react';
import {POLL_DAYS,POLL_MAX,POLL_OPTION,POLL_QUESTION,pollChoices,pollShare,voteLabel,type Message,type PollVoters} from '../../lib/talk/contract';
import {reminderLabel} from './save';
import {Check,Plus,X} from '../home-icons';
import type {Send} from './composer';


/** A poll under its question: tap a choice to vote, tap again to take it back. Counts for everyone, names on tap. */
export function PollCard({message:m,vote}:{message:Message;vote?:(m:Message,choices:number[])=>Promise<unknown>|void}){
 const p=m.poll;
 const [names,setNames]=useState(false);
 // Taps made while a vote is still saving build on each other and go out one at a time, newest last,
 // because a vote replaces the member's earlier choices.
 const [pending,setPending]=useState<number[]|null>(null);
 const want=useRef<number[]|null>(null),busy=useRef(false);
 if(!p)return null;
 const open=!p.closed&&!!vote;
 const shown=pending?p.options.map((o,i)=>({...o,mine:pending.includes(i)})):p.options;
 const tap=async(i:number)=>{
  if(!vote)return;
  const next=pollChoices({options:shown,multi:p.multi},i);
  want.current=next;setPending(next);
  if(busy.current)return;
  busy.current=true;
  try{while(want.current){const c=want.current;want.current=null;await vote(m,c);}}
  finally{busy.current=false;setPending(null);}
 };
 return <div className="talk-poll" role="group" aria-label="Poll" data-closed={p.closed?'true':undefined}>
  <ul>{shown.map((o,i)=>{
   const share=pollShare(o.count,p.voters);
   return <li key={i}>
    <button type="button" className="talk-poll-option" aria-pressed={o.mine} disabled={!open}
     aria-label={o.text+', '+voteLabel(o.count)+(o.mine?', your choice':'')} onClick={()=>void tap(i)}
     style={{'--share':share+'%'} as React.CSSProperties}>
     <span className="talk-poll-mark" aria-hidden="true">{o.mine&&<Check size={14}/>}</span>
     <span className="talk-poll-text">{o.text}</span>
     <span className="talk-poll-count" aria-hidden="true">{o.count}</span>
    </button>
   </li>;
  })}</ul>
  <small className="talk-poll-foot">
   {p.voters===1?'1 person':p.voters+' people'} voted
   {p.multi?' · Choose any':' · Choose one'}
   {p.closed?' · Closed':p.closesAt?' · Closes '+reminderLabel(p.closesAt):''}
   {p.voters>0&&<> · <button type="button" className="ui-text-action" onClick={()=>setNames(true)}>Who voted</button></>}
  </small>
  {names&&<Voters id={m.id} onClose={()=>setNames(false)}/>}
 </div>;
}

/** Who chose what, by name. Anyone who can read the space can see it, like reactions. */
function Voters({id,onClose}:{id:string;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [data,setData]=useState<PollVoters|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  ref.current?.showModal();
  let live=true;
  fetch('/api/talk/poll/'+id,{cache:'no-store'}).then(async r=>{
   const got=await r.json().catch(()=>null);
   if(!live)return;
   if(!r.ok||!Array.isArray(got?.options)){setError(got?.error??'This could not be loaded.');return;}
   setData(got as PollVoters);
  }).catch(()=>{if(live)setError('Could not reach the server. Check your connection and try again.');});
  return()=>{live=false;};
 },[id]);
 // Inside the message's row (or the Replies sheet): keep taps and closing from reaching them.
 return <dialog ref={ref} className="ui-sheet talk-seen-sheet" aria-label="Who voted" onClose={e=>{e.stopPropagation();onClose();}}
  onClick={e=>{if(e.target===ref.current)ref.current?.close();}} onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}>
  <div className="ui-sheet-body">
   <h2 className="talk-forward-title">Who voted</h2>
   {error?<p role="alert" className="ui-notice" data-tone="warning">{error}</p>:!data?<p role="status">Loading…</p>:
    data.options.map((o,i)=><section key={i} className="talk-poll-voters">
     <h3>{o.text} <small>{o.people.length}</small></h3>
     {o.people.length?<ul className="talk-seen-list">{o.people.map(p=><li key={p.id}>{p.name}</li>)}</ul>:<p className="talk-forward-hint">Nobody yet.</p>}
    </section>)}
   <button type="button" className="ui-button ui-button-secondary" onClick={()=>ref.current?.close()}>Close</button>
  </div>
 </dialog>;
}

type Closing='none'|'day'|'week'|'pick';
const pad=(n:number)=>String(n).padStart(2,'0');
const localInput=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function closesFor(c:Closing,picked:string,now=new Date()):Date|null{
 if(c==='day')return new Date(now.getTime()+864e5);
 if(c==='week')return new Date(now.getTime()+7*864e5);
 if(c==='pick'){const d=new Date(picked);return Number.isNaN(d.getTime())?null:d;}
 return null;
}

/** Make a small poll ("Which day suits?") in this space. */
export default function PollSheet({open,spaceId,send,notice,onDone,onClose}:{
 open:boolean;spaceId:string;send:Send;notice:string;onDone:()=>void;onClose:()=>void;
}){
 const ref=useRef<HTMLDialogElement>(null);
 const [question,setQuestion]=useState(''),[options,setOptions]=useState(['','']),[multi,setMulti]=useState(false);
 const [closing,setClosing]=useState<Closing>('none'),[picked,setPicked]=useState(''),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){setQuestion('');setOptions(['','']);setMulti(false);setClosing('none');setProblem('');setPicked(localInput(new Date(Date.now()+864e5)));d.showModal();}
  if(!open&&d.open)d.close();
 },[open]);
 async function submit(){
  if(busy)return;
  const list=options.map(o=>o.trim()).filter(Boolean);
  if(!question.trim()){setProblem('Write the question first.');return;}
  if(list.length<2){setProblem('Give at least 2 choices.');return;}
  if(new Set(list.map(o=>o.toLowerCase())).size!==list.length){setProblem('Each choice needs to be different.');return;}
  const closes=closesFor(closing,picked);
  if(closing!=='none'&&!closes){setProblem('Choose when the poll closes.');return;}
  setProblem('');setBusy(true);
  const done=await send('poll.create',{spaceId,question:question.trim(),options:list,multi,closesAt:closes?closes.toISOString():null});
  setBusy(false);
  if(done){onDone();onClose();}
 }
 const setOption=(i:number,v:string)=>setOptions(o=>o.map((x,j)=>j===i?v:x));
 const radio=(value:Closing,label:string)=><label className="talk-forward-option">
  <input type="radio" name="talk-poll-close" value={value} checked={closing===value} onChange={()=>setClosing(value)}/><span><strong>{label}</strong></span></label>;
 return <dialog ref={ref} className="ui-sheet talk-forward-sheet" aria-labelledby="talk-poll-title" onClose={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}>
  {open&&<form className="ui-sheet-body" onSubmit={e=>{e.preventDefault();void submit();}}>
   <h2 id="talk-poll-title" className="talk-forward-title">Make a poll</h2>
   <label className="ui-field">Question
    <input className="ui-input" maxLength={POLL_QUESTION} value={question} placeholder="Which day suits?" autoFocus onChange={e=>setQuestion(e.target.value)}/></label>
   <fieldset className="talk-forward-to">
    <legend className="talk-forward-legend">Choices</legend>
    {options.map((o,i)=><div key={i} className="talk-poll-edit">
     <label className="ui-visually-hidden" htmlFor={'talk-poll-'+i}>Choice {i+1}</label>
     <input id={'talk-poll-'+i} className="ui-input" maxLength={POLL_OPTION} value={o} placeholder={'Choice '+(i+1)} onChange={e=>setOption(i,e.target.value)}/>
     {options.length>2&&<button type="button" className="talk-round" aria-label={'Remove choice '+(i+1)} onClick={()=>setOptions(x=>x.filter((_,j)=>j!==i))}><X size={16}/></button>}
    </div>)}
    {options.length<POLL_MAX&&<button type="button" className="ui-text-action" onClick={()=>setOptions(x=>[...x,''])}><Plus size={16}/> Add a choice</button>}
   </fieldset>
   <label className="talk-pin-next"><input type="checkbox" checked={multi} onChange={e=>setMulti(e.target.checked)}/> People can choose more than one</label>
   <fieldset className="talk-forward-to">
    <legend className="talk-forward-legend">Closes</legend>
    {radio('none','When I close it')}
    {radio('day','In 1 day')}
    {radio('week','In 1 week')}
    {radio('pick','Pick a time')}
   </fieldset>
   {closing==='pick'&&<label className="ui-field">Date and time
    <input className="ui-input" type="datetime-local" value={picked} min={localInput(new Date())} max={localInput(new Date(Date.now()+POLL_DAYS*864e5))} onChange={e=>setPicked(e.target.value)}/></label>}
   {(problem||notice)&&<p role="status" className="ui-notice talk-notice" data-tone="warning">{problem||notice}</p>}
   <div className="talk-edit-actions">
    <button type="submit" className="ui-button" disabled={busy}>{busy?'Sending…':'Send poll'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>
   </div>
  </form>}
 </dialog>;
}
