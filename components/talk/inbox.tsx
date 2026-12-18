'use client';
import {useCallback,useEffect,useState} from 'react';
import type {Inbox,InboxSpace} from '../../lib/talk/contract';
import {timeOf,dayDivider,sameDay,spaceTitle} from '../../lib/talk/contract';
import {CalendarDays,Clock3,CornerDownRight,MessageCircle,UsersRound} from '../home-icons';
import {useThreads} from './threads';
import {useSaved} from './saved';
import {useScheduled} from './scheduled';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import './talk.css';

/** Loads the member's spaces (optionally one group's) and refreshes on return. */
export function useInbox(group:string|null=null){
 const [inbox,setInbox]=useState<Inbox|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const load=useCallback(async()=>{
  try{
   const r=await fetch('/api/talk'+(group?'?group='+encodeURIComponent(group):''),{cache:'no-store'});
   const d=await r.json().catch(()=>null);
   if(!r.ok||!Array.isArray(d?.spaces)){setError({status:r.status,text:d?.error??'Talk could not be opened.'});return;}
   setInbox(d as Inbox);setError(null);
  }catch{setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[group]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 return {inbox,error,load};
}

const when=(iso:string|null)=>!iso?'No messages yet':sameDay(iso,new Date().toISOString())?timeOf(iso):dayDivider(iso);

/** Every space the member can read, their own group first, with unread shown in bold and a count. */
export default function TalkInbox(){
 const {inbox,error,load}=useInbox();
 const {view:threads}=useThreads();
 const {view:saved}=useSaved();
 const {view:scheduled}=useScheduled();
 if(!inbox)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening Talk'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 if(!inbox.spaces.length)return <div className="talk-empty-box"><p>Talk opens once a leader places you in a group. Your group's board, your unit's chat and your duty departments will appear here.</p></div>;
 // Groups first (their board, then unit chats), then the duty departments the member belongs to.
 const groups=[...new Map(inbox.spaces.map(s=>[s.groupId,s.groupName])).entries()].sort((a,b)=>Number(a[0]===null)-Number(b[0]===null));
 const row=(s:InboxSpace)=><li key={s.id} data-unread={s.unread>0||s.forYou>0?'true':undefined}>
  <Row href={'/talk/'+s.id} lead={<IconBox>{s.kind==='group'?<UsersRound size={20}/>:s.kind==='department'?<CalendarDays size={20}/>:<MessageCircle size={20}/>}</IconBox>}
   title={<>{spaceTitle(s.kind,s.name)}{s.leader&&<span className="talk-lead"> · You lead</span>}</>}
   detail={when(s.lastAt)} end={s.unread>0||s.forYou>0?<span className="talk-ends">
    {s.forYou>0&&<span className="talk-count" data-for-you="true" aria-hidden="true">@{s.forYou>99?'99+':s.forYou}</span>}
    {s.unread>0&&<span className="talk-count" aria-hidden="true">{s.unread>99?'99+':s.unread}</span>}</span>:undefined}
   label={(spaceTitle(s.kind,s.name))+(s.unread?', '+s.unread+' new':'')+(s.forYou?', '+s.forYou+' for you':'')}/></li>;
 const fresh=threads?.newThreads??0;
 return <div className="talk-inbox">
  <ul className="ui-list talk-threads-entry"><li data-unread={fresh>0?'true':undefined}>
   <Row href="/talk/threads" lead={<IconBox><CornerDownRight size={20}/></IconBox>} title="Threads" detail="Replies to what you wrote, answered or were named in"
    end={fresh>0?<span className="talk-ends"><span className="talk-count" aria-hidden="true">{fresh>99?'99+':fresh}</span></span>:undefined}
    label={'Threads'+(fresh?', '+fresh+' with new replies':'')}/></li>
   <li data-unread={saved?.due?'true':undefined}>
   <Row href="/talk/saved" lead={<IconBox><Clock3 size={20}/></IconBox>} title="Saved" detail="Messages you saved for later, with reminders"
    end={saved?.due?<span className="talk-ends"><span className="talk-count" aria-hidden="true">{saved.due>99?'99+':saved.due}</span></span>:undefined}
    label={'Saved'+(saved?.due?', '+saved.due+(saved.due===1?' reminder due':' reminders due'):'')}/></li>
   {!!scheduled?.items.length&&<li data-unread={scheduled.items.some(i=>i.notSent)?'true':undefined}>
   <Row href="/talk/scheduled" lead={<IconBox><CalendarDays size={20}/></IconBox>} title="Scheduled"
    detail={scheduled.items.length===1?'1 post waiting to go out':scheduled.items.length+' posts waiting to go out'} label={'Scheduled, '+scheduled.items.length+' waiting'}/></li>}</ul>
  {groups.map(([id,name])=><section key={id??'departments'} aria-label={name??'Duty departments'}>
  {groups.length>1&&<h2 className="ui-section-title">{name??'Duty departments'}</h2>}
  <ul className="ui-list">{inbox.spaces.filter(s=>s.groupId===id).map(row)}</ul></section>)}</div>;
}
