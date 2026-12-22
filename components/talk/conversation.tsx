'use client';
import {Fragment,useCallback,useEffect,useEffectEvent,useLayoutEffect,useRef,useState,type ReactNode,type MouseEvent as ReactMouseEvent} from 'react';
import {dayDivider,firstUnread,micros,isSavedReceipt,sameDay,startsGroup,timeOf,type Message,type Person,type SpaceView} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {ArrowDown,CornerDownRight,MessageCircle,Pin,Smile} from '../home-icons';
import {EmptyState} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import {EmojiPicker,QUICK,remember} from './emoji';
import {useTalkLive} from './live';
import {isGroupLeaderSpace} from './space-kind';
import Composer,{type Send} from './composer';
import {Avatar,MessageContent,ReplySummary,type Editing} from './message';
import ThreadSheet from './thread';
import {DepartmentBar} from './card';
import ForwardSheet from './forward';
import PollSheet from './poll';
import {ScheduleSheet} from './scheduled';
import SaveSheet from './save';
import ReportSheet,{useTalkReporting} from './report-sheet';
import './talk.css';

const POLL_MS=60000;

/** Sends one Talk command. A retry of the same action (after a dropped connection) reuses its request id. */
function useSend(onNotice:(text:string)=>void,after:()=>Promise<void>,afterRead?:()=>void):Send{
 const pending=useRef(new Map<string,string>());
 return useCallback(async(op,input,quiet)=>{
  const fingerprint=JSON.stringify([op,input]);
  const requestId=pending.current.get(fingerprint)??newRequestId();
  pending.current.set(fingerprint,requestId);
  try{
   const response=await fetch('/api/talk/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,requestId,...input})});
   const result=await response.json().catch(()=>null);
   if(!response.ok){
    if(response.status<500)pending.current.delete(fingerprint);
    onNotice(result?.error??'This could not be saved.');
    if(response.status===403||response.status===409)await after();
    return null;
   }
   // Without a receipt the save is unconfirmed: keep the request id so trying again cannot post twice.
   if(!isSavedReceipt(result)){onNotice('The save could not be confirmed. Try again; it will not be sent twice.');return null;}
   pending.current.delete(fingerprint);
   if(op==='read')afterRead?.();
   if(!quiet)await after();
   return result as {ok:true;id:string;uploadUrl?:string};
  }catch{onNotice('Could not reach the server. Check your connection and try again.');return null;}
 },[onNotice,after,afterRead]);
}

/**
 * The shared Talk conversation (Slack study, step pl-06): newest at the bottom, a person's messages grouped,
 * day dividers, a New line at the first unread message, jump to newest, pins, any emoji, pictures and files,
 * press and hold (or the ... button) for actions, replies one level deep in a side sheet, and @mentions.
 * Used by /talk/<space> and Our Group's Talk tab.
 */
export default function TalkConversation({spaceId,header,workspace,back}:{spaceId:string;header?:(view:SpaceView)=>ReactNode;
 workspace?:{denySpace:(id:string,status:number)=>void;allowSpace:(id:string)=>void;refreshInbox:()=>void}|null;back?:ReactNode}){
 const v2=Boolean(workspace);
 const reportingEnabled=useTalkReporting();
 const [reporting,setReporting]=useState<string|null>(null);
 const [view,setView]=useState<SpaceView|null>(null),[older,setOlder]=useState<Message[]>([]),[hasOlder,setHasOlder]=useState(false);
 const [error,setError]=useState<{status:number;text:string}|null>(null),[notice,setNotice]=useState('');
 const [editing,setEditing]=useState<Editing>(null),[thread,setThread]=useState<string|null>(null),[version,setVersion]=useState(0);
 const [people,setPeople]=useState<Person[]>([]),[composerKey,setComposerKey]=useState(0);
 const [actions,setActions]=useState<Message|null>(null),[picker,setPicker]=useState<Message|null>(null),[forwarding,setForwarding]=useState<Message|null>(null),[saving,setSaving]=useState<Message|null>(null),[polling,setPolling]=useState(false),[scheduling,setScheduling]=useState<{text:string;clear:()=>void}|null>(null);
 const [newLine,setNewLine]=useState<string|null|undefined>(undefined),[away,setAway]=useState(false),[atEnd,setAtEnd]=useState(true);
 const sequence=useRef(0),accessEpoch=useRef(0),list=useRef<HTMLOListElement>(null),sheet=useRef<HTMLDialogElement>(null);
 const root=useRef<HTMLDivElement>(null);
 const statusHeading=useRef<HTMLHeadingElement>(null);
 const hold=useRef<number|undefined>(undefined);
 const stick=useRef(true),readSent=useRef(''),olderRef=useRef<Message[]>([]);
 const scrollPane=useCallback(()=>v2&&window.matchMedia('(min-width:640px)').matches?
  root.current?.closest<HTMLElement>('.talk-workspace-detail')??null:null,[v2]);
 // The visual viewport can shrink without resizing the page when the software keyboard opens.
 const hasView=Boolean(view);
 useEffect(()=>{
  const room=root.current,viewport=window.visualViewport;
  if(!room||!viewport)return;
  const scope=room.closest<HTMLElement>('.talk-workspace')??room;
  let keyboardComposer:Element|null=null;
  const reset=()=>{
   keyboardComposer=null;
   delete scope.dataset.talkKeyboard;
   for(const name of ['--talk-keyboard-bottom','--talk-visible-top','--talk-visible-height'])scope.style.removeProperty(name);
  };
  const fit=()=>{
   const focused=document.activeElement;
   const composer=focused?.closest('.talk-composer');
   if(!room.contains(focused)||!composer||viewport.scale!==1||window.innerHeight-viewport.height<120){reset();return;}
   // Focusing Send or an attachment button must not move the composer before pointer-up.
   if(focused?.matches('.talk-input'))keyboardComposer=composer;
   if(composer!==keyboardComposer){reset();return;}
   scope.dataset.talkKeyboard='';
   scope.style.setProperty('--talk-keyboard-bottom',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
   scope.style.setProperty('--talk-visible-top',viewport.offsetTop+'px');
   scope.style.setProperty('--talk-visible-height',viewport.height+'px');
  };
  viewport.addEventListener('resize',fit);viewport.addEventListener('scroll',fit);
  const focusOut=(event:FocusEvent)=>{if(!room.contains(event.relatedTarget as Node))reset();};
  room.addEventListener('focusin',fit);room.addEventListener('focusout',focusOut);
  return()=>{
   viewport.removeEventListener('resize',fit);viewport.removeEventListener('scroll',fit);
   room.removeEventListener('focusin',fit);room.removeEventListener('focusout',focusOut);reset();
  };
 },[hasView]);
 const scrollHeight=()=>scrollPane()?.scrollHeight??document.documentElement.scrollHeight;
 const bottom=useCallback((behavior:ScrollBehavior='auto')=>{
  const pane=scrollPane();
  if(pane)pane.scrollTo({top:pane.scrollHeight,behavior});
  else window.scrollTo({top:document.documentElement.scrollHeight,behavior});
 },[scrollPane]);

 const clearIfAccessLost=useCallback((status:number,text:unknown)=>{
  if(![401,403,404].includes(status))return false;
  accessEpoch.current++;sequence.current++;
  window.clearTimeout(hold.current);
  olderRef.current=[];setView(null);setOlder([]);setHasOlder(false);setPeople([]);setNewLine(undefined);
  setActions(null);setEditing(null);setPicker(null);setThread(null);setForwarding(null);setSaving(null);
  setPolling(false);setScheduling(null);setReporting(null);setNotice('');setComposerKey(k=>k+1);
  setError({status,text:typeof text==='string'?text:'This conversation could not be opened.'});
  workspace?.denySpace(spaceId,status);
  return true;
 },[workspace,spaceId]);

 const load=useCallback(async()=>{
  const id=++sequence.current;
  try{
   const response=await fetch('/api/talk/space/'+spaceId,{cache:'no-store'});
   const result=await response.json().catch(()=>null);
   if(id!==sequence.current)return;
   if(!response.ok||!result?.space||(v2&&result.space.id!==spaceId)){
    // Signed out, moved out of the group or unit, or the space is gone: drop everything already shown.
    if(clearIfAccessLost(response.status,result?.error))return;
    setError({status:response.status,text:result?.error??'This conversation could not be opened.'});return;
   }
   // Earlier pages the member opened are fetched again too, so edits, removals and reactions show there as well.
   const oldest=olderRef.current[0]?.createdAt;
   let earlier:Message[]|null=null;
   if(oldest&&result.messages?.length){
    earlier=[];let cursor:string=result.messages[0].createdAt;
    for(let page=0;page<20;page++){
     const more=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(cursor),{cache:'no-store'});
     const got=await more.json().catch(()=>null);
     if(id!==sequence.current||clearIfAccessLost(more.status,got?.error))return;
     if(!more.ok||!got?.messages){earlier=null;break;}
     earlier=[...got.messages,...earlier];
     if(!got.more||!got.messages.length||micros(got.messages[0].createdAt)<=micros(oldest))break;
     cursor=got.messages[0].createdAt;
    }
    if(id!==sequence.current)return;
    if(earlier)earlier=earlier.filter(m=>micros(m.createdAt)>=micros(oldest));
   }
   workspace?.allowSpace(spaceId);
   workspace?.refreshInbox();
   setView(result as SpaceView);setError(null);setVersion(v=>v+1);
   if(Array.isArray(result.people))setPeople(result.people as Person[]);
   if(earlier){olderRef.current=earlier;setOlder(earlier);}
  }catch{if(id===sequence.current)setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[clearIfAccessLost,spaceId,v2,workspace]);
 const send=useSend(setNotice,load,workspace?.refreshInbox);
 const checkThreadAccess=useCallback(()=>{setThread(null);setReporting(null);void load();},[load]);
 const cancelReport=useCallback(()=>setReporting(null),[]);
 // Someone read up to a time: reload (at most every 3 seconds) only if one of my own shown messages is at or before it,
 // so my Seen by counts move while the page is open and nobody else's page reloads for it.
 const viewRef=useRef<SpaceView|null>(null);viewRef.current=view;
 const seenWait=useRef<number|undefined>(undefined);
 const onSeen=useCallback((at:string)=>{
  const v=viewRef.current;if(!v)return;
  const mine=[...olderRef.current,...v.messages].some(m=>m.mine&&!m.removed&&micros(m.createdAt)<=micros(at));
  if(!mine&&thread===null)return;
  if(seenWait.current!==undefined)return;
  seenWait.current=window.setTimeout(()=>{seenWait.current=undefined;void load();},3000);
 },[load,thread]);
 useEffect(()=>()=>{window.clearTimeout(seenWait.current);window.clearTimeout(hold.current);accessEpoch.current++;sequence.current++;},[]);
 const live=useTalkLive(view?spaceId:null,load,onSeen);

 useEffect(()=>{
  setView(null);setOlder([]);olderRef.current=[];setHasOlder(false);setNewLine(undefined);setComposerKey(k=>k+1);setEditing(null);setThread(null);setPeople([]);stick.current=true;readSent.current='';
  void load();
 },[load]);
 // A live subscription can outlast a department membership. Recheck access even while connected.
 const recheckAccess=v2||Boolean(reporting)||view?.space.kind==='department'||Boolean(view&&isGroupLeaderSpace(view.space.kind));
 useEffect(()=>{
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  window.addEventListener('online',refresh);
  if(v2)window.addEventListener('pageshow',refresh);
  const timer=!live||recheckAccess?window.setInterval(refresh,POLL_MS):undefined;
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);window.removeEventListener('pageshow',refresh);window.clearInterval(timer);};
 },[load,live,recheckAccess,v2]);

 const messages=view?[...older.filter(o=>!view.messages.some(m=>m.id===o.id)),...view.messages]:[];
 // The New line is placed once, from where the member had read up to when the space opened.
 useEffect(()=>{if(view&&newLine===undefined)setNewLine(firstUnread(view.messages,view.readAt,view.me.id));},[view,newLine]);
 // Mark read up to the newest message once the member can see it: the page is open and scrolled to the end.
 const newest=view?.messages.at(-1)?.createdAt??null;
 const inThread=thread!==null;
 const reportVisible=reportingEnabled&&reporting&&(inThread||messages.some(m=>m.id===reporting&&!m.removed));
 useEffect(()=>{if(reporting&&!reportVisible)cancelReport();},[cancelReport,reporting,reportVisible]);
 function reportNotice(text:string){
  cancelReport();
  setNotice(text);
  requestAnimationFrame(()=>{
   root.current?.querySelector<HTMLElement>(inThread?'.talk-thread[open] .talk-thread-notice':'.talk-notice')?.focus();
  });
 }
 useEffect(()=>{
  // Not while the replies sheet covers the conversation; checked again when it closes.
  if(!view||!newest||!atEnd||thread!==null||document.visibilityState!=='visible'||readSent.current===newest)return;
  if(view.readAt&&micros(view.readAt)>=micros(newest)){readSent.current=newest;return;}
  readSent.current=newest;
  // The database's own time string, so the read position keeps all six fraction digits.
  void send('read',{spaceId,at:newest},true).then(done=>{if(!done&&readSent.current===newest)readSent.current='';});
 },[view,newest,atEnd,thread,send,spaceId]);
 // Stay at the newest message unless the member has scrolled up to read.
 useLayoutEffect(()=>{if(stick.current)bottom();},[messages.length,view,bottom]);
 useEffect(()=>{
  const onScroll=(event:Event)=>{
   const pane=scrollPane();
   if(pane?event.target!==pane:event.target!==document&&event.target!==window)return;
   const gap=pane?pane.scrollHeight-pane.scrollTop-pane.clientHeight:document.documentElement.scrollHeight-window.scrollY-window.innerHeight;
   stick.current=gap<120;setAtEnd(gap<120);setAway(gap>400);
  };
  // A wide conversation scrolls inside the workspace. Capture that scroll as well as the phone page's.
  window.addEventListener('scroll',onScroll,{capture:v2,passive:true});
  // Opening Little or folding the device changes the viewport without changing the message data.
  const pane=root.current?.closest<HTMLElement>('.talk-workspace-detail');
  const resized=()=>{if(stick.current)bottom();};
  const observer=pane?new ResizeObserver(resized):null;
  if(pane)observer?.observe(pane);
  window.addEventListener('resize',resized);
  return()=>{window.removeEventListener('scroll',onScroll,v2);window.removeEventListener('resize',resized);observer?.disconnect();};
 },[bottom,hasView,scrollPane,v2]);
 useEffect(()=>{const d=sheet.current;if(!d)return;if(actions&&!d.open)d.showModal();if(!actions&&d.open)d.close();},[actions]);

 async function loadOlder(){
  const first=messages[0];if(!first)return;
  const height=scrollHeight(),epoch=accessEpoch.current;
  const response=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(first.createdAt),{cache:'no-store'});
  const result=await response.json().catch(()=>null) as SpaceView|null;
  if(epoch!==accessEpoch.current||clearIfAccessLost(response.status,(result as {error?:string}|null)?.error))return;
  if(!response.ok||!result?.messages){setNotice('Older messages could not be loaded.');return;}
  stick.current=false;
  olderRef.current=[...result.messages,...olderRef.current];setOlder(olderRef.current);setHasOlder(result.more);
  requestAnimationFrame(()=>{if(epoch===accessEpoch.current)(scrollPane()??window).scrollBy({top:scrollHeight()-height});});
 }
 // A pin can be older than the loaded pages: load earlier pages until its message is there, then go to it.
 async function openPin(event:ReactMouseEvent,id:string){
  if(document.getElementById('m-'+id))return;
  event.preventDefault();
  await goTo(id);
 }
 async function goTo(id:string){
  const epoch=accessEpoch.current;
  let loaded=[...olderRef.current,...(view?.messages??[])];
  for(let page=0;page<20&&!loaded.some(m=>m.id===id);page++){
   const first=loaded[0];if(!first)break;
   const response=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(first.createdAt),{cache:'no-store'});
   const result=await response.json().catch(()=>null) as SpaceView|null;
   if(epoch!==accessEpoch.current||clearIfAccessLost(response.status,(result as {error?:string}|null)?.error))return;
   if(!response.ok||!result?.messages?.length){setNotice('That message could not be loaded.');return;}
   stick.current=false;
   olderRef.current=[...result.messages,...olderRef.current];loaded=[...result.messages,...loaded];
   setOlder(olderRef.current);setHasOlder(result.more);
   if(!result.more)break;
  }
  if(!loaded.some(m=>m.id===id)){setNotice('That message is no longer here.');return;}
  requestAnimationFrame(()=>{
   if(epoch!==accessEpoch.current)return;
   const message=document.getElementById('m-'+id);
   message?.scrollIntoView({block:'center'});
   if(v2)message?.focus({preventScroll:true});
  });
 }
 // A conversation link may target a message or a thread. Keep the URL in the gated workspace so history can replay it.
 const linkDone=useRef('');
 const openHash=useEffectEvent(()=>{
  const hash=window.location.hash;
  if(linkDone.current===hash)return;
  linkDone.current=hash;
  const hit=/^#(m|thread)-([0-9a-f-]{36})$/i.exec(hash);
  if(!hit){if(v2)setThread(null);return;}
  if(!v2)history.replaceState(null,'',window.location.pathname+window.location.search);
  const id=hit[2].toLowerCase();
  if(hit[1]==='thread'){setThread(id);return;}
  if(v2)setThread(null);
  stick.current=false;
  void goTo(id);
 });
 const ready=Boolean(view);
 useEffect(()=>{
  if(!ready){linkDone.current='';return;}
  openHash();
  if(!v2)return;
  const update=()=>openHash();
  window.addEventListener('hashchange',update);
  return()=>window.removeEventListener('hashchange',update);
 },[ready,v2]);
 const accessDenied=Boolean(error&&[401,403,404].includes(error.status));
 useLayoutEffect(()=>{
  if(!v2)return;
  if(accessDenied){statusHeading.current?.focus();return;}
  if(ready)root.current?.querySelector<HTMLElement>('[data-talk-conversation-title]')?.focus({preventScroll:true});
 },[v2,ready,accessDenied]);
 useEffect(()=>{if(view&&!older.length)setHasOlder(view.more);},[view,older.length]);

 async function saveEdit(){
  if(!editing)return;
  if(await send('message.edit',{messageId:editing.id,body:editing.body.trim()||null}))setEditing(null);
 }
 const react=(m:Message,emoji:string)=>{remember(emoji);const mine=m.reactions.some(r=>r.emoji===emoji&&r.mine);void send('react',{messageId:m.id,emoji,on:!mine},true).then(()=>load());};
 const vote=(m:Message,choices:number[])=>send('poll.vote',{messageId:m.id,choices});

 // Press and hold opens the actions; a short tap does nothing so links and pictures still open.
 const press=(m:Message)=>({
  onPointerDown:(e:React.PointerEvent)=>{if(e.pointerType==='mouse')return;window.clearTimeout(hold.current);hold.current=window.setTimeout(()=>{navigator.vibrate?.(8);setActions(m);},450);},
  onPointerUp:()=>window.clearTimeout(hold.current),onPointerLeave:()=>window.clearTimeout(hold.current),onPointerCancel:()=>window.clearTimeout(hold.current),
  onContextMenu:(e:React.MouseEvent)=>{e.preventDefault();setActions(m);},
 });

 if(!view)return <div className="talk" data-state={error?'error':'loading'}>
  {back}
  {v2&&accessDenied?<div className="talk-empty-box" role="status">
   <h2 tabIndex={-1} ref={statusHeading}>Not available right now</h2>
   <p>{error?.text}</p>
   {error?.status===401&&<a className="ui-button" href={signInFrom('/talk/'+spaceId)}>Sign in</a>}
  </div>:<div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening the conversation'} role="status"
   action={error&&error.status!==403&&error.status!==401?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:error?.status===401?<a className="ui-button" href={signInFrom('/talk/'+spaceId)}>Sign in</a>:undefined}>
   {error?.text}</EmptyState></div>}
 </div>;

 const space=view.space;
 const leaderRoom=isGroupLeaderSpace(space.kind);
 const who=(m:Message)=>m.kind==='milestone'?'Celebration':m.kind==='card'?'Worship Duty':m.mine?'You':m.authorName??'Member';

 return <div ref={root} className="talk" data-space={space.id} data-live={live?'true':undefined}>
  {header?.(view)}
  <p className="talk-who">{space.who}</p>
  {space.department&&<DepartmentBar info={space.department} leader={space.leader} onSwitch={on=>void send('department.weekly',{spaceId:space.id,on})}/>}
  {view.pinned.length>0&&<section className="talk-pins" aria-label="Pinned">
   {view.pinned.slice(0,3).map(m=><a key={m.id} href={'#m-'+m.id} className="talk-pin" onClick={e=>void openPin(e,m.id)}><Pin size={16}/><span><strong>{who(m)}</strong> {m.body??(m.forward?'Forwarded message':'Picture or file')}</span></a>)}
  </section>}
  {hasOlder&&<button type="button" className="ui-text-action talk-older" onClick={()=>{void loadOlder();}}>Show earlier messages</button>}
  {messages.length===0?<div className="talk-empty-box"><p>No messages yet.</p></div>:
  <ol ref={list} className="talk-list" aria-label={'Messages in '+space.name}>
   {messages.map((m,i)=>{
    const prev=messages[i-1],first=startsGroup(prev,m);
    return <Fragment key={m.id}>
     {(!prev||!sameDay(prev.createdAt,m.createdAt))&&<li className="talk-day" aria-hidden="false"><span>{dayDivider(m.createdAt)}</span></li>}
     {newLine===m.id&&<li className="talk-new" id="talk-new"><span>New</span></li>}
     <li id={'m-'+m.id} tabIndex={v2?-1:undefined} className="talk-msg" data-first={first?'true':undefined} data-mine={m.mine?'true':undefined} data-kind={m.kind} data-pinned={m.pinned?'true':undefined}
      data-for-me={m.forMe?'true':undefined} data-removed={m.removed?'true':undefined} {...(m.removed?{}:press(m))}>
      {first?<Avatar name={m.kind==='card'?'Worship Duty':m.authorName} milestone={m.kind==='milestone'}/>:<span className="talk-gutter" aria-hidden="true"/>}
      <div className="talk-main">
       {first&&<div className="talk-meta"><strong>{who(m)}</strong><time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time>{m.pinned&&<span className="talk-tag"><Pin size={12}/>Pinned</span>}</div>}
       <MessageContent message={m} meId={view.me.id} who={who(m)} editing={editing} setEditing={setEditing} saveEdit={()=>void saveEdit()} react={react} openPicker={setPicker} vote={vote}
        refresh={()=>void load()} onNotice={setNotice}/>
       <ReplySummary message={m} onOpen={()=>{setNotice('');setThread(m.id);}}/>
      </div>
      {!m.removed&&<button type="button" className="talk-more" aria-label={'Actions for '+who(m)+"'s message"} onClick={()=>setActions(m)}>···</button>}
     </li>
    </Fragment>;
   })}
  </ol>}
  {away&&<button type="button" className="talk-jump" onClick={()=>{stick.current=true;bottom(window.matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth');}}><ArrowDown size={16}/>Newest</button>}
  {notice&&<p role="status" tabIndex={reportingEnabled?-1:undefined} className="ui-notice talk-notice" data-tone="warning">{notice}</p>}

  <Composer key={composerKey} id={'talk-draft-'+space.id} spaceId={spaceId} name={space.name} people={people} meId={view.me.id} leader={space.leader}
   send={send} onNotice={setNotice} onSent={()=>{stick.current=true;}} onPoll={()=>{setNotice('');setPolling(true);}}
   onSchedule={d=>{setNotice('');setScheduling(d);}}/>

  <dialog ref={sheet} className="ui-sheet talk-actions" aria-label="Message actions" onClose={()=>setActions(null)} onClick={e=>{if(e.target===sheet.current)setActions(null);}}>
   {actions&&<div className="ui-sheet-body">
    <header className="talk-sheet-head"><h2>Message actions</h2></header>
    <div className="talk-quick" role="group" aria-label="React">
     {QUICK.map(e=><button key={e} type="button" aria-label={'React with '+e} aria-pressed={actions.reactions.some(r=>r.emoji===e&&r.mine)} onClick={()=>{react(actions,e);setActions(null);}}>{e}</button>)}
     <button type="button" aria-label="More emoji" onClick={()=>{setPicker(actions);setActions(null);}}><Smile size={22}/></button>
    </div>
    <div className="talk-action-list">
     {actions.canReply&&!actions.parentId&&thread!==actions.id&&<button type="button" onClick={()=>{setNotice('');setThread(actions.id);setActions(null);}}><CornerDownRight size={18}/> Reply</button>}
     {!leaderRoom&&actions.kind==='message'&&<button type="button" onClick={()=>{setNotice('');setForwarding(actions);setActions(null);}}>Forward</button>}
     {!actions.saved&&<button type="button" onClick={()=>{setNotice('');setSaving(actions);setActions(null);}}>Save for later</button>}
     {actions.saved&&<button type="button" onClick={()=>{setNotice('');setSaving(actions);setActions(null);}}>{actions.remindAt?'Change reminder':'Add a reminder'}</button>}
     {actions.saved&&<button type="button" onClick={()=>{void send('message.save',{messageId:actions.id,saved:false});setActions(null);}}>Remove from saved</button>}
     {actions.body&&<button type="button" onClick={()=>{void navigator.clipboard?.writeText(actions.body??'');setActions(null);}}>Copy text</button>}
     {actions.canEdit&&<button type="button" onClick={()=>{setEditing({id:actions.id,body:actions.body??''});setActions(null);}}>Edit</button>}
     {actions.canPin&&<button type="button" onClick={()=>{void send('message.pin',{messageId:actions.id,pinned:!actions.pinned});setActions(null);}}>{actions.pinned?'Unpin':'Pin as an announcement'}</button>}
     {actions.poll?.canClose&&<button type="button" onClick={()=>{const m=actions;setActions(null);if(window.confirm('Close this poll? Nobody can vote after that.'))void send('poll.close',{messageId:m.id});}}>Close poll</button>}
     {actions.canClose&&<button type="button" onClick={()=>{void send('thread.close',{messageId:actions.id,closed:!actions.repliesClosed});setActions(null);}}>{actions.repliesClosed?'Open replies':'Close replies'}</button>}
     {!actions.parentId&&actions.muted&&<button type="button" onClick={()=>{void send('thread.mute',{messageId:actions.id,muted:false});setActions(null);}}>Unmute thread</button>}
     {!actions.parentId&&!actions.muted&&(actions.mine||actions.forMe||actions.replyNew>0)&&<button type="button" onClick={()=>{void send('thread.mute',{messageId:actions.id,muted:true});setActions(null);}}>Mute thread</button>}
     {reportingEnabled&&actions.kind==='message'&&!actions.removed&&<button type="button" onClick={()=>{
      sheet.current?.close();setActions(null);setNotice('');setReporting(actions.id);
     }}>Report post</button>}
     {actions.canRemove&&<button type="button" data-tone="danger" onClick={()=>{const m=actions;setActions(null);if(window.confirm('Remove this message for everyone?'))void send('message.remove',{messageId:m.id});}}>Remove</button>}
     <button type="button" onClick={()=>setActions(null)}>Cancel</button>
    </div>
   </div>}
  </dialog>
  {reporting&&reportVisible&&<ReportSheet key={reporting} messageId={reporting} onClose={cancelReport}
   onSubmitted={()=>reportNotice('Report submitted. The post stays visible during review.')}
   onUnavailable={()=>{reportNotice('This post is no longer available to report.');void load();}}/>}
  <ThreadSheet onAccessCheck={v2||reportingEnabled?checkThreadAccess:undefined}
   reportTarget={reporting&&inThread?reporting:undefined} onReportUnavailable={reportingEnabled?cancelReport:undefined} messageId={thread} spaceId={spaceId} meId={view.me.id} people={people} leader={space.leader} version={version} send={send} notice={notice} onNotice={setNotice}
   onChanged={()=>void load()} onClose={()=>{setThread(null);setReporting(null);setNotice('');}} onActions={setActions} react={react} openPicker={setPicker}
   editing={editing} setEditing={setEditing} saveEdit={()=>void saveEdit()} who={who}/>
  <ForwardSheet message={forwarding} spaceId={spaceId} who={forwarding?who(forwarding):''} send={send} notice={forwarding?notice:''} onDone={setNotice} onClose={()=>setForwarding(null)}/>
  <PollSheet open={polling} spaceId={spaceId} send={send} notice={polling?notice:''} onDone={()=>{stick.current=true;}} onClose={()=>setPolling(false)}/>
  <ScheduleSheet draft={scheduling} spaceId={spaceId} send={send} notice={scheduling?notice:''} onDone={setNotice} onClose={()=>setScheduling(null)}/>
  <SaveSheet message={saving} send={send} notice={saving?notice:''} onDone={setNotice} onClose={()=>setSaving(null)}/>
  <EmojiPicker open={picker!==null} onClose={()=>setPicker(null)} onPick={e=>{const m=picker;setPicker(null);if(m)react(m,e);}}/>
 </div>;
}
