'use client';
import {useCallback,useEffect,useState} from 'react';
import {dayDivider,replyLabel,sameDay,timeOf,type ThreadsView} from '../../lib/talk/contract';
import {CornerDownRight,MessageCircle} from '../home-icons';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import './talk.css';

/** Loads the threads inbox and refreshes it on return to the page. */
export function useThreads(){
 const [view,setView]=useState<ThreadsView|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useCallback(async()=>{
  try{
   const r=await fetch('/api/talk/threads',{cache:'no-store'});
   const d=await r.json().catch(()=>null);
   if(!r.ok||!Array.isArray(d?.threads)){setError({status:r.status,text:d?.error??'Threads could not be opened.'});return;}
   setView(d as ThreadsView);setError(null);
  }catch{setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 return {view,error,load};
}

const when=(iso:string)=>sameDay(iso,new Date().toISOString())?'today '+timeOf(iso):dayDivider(iso);
const excerpt=(text:string|null,max=80)=>!text?'':text.length>max?text.slice(0,max-1).trimEnd()+'…':text;

/** Every thread the member follows (tk-f21), newest reply first. Opening one opens its replies in its space. */
export default function TalkThreads(){
 const {view,error,load}=useThreads();
 if(!view)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening threads'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk/threads')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 if(!view.threads.length)return <div className="talk-empty-box"><p>No threads yet. When someone replies to a message you wrote, answered or were named in, it shows here.</p></div>;
 return <ul className="ui-list talk-threads" aria-label="Threads">
  {view.threads.map(({spaceId,spaceKind,spaceName,message:m})=>{
   const where=spaceKind==='group'?spaceName+' board':spaceName+' chat';
   const what=m.removed?'Removed message':(m.mine?'You':m.authorName??'Member')+': '+(excerpt(m.body)||(m.forward?'Forwarded message':'Picture or file'));
   return <li key={m.id} data-unread={m.replyNew>0?'true':undefined}>
    <Row href={'/talk/'+spaceId+'#thread-'+m.id} lead={<IconBox><CornerDownRight size={20}/></IconBox>} title={what}
     detail={where+' · '+replyLabel(m.replyCount)+(m.lastReplyAt?' · last '+when(m.lastReplyAt):'')}
     end={m.replyNew>0?<span className="talk-count" aria-hidden="true">{m.replyNew>99?'99+':m.replyNew}</span>:undefined}
     label={what+', in '+where+', '+replyLabel(m.replyCount)+(m.replyNew?', '+m.replyNew+' new':'')}/></li>;
  })}
 </ul>;
}
