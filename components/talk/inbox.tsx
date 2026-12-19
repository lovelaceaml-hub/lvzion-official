'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {talkSpaceTitle,isGroupLeaderSpace} from './space-kind';
import type {Inbox,InboxSpace} from '../../lib/talk/contract';
import {timeOf,dayDivider,sameDay} from '../../lib/talk/contract';
import {CalendarDays,ChevronRight,Clock3,CornerDownRight,MessageCircle,UsersRound} from '../home-icons';
import {useThreads} from './threads';
import {useSaved} from './saved';
import {useScheduled} from './scheduled';
import {EmptyState,IconBox,Row} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import './talk.css';

/** Loads the member's spaces (optionally one group's) and refreshes on return. */
export function useInbox(group:string|null=null,workspace=false){
 const [inbox,setInbox]=useState<Inbox|null>(null),[error,setError]=useState<{status:number;text:string}|null>(null);
 const sequence=useRef(0);
 const load=useCallback(async()=>{
  const current=++sequence.current;
  try{
   const r=await fetch('/api/talk'+(group?'?group='+encodeURIComponent(group):''),{cache:'no-store'});
   const d=await r.json().catch(()=>null);
   if(current!==sequence.current)return;
   if(!r.ok||!Array.isArray(d?.spaces)){
    if(workspace&&[401,403,404].includes(r.status))setInbox(null);
    setError({status:r.status,text:d?.error??'Talk could not be opened.'});return;
   }
   setInbox(d as Inbox);setError(null);
  }catch{if(current===sequence.current)setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[group,workspace]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  if(workspace)window.addEventListener('pageshow',refresh);
  return()=>{sequence.current++;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('pageshow',refresh);};
 },[load,workspace]);
 return {inbox,error,load};
}

const when=(iso:string|null)=>!iso?'No messages yet':sameDay(iso,new Date().toISOString())?timeOf(iso):dayDivider(iso);

/** Every space the member can read, their own group first, with unread shown in bold and a count. */
export default function TalkInbox({navigation}:{navigation?:{selected:string|null;denied:ReadonlySet<string>;revision:number}}={}){
 const {inbox,error,load}=useInbox(null,Boolean(navigation));
 const revision=navigation?.revision;
 const lastRevision=useRef(revision);
 useEffect(()=>{
  if(revision===lastRevision.current)return;
  lastRevision.current=revision;
  void load();
 },[load,revision]);
 const {view:threads}=useThreads();
 const {view:saved}=useSaved();
 const {view:scheduled}=useScheduled();
 if(!inbox)return <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening Talk'} role="status"
  action={error?.status===401?<a className="ui-button" href={signInFrom('/talk')}>Sign in</a>:error?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:undefined}>{error?.text??'One moment…'}</EmptyState></div>;
 const spaces=navigation?inbox.spaces.filter(s=>!navigation.denied.has(s.id)):inbox.spaces;
 if(!spaces.length&&!navigation)return <div className="talk-empty-box"><p>Talk opens once a leader places you in a group. Your group's board, your unit's chat and your duty departments will appear here.</p></div>;
 const groups=[...new Map(spaces.map(s=>[s.groupId,s.groupName])).entries()].sort((a,b)=>Number(a[0]===null)-Number(b[0]===null));
 const row=(s:InboxSpace)=>{
  const href='/talk/'+s.id;
  const lead=<IconBox>{(s.kind==='group'||isGroupLeaderSpace(s.kind))?<UsersRound size={20}/>:s.kind==='department'?<CalendarDays size={20}/>:<MessageCircle size={20}/>}</IconBox>;
  const name=talkSpaceTitle(s.kind,s.name);
  const title=<>{name}{s.leader&&<span className="talk-lead"> · You lead</span>}</>;
  const detail=when(s.lastAt);
  const label=name+(s.unread?', '+s.unread+' new':'')+(s.forYou?', '+s.forYou+' for you':'');
  const end=s.unread>0||s.forYou>0?<span className="talk-ends">
   {s.forYou>0&&<span className="talk-count" data-for-you="true" aria-hidden="true">@{s.forYou>99?'99+':s.forYou}</span>}
   {s.unread>0&&<span className="talk-count" aria-hidden="true">{s.unread>99?'99+':s.unread}</span>}</span>:undefined;
  return <li key={s.id} data-unread={s.unread>0||s.forYou>0?'true':undefined}>
   {navigation?<Link href={href} scroll={false} prefetch={false} className="ui-row" data-talk-room={s.id} aria-label={label} aria-current={navigation.selected===s.id?'page':undefined}>
    {lead}<span className="ui-row-body"><strong>{title}</strong><small>{detail}</small></span>{end}<ChevronRight size={18}/>
   </Link>:<Row href={href} lead={lead} title={title} detail={detail} end={end} label={label}/>}
  </li>;
 };
 const fresh=threads?.newThreads??0;
 const shortcuts=<ul className="ui-list talk-threads-entry"><li data-unread={fresh>0?'true':undefined}>
   <Row href="/talk/threads" lead={<IconBox><CornerDownRight size={20}/></IconBox>} title="Threads" detail="Replies to what you wrote, answered or were named in"
    end={fresh>0?<span className="talk-ends"><span className="talk-count" aria-hidden="true">{fresh>99?'99+':fresh}</span></span>:undefined}
    label={'Threads'+(fresh?', '+fresh+' with new replies':'')}/></li>
   <li data-unread={saved?.due?'true':undefined}>
   <Row href="/talk/saved" lead={<IconBox><Clock3 size={20}/></IconBox>} title="Saved" detail="Messages you saved for later, with reminders"
    end={saved?.due?<span className="talk-ends"><span className="talk-count" aria-hidden="true">{saved.due>99?'99+':saved.due}</span></span>:undefined}
    label={'Saved'+(saved?.due?', '+saved.due+(saved.due===1?' reminder due':' reminders due'):'')}/></li>
   {!!scheduled?.items.length&&<li data-unread={scheduled.items.some(i=>i.notSent)?'true':undefined}>
   <Row href="/talk/scheduled" lead={<IconBox><CalendarDays size={20}/></IconBox>} title="Scheduled"
    detail={scheduled.items.length===1?'1 post waiting to go out':scheduled.items.length+' posts waiting to go out'} label={'Scheduled, '+scheduled.items.length+' waiting'}/></li>}
   {navigation&&<>
    <li><Row href="/talk/settings" title="Talk settings" detail="Levels, message previews and quiet hours"/></li>
    <li><Row href="/talk/activity" title="Activity" detail="Mentions, replies and reactions"/></li>
   </>}</ul>;
 return <div className="talk-inbox">
  {!navigation&&shortcuts}
  {!spaces.length&&<p className="talk-empty-box">Your conversations will appear here when you join a group or department.</p>}
  {groups.map(([id,name])=><section key={id??'departments'} aria-label={name??'Duty departments'}>
   {(navigation||groups.length>1)&&<h2 className="ui-section-title">{name??'Duty departments'}</h2>}
   <ul className="ui-list">{spaces.filter(s=>s.groupId===id).map(row)}</ul>
  </section>)}
  {navigation&&<section aria-label="In Talk"><h2 className="ui-section-title">In Talk</h2>{shortcuts}</section>}
 </div>;
}
