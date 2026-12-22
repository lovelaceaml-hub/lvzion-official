'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {micros,replyLabel,timeOf,type Message,type Person,type ThreadView} from '../../lib/talk/contract';
import {X} from '../home-icons';
import Composer,{type Send} from './composer';
import {Avatar,MessageContent,type Editing} from './message';

/**
 * One message and its replies (one level, plan d06 a), in a sheet over the space; on a wide or opened iPhone Duo
 * screen it sits on the right half. Opening it marks the replies read. Leaders can close replies; anyone following
 * can say "Mute thread". Reloads whenever the space reloads (version), so live changes show here too.
 */
export default function ThreadSheet({messageId,spaceId,meId,people,leader,version,send,notice,onNotice,onChanged,onAccessCheck,reportTarget,onReportUnavailable,onClose,onActions,react,openPicker,editing,setEditing,saveEdit,who}:{
 messageId:string|null;spaceId:string;meId:string;people:Person[];leader:boolean;version:number;
 send:Send;notice:string;onNotice:(text:string)=>void;onChanged:()=>void;onAccessCheck?:()=>void;reportTarget?:string;onReportUnavailable?:()=>void;onClose:()=>void;onActions:(m:Message)=>void;
 react:(m:Message,emoji:string)=>void;openPicker:(m:Message)=>void;
 editing:Editing;setEditing:(e:Editing)=>void;saveEdit:()=>void;who:(m:Message)=>string;
}){
 const [loadedThread,setThread]=useState<ThreadView|null>(null),[error,setError]=useState('');
 const thread=loadedThread?.message.id===messageId?loadedThread:null;
 const [visible,setVisible]=useState(true),[atEnd,setAtEnd]=useState(true);
 useEffect(()=>{
  const check=()=>setVisible(document.visibilityState==='visible');
  check();document.addEventListener('visibilitychange',check);
  return()=>document.removeEventListener('visibilitychange',check);
 },[]);
 const follow=useRef(true);
 const sheet=useRef<HTMLDialogElement>(null),end=useRef<HTMLDivElement>(null),pending=useRef<AbortController|null>(null),readSent=useRef('');

 const load=useCallback(async()=>{
  if(!messageId)return;
  pending.current?.abort();
  const controller=new AbortController();
  pending.current=controller;
  try{
   const response=await fetch('/api/talk/thread/'+messageId,{cache:'no-store',signal:controller.signal});
   const result=await response.json().catch(()=>null) as ThreadView|null;
   if(controller.signal.aborted)return;
   if(!response.ok||!result?.message||result.message.id!==messageId||(onAccessCheck&&result.spaceId!==spaceId)){
    setThread(null);setError((result as {error?:string}|null)?.error??'This conversation could not be opened.');
    if(response.status===401||response.status===403||response.status===404)onAccessCheck?.();
    return;
   }
   setThread(result);setError('');
  }catch{if(!controller.signal.aborted)setError('Could not reach the server. Check your connection and try again.');}
 },[messageId,onAccessCheck,spaceId]);
 // Opening another thread or closing the sheet drops any load still on its way.
 useEffect(()=>{follow.current=true;setAtEnd(true);setThread(null);setError('');readSent.current='';},[messageId]);
 useEffect(()=>{
  if(messageId)void load();
  return()=>pending.current?.abort();
 },[version,messageId,load]);
 useEffect(()=>{const d=sheet.current;if(!d)return;if(messageId&&!d.open)d.showModal();if(!messageId&&d.open)d.close();},[messageId]);

 // Read up to the newest reply (or the message itself, which clears a mention on it).
 const newest=thread?(thread.replies.at(-1)?.createdAt??thread.message.createdAt):null;
 useEffect(()=>{
  // Only while the page is on screen: a live reload in a background tab must not mark new replies read.
  // Only once the newest reply can be seen: the page is visible and the member is at the end of the thread.
  if(!thread||!newest||!visible||!atEnd||thread.message.id!==messageId||readSent.current===newest)return;
  readSent.current=newest;
  if(thread.readAt&&micros(thread.readAt)>=micros(newest))return;
  void send('thread.read',{messageId:thread.message.id,at:newest},true).then(done=>{if(done)onChanged();else readSent.current='';});
 },[thread,newest,visible,atEnd,messageId,send,onChanged]);
 // Go to the newest reply when the thread opens or the member just replied; on later refreshes only if they were
 // already at the end, so reading earlier replies is not interrupted.
 useEffect(()=>{if(thread&&follow.current)requestAnimationFrame(()=>end.current?.scrollIntoView({block:'end'}));},[thread]);
 const onScroll=(e:React.UIEvent<HTMLElement>)=>{const t=e.target as HTMLElement;const near=t.scrollHeight-t.scrollTop-t.clientHeight<120;follow.current=near;setAtEnd(near);};

 useEffect(()=>{
  if(!reportTarget||!thread)return;
  if(![thread.message,...thread.replies].some(message=>message.id===reportTarget&&!message.removed))onReportUnavailable?.();
 },[reportTarget,thread,onReportUnavailable]);

 const m=thread?.message;
 const toggle=async(op:'thread.close'|'thread.mute',on:boolean)=>{
  if(!m)return;
  const done=op==='thread.close'?await send('thread.close',{messageId:m.id,closed:on},true):await send('thread.mute',{messageId:m.id,muted:on},true);
  if(done)onChanged();
 };
 const row=(r:Message,top=false)=><li key={r.id} id={'r-'+r.id} className="talk-msg" data-first="true" data-mine={r.mine?'true':undefined} data-top={top?'true':undefined}
  onContextMenu={e=>{if(r.removed)return;e.preventDefault();onActions(r);}}>
  <Avatar name={r.authorName}/>
  <div className="talk-main">
   <div className="talk-meta"><strong>{who(r)}</strong><time dateTime={r.createdAt}>{timeOf(r.createdAt)}</time></div>
   <MessageContent message={r} meId={meId} who={who(r)} editing={editing} setEditing={setEditing} saveEdit={saveEdit} react={react} openPicker={openPicker}
    vote={(x,choices)=>send('poll.vote',{messageId:x.id,choices}).then(done=>{if(done)onChanged();})}/>
  </div>
  {!r.removed&&<button type="button" className="talk-more" aria-label={'Actions for '+who(r)+"'s message"} onClick={()=>onActions(r)}>···</button>}
 </li>;

 return <dialog ref={sheet} className="ui-sheet talk-thread" aria-label="Replies" onClose={onClose} onScrollCapture={onScroll} onClick={e=>{if(e.target===sheet.current)onClose();}}>
  {messageId&&<div className="ui-sheet-body">
   <header className="talk-thread-head">
    <div><h2>Replies</h2>{thread&&<small>{thread.spaceName}</small>}</div>
    <button type="button" className="talk-round" aria-label="Close replies view" onClick={onClose}><X size={18}/></button>
   </header>
   {!thread?<div className="talk-empty-box">
    <p role="status">{error||'Loading replies…'}</p>
    {error&&<button type="button" className="ui-text-action talk-thread-retry" onClick={()=>{setError('');void load();}}>Try again</button>}
   </div>:<>
    <div className="talk-thread-tools">
     {(thread.following||thread.message.muted)&&<button type="button" className="ui-text-action" onClick={()=>void toggle('thread.mute',!thread.message.muted)}>
      {thread.message.muted?'Unmute thread':'Mute thread'}</button>}
     {thread.message.canClose&&<button type="button" className="ui-text-action" onClick={()=>void toggle('thread.close',!thread.message.repliesClosed)}>
      {thread.message.repliesClosed?'Open replies':'Close replies'}</button>}
    </div>
    <ol className="talk-list talk-thread-list" aria-label="Message and replies">
     {row(thread.message,true)}
     {thread.earlier>0&&<li className="talk-closed">{thread.earlier} earlier {thread.earlier===1?'reply':'replies'} hidden.</li>}
     <li className="talk-day"><span>{thread.replies.length?replyLabel(thread.replies.length):'No replies yet'}</span></li>
     {thread.replies.map(r=>row(r))}
    </ol>
    <div ref={end} className="talk-thread-end"/>
    {/* The page's notice sits behind this modal sheet, so problems while replying show here too. */}
    {notice&&<p role="status" tabIndex={onReportUnavailable?-1:undefined} className="ui-notice talk-thread-notice" data-tone="warning">{notice}</p>}
    {thread.message.canReply?<Composer id={'talk-reply-'+thread.message.id} spaceId={spaceId} name={thread.spaceName} people={people} meId={meId} leader={leader}
     parentId={thread.message.id} send={send} onNotice={onNotice} onSent={()=>{follow.current=true;setAtEnd(true);onChanged();}} docked={false}/>
     :<p className="talk-closed">{thread.message.removed?'This message was removed, so it cannot get new replies.':'Replies are closed.'}</p>}
   </>}
  </div>}
 </dialog>;
}
