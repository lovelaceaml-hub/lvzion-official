'use client';
import {useCallback,useState} from 'react';
import {dayDivider,replyLabel,sameDay,timeOf,type ThreadsView,spaceTitle} from '../../lib/talk/contract';
import {CornerDownRight} from '../home-icons';
import {IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import TalkListStatus from './list-status';
import {useLeaderRoomRecheck,useTalkRefresh} from './use-talk-refresh';
import {isGroupLeaderSpace} from './space-kind';
import './talk.css';
import './lists.css';

/** Loads the threads inbox and refreshes it on return to the page. */
export function useThreads(accessKey?:string|null){
 const [snapshot,setView]=useState<{view:ThreadsView;accessKey?:string}|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useTalkRefresh(useCallback(async(signal:AbortSignal)=>{
  if(accessKey===null)return false;
  try{
   const response=await fetch('/api/talk/threads',{cache:'no-store',signal});
   const data=await response.json().catch(()=>null);
   if(signal.aborted)return false;
   if(!response.ok||!Array.isArray(data?.threads)){
    setView(null);
    setError({status:response.status,text:data?.error??'Threads could not be opened.'});
    return false;
   }
   setView({view:data as ThreadsView,accessKey});
   setError(null);
   return true;
  }catch{
   if(!signal.aborted){setView(null);setError({status:0,text:'Check your connection and try again.'});}
   return false;
  }
 },[accessKey]));
 return {view:snapshot?.accessKey===accessKey?snapshot?.view??null:null,error,load};
}

const when=(iso:string)=>sameDay(iso,new Date().toISOString())?'today '+timeOf(iso):dayDivider(iso);
const excerpt=(text:string|null,max=80)=>!text?'':text.length>max?text.slice(0,max-1).trimEnd()+'…':text;

/** Every thread the member follows (tk-f21), newest reply first. Opening one opens its replies in its space. */
export default function TalkThreads(){
 const {view,error,load}=useThreads();
 useLeaderRoomRecheck(Boolean(view?.threads.some(item=>isGroupLeaderSpace(item.spaceKind))),load);
 if(!view)return <TalkListStatus label="threads" error={error} signIn={signInFrom('/talk/threads')} retry={()=>{void load();}}/>;
 if(!view.threads.length)return <div className="talk-empty-box"><p>No threads yet. Replies to messages you wrote, answered or were mentioned in appear here.</p></div>;
 return <ul className="ui-list talk-threads" aria-label="Threads">
  {view.threads.map(({spaceId,spaceKind,spaceName,message:m})=>{
   const where=spaceTitle(spaceKind,spaceName);
   const what=m.removed?'Removed message':(m.mine?'You':m.authorName??'Member')+': '+(excerpt(m.body)||(m.forward?'Forwarded message':'Picture or file'));
   return <li key={m.id} data-unread={m.replyNew>0?'true':undefined}>
    <Row href={'/talk/'+spaceId+'#thread-'+m.id} lead={<IconBox><CornerDownRight size={20}/></IconBox>} title={what}
     detail={where+' · '+replyLabel(m.replyCount)+(m.lastReplyAt?' · '+when(m.lastReplyAt):'')}
     end={m.replyNew>0?<span className="talk-count" aria-hidden="true">{m.replyNew>99?'99+':m.replyNew}</span>:undefined}
     label={what+', in '+where+', '+replyLabel(m.replyCount)+(m.replyNew?', '+m.replyNew+' new':'')}/></li>;
  })}
 </ul>;
}
