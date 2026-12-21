'use client';
/**
 * Little Assistant (December 2026 redesign): the round sheep button that opens it and
 * doubles as the notification light, and the chat sheet itself. The server side is
 * described in docs/assistant-api.md; every save waits for the member's Yes.
 */
import {Fragment,useCallback,useEffect,useRef,useState,type CSSProperties,type FormEvent,type PointerEvent as ReactPointerEvent} from 'react';
import {ArrowUp,Check,ChevronRight,Clock3,CornerDownRight,Mic,Paperclip,Plus,X} from '../home-icons';
import {SHEEP_COLOR,type AlertItem,type Alerts,type SheepState} from '../../lib/frame/sheep';
import {needsLabel} from '../../lib/frame/needs';
import {AssistantError,DAILY_QUESTIONS,TOPIC_LABEL,type AssistantTransport,type ChatList,type ChatSummary,type Proposal} from '../../lib/assistant/client';
import {ATTACHMENT_ACCEPT} from '../../lib/assistant/attachments';
import {attachmentIssue} from '../../lib/assistant/photo';
import './assistant.css';

const SHEEP_FILE:Record<SheepState,string>={x:'x',warning:'warning',bell:'bell',info:'info',sync:'sync',mail:'mail',check:'check',white:'white'};
const BADGE:Partial<Record<SheepState,string>>={info:'M12 11v6M12 7.2h.01',check:'M5 12.5l4.5 4.5L19 7.5',warning:'M12 4.5 21 19.5H3zM12 10v4M12 16.8h.01',x:'M7 7l10 10M17 7 7 17',bell:'M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14zM10 20.5h4',sync:'M19 8.5A7.5 7.5 0 0 0 5.6 6.8M5 3.5v3.8h3.8M5 15.5a7.5 7.5 0 0 0 13.4 1.7M19 20.5v-3.8h-3.8',mail:'M4 6.5h16v11H4zM4.5 7.5l7.5 5.5 7.5-5.5'};
export const sheepSrc=(state:SheepState)=>`/sheep/${SHEEP_FILE[state]}.webp`;

function Sheep({state,className,size}:{state:SheepState;className?:string;size:number}){
 const badge=BADGE[state];
 return <span className={'wd-sheep-figure '+(className??'')} aria-hidden="true" style={{width:size}}>
  <img src={sheepSrc(state)} alt="" width={size} height={size} draggable={false}/>
  {badge&&<span className="wd-sheep-badge"><svg viewBox="0 0 24 24" fill="none" stroke={SHEEP_COLOR[state]} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={badge}/></svg></span>}
 </span>;
}

/** Scrolling down tucks the sheep away so it never sits on the row being read; scrolling up or
 * stopping for a moment brings it back. Listens to every scroller (a page may scroll inside a panel). */
function useTuckOnScroll(){
 const [tucked,setTucked]=useState(false);
 useEffect(()=>{
  const last=new WeakMap<object,number>();let rest:ReturnType<typeof setTimeout>|undefined;
  const top=(t:EventTarget|null)=>t instanceof Element?t.scrollTop:window.scrollY;
  const onScroll=(e:Event)=>{
   const key=e.target instanceof Element?e.target:window,y=top(e.target),before=last.get(key)??y;last.set(key,y);
   if(e.target instanceof Element&&e.target.closest('dialog'))return;
   if(y-before>4&&y>24)setTucked(true);else if(before-y>4)setTucked(false);
   clearTimeout(rest);rest=setTimeout(()=>setTucked(false),900);
  };
  document.addEventListener('scroll',onScroll,{capture:true,passive:true});
  return()=>{document.removeEventListener('scroll',onScroll,{capture:true});clearTimeout(rest);};
 },[]);
 return tucked;
}

/** Round button above the dock. The sheep and its ring follow the most important waiting item. */
export function SheepButton({alerts,needs=0,onOpen}:{alerts:Alerts;needs?:number;onOpen:()=>void}){
 const tucked=useTuckOnScroll();
 const label=needs>0?alerts.label+'. '+needsLabel(needs):alerts.label;
 return <button type="button" className="wd-sheep-button" data-sheep={alerts.state} data-tucked={tucked||undefined} aria-label={label} title={label} aria-haspopup="dialog" onClick={onOpen} style={{'--sheep-color':SHEEP_COLOR[alerts.state]} as CSSProperties}>
  <span className="wd-sheep-ring" aria-hidden="true"/>
  <span className="wd-sheep-disc" aria-hidden="true"/>
  <Sheep state={alerts.state} size={52}/>
  {needs>0&&<span className="wd-sheep-count" aria-hidden="true">{needs>9?'9+':needs}</span>}
 </button>;
}

type Line={id:string;role:'member'|'assistant'|'note';text:string;at:string;proposal?:Proposal;saved?:boolean;fresh?:boolean};
const time=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'});};
const day=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'America/Los_Angeles'});};
let seq=0;const nextId=()=>'l'+(++seq);
/** Starter questions for the app the member is in (the server reads that area first). */
export function suggestionsFor(path:string,canPreside:boolean,canManage=false):string[]{
 if(path.includes('study-rooms'))return['Which rooms are free today?','Reserve a room for me','Show my bookings','Cancel one of my bookings'];
 if(path.includes('contacts'))return['How many follow-ups are in my Contacts agenda?','Add a contact'];
 if(path.includes('group-goals')||path.includes('gospel-planning'))return['How is our group doing this week?','Log my preaching today','What is our Gospel plan this week?'];
 if(path.startsWith('/talk'))return['Summarise what I missed in Talk','Is anyone asking me something?','What did my group board decide this week?'];
 if(path.includes('work-mission-prayer'))return['When is the next prayer meeting?','Join a gathering'];
 if(path.includes('worship-duty'))return['When am I serving next?','Request a change',...(canPreside?['Help me pick songs']:[]),...(canManage?['Fill the open duties this month']:[]),'Mark a day I can’t serve','Send feedback about Worship Duty'];
 return['What do I have this week?','When am I serving next?','Which study rooms are free today?','Request a change'];
}

/** Words rise in one at a time (CSS only, off under reduced motion); the text stays whole for screen readers. */
function Rise({text,animate}:{text:string;animate:boolean}){
 const paragraphs=text.split(/\n{2,}/);let n=0;
 return <>{paragraphs.map((p,i)=><p key={i}>{animate?p.split(/(\s+)/).map((w,j)=>/^\s+$/.test(w)?<Fragment key={j}>{w}</Fragment>:<span key={j} className="wd-rise-word" style={{animationDelay:`${Math.min(n++*28,900)}ms`}}>{w}</span>):p}</p>)}</>;
}

function WordHeading({text}:{text:string}){
 return <h2 className="wd-assist-welcome-title" aria-label={text}>{text.split(' ').map((w,i)=><Fragment key={i}>{i>0&&' '}<span aria-hidden="true" className="wd-rise-word" style={{animationDelay:`${i*60}ms`}}>{w}</span></Fragment>)}</h2>;
}

/** request: open a given chat (chatId) or a new one; n changes on every request. context: the app the member is in, shown as a chip. */
export type AssistantRequest={chatId?:string;ask?:string;n:number};
/** onReplyWhileClosed: a reply came in after the member closed the sheet (lights the pink mail sheep). */
export type AssistantProps={open:boolean;onClose:()=>void;onReplyWhileClosed?:()=>void;alerts:Alerts;transport:AssistantTransport;canPreside:boolean;canManage?:boolean;onSaved:()=>void;onGoTo:(item:AlertItem)=>void;request?:AssistantRequest|null;context?:string};
type Recognition={lang:string;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void};
const speech=()=>{if(typeof window==='undefined')return null;const w=window as unknown as Record<string,unknown>;return (w.SpeechRecognition??w.webkitSpeechRecognition) as (new()=>Recognition)|undefined??null;};

/** Regular width touch screens below 900px: the iPhone Duo inner screen upright and small tablets. Wider screens
 * (the inner screen sideways, which also has the side rail) keep the sheet: page layouts from 900px up would not
 * fit in what is left beside Little. */
/** True when a pointer is outside the dialog's box, i.e. on its dimmed backdrop. */
const outside=(node:HTMLElement,e:{clientX:number;clientY:number})=>{const b=node.getBoundingClientRect();return e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom;};
const BESIDE='(min-width:640px) and (max-width:899px) and (min-height:600px) and (pointer:coarse)';
export function AssistantSheet({open,onClose,onReplyWhileClosed,alerts,transport,canPreside,canManage=false,onSaved,onGoTo,request,context='LV Zion'}:AssistantProps){
 const dialog=useRef<HTMLDialogElement>(null),scroller=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const [lines,setLines]=useState<Line[]>([]),[chatId,setChatId]=useState<string|undefined>();
 const fileInput=useRef<HTMLInputElement>(null),historyClose=useRef<HTMLButtonElement>(null),historyTrigger=useRef<HTMLButtonElement|null>(null),plusTrigger=useRef<HTMLButtonElement>(null);
 const [attachment,setAttachment]=useState<File|null>(null),[attachmentError,setAttachmentError]=useState('');
 const [draft,setDraft]=useState(''),[thinking,setThinking]=useState(false),[busy,setBusy]=useState('');
 const [remaining,setRemaining]=useState<number|null>(null),[blocked,setBlocked]=useState<''|'disabled'|'session'>('');
 const [history,setHistory]=useState<ChatList|null>(null),[topics,setTopics]=useState(false),[historyError,setHistoryError]=useState('');
 const [focused,setFocused]=useState(false),[plus,setPlus]=useState(false),[listening,setListening]=useState(false),[canDictate,setCanDictate]=useState(false);
 const recognition=useRef<Recognition|null>(null);
 const isOpen=useRef(open);isOpen.current=open;
 useEffect(()=>{setCanDictate(!!speech());},[]);
 const limitReached=remaining===0;

 // iPhone Duo inner screen and tablets: Little opens beside the page (not over it), so the member can see what
 // they are asking about. Phones and computers keep the modal sheet and panel.
 useEffect(()=>{
  const node=dialog.current,root=document.documentElement;if(!node)return;
  if(open&&!node.open){
   if(window.matchMedia(BESIDE).matches){node.dataset.beside='true';root.dataset.lvzBeside='true';node.show();}
   else{delete node.dataset.beside;node.showModal();}
  }
  if(!open&&node.open)node.close();
  if(!open)delete root.dataset.lvzBeside;
 },[open]);
 useEffect(()=>()=>{delete document.documentElement.dataset.lvzBeside;},[]);
 // Phones: the keyboard shrinks what is visible but not the layout, and iOS pans the view to keep the text box in
 // sight. While the keyboard is up the sheet fills exactly the visible area, and the page behind never scrolls
 // while Little is open (Anthony, 2026-12-19: "The screen gets all messed up when I try to message assistant").
 useEffect(()=>{
  if(!open)return;
  const node=dialog.current,view=window.visualViewport;if(!node)return;
  const phone=()=>window.matchMedia('(max-width:899px)').matches&&!node.dataset.beside;
  // The lock follows the mode: folding or unfolding the phone swaps sheet and beside panel, and the page beside
  // Little must scroll again.
  const body=document.body;let lockedAt:number|null=null;
  const hold=(on:boolean)=>{
   if(on&&lockedAt===null){lockedAt=window.scrollY;Object.assign(body.style,{position:'fixed',top:`${-lockedAt}px`,left:'0',right:'0'});}
   else if(!on&&lockedAt!==null){const y=lockedAt;lockedAt=null;Object.assign(body.style,{position:'',top:'',left:'',right:''});window.scrollTo({top:y,behavior:'instant'});}
  };
  let timer=0;
  const fit=()=>{
   hold(phone());
   if(!view)return;
   const keyboard=phone()&&window.innerHeight-view.height>120;
   if(keyboard){node.dataset.keyboard='true';node.style.setProperty('--assist-top',`${Math.round(view.offsetTop+6)}px`);node.style.setProperty('--assist-height',`${Math.round(Math.max(180,view.height-12))}px`);}
   else delete node.dataset.keyboard;
  };
  const soon=()=>{window.clearTimeout(timer);fit();timer=window.setTimeout(fit,350);};
  const modes=window.matchMedia(BESIDE);
  view?.addEventListener('resize',fit);view?.addEventListener('scroll',fit);modes.addEventListener('change',soon);
  node.addEventListener('focusin',soon);node.addEventListener('focusout',soon);
  fit();
  return()=>{
   window.clearTimeout(timer);
   view?.removeEventListener('resize',fit);view?.removeEventListener('scroll',fit);modes.removeEventListener('change',soon);
   node.removeEventListener('focusin',soon);node.removeEventListener('focusout',soon);
   delete node.dataset.keyboard;
   hold(false);
  };
 },[open]);
 // Folding or turning the phone while Little is open switches between beside and the modal sheet.
 // node.close() fires a close event; swapping marks it so the sheet does not tell the page it was dismissed.
 const swapping=useRef(false);
 useEffect(()=>{
  if(!open)return;
  const query=window.matchMedia(BESIDE);
  const swap=()=>{
   const node=dialog.current,root=document.documentElement;if(!node||!node.open)return;
   const beside=query.matches;if(beside===(node.dataset.beside==='true'))return;
   swapping.current=true;node.close();
   if(beside){node.dataset.beside='true';root.dataset.lvzBeside='true';node.show();}
   else{delete node.dataset.beside;delete root.dataset.lvzBeside;node.showModal();}
  };
  query.addEventListener('change',swap);
  return()=>query.removeEventListener('change',swap);
 },[open]);
 // Phones: a tap on the dimmed page above the sheet, or a drag of its header down past a third (or a quick flick),
 // puts Little away (Anthony, 2026-12-19). A short drag springs back.
 const backdropDown=useRef(false),swallow=useRef(false),drag=useRef<{id:number;y:number;t:number;dy:number}|null>(null);
 const startDrag=(e:ReactPointerEvent<HTMLDialogElement>)=>{
  swallow.current=false;
  const node=e.currentTarget;
  if(node.dataset.beside||!e.isPrimary||topics||!window.matchMedia('(max-width:899px)').matches)return;
  if(!(e.target instanceof Element)||!e.target.closest('.wd-assist-header'))return;
  drag.current={id:e.pointerId,y:e.clientY,t:performance.now(),dy:0};
 };
 const moveDrag=(e:ReactPointerEvent<HTMLDialogElement>)=>{
  const d=drag.current;if(!d||e.pointerId!==d.id)return;
  d.dy=Math.max(0,e.clientY-d.y);
  if(d.dy>8)e.currentTarget.style.translate=`0 ${d.dy}px`;
 };
 const endDrag=(e:ReactPointerEvent<HTMLDialogElement>)=>{
  const d=drag.current;if(!d||e.pointerId!==d.id)return;
  drag.current=null;const node=e.currentTarget;
  if(d.dy<=8){node.style.translate='';return;}
  swallow.current=true;
  const fast=d.dy>40&&d.dy/Math.max(1,performance.now()-d.t)>0.6;
  if(e.type==='pointerup'&&(fast||d.dy>node.getBoundingClientRect().height/3)){node.style.translate='';onClose();return;}
  node.dataset.settle='true';node.style.translate='';
  window.setTimeout(()=>{delete node.dataset.settle;},260);
 };
 const refreshHistory=useCallback(async()=>{
  try{const list=await transport.chats();setHistory(list);setRemaining(list.remaining);setBlocked('');setHistoryError('');}
  catch(e){const err=e instanceof AssistantError?e:null;if(err?.code==='disabled')setBlocked('disabled');else if(err?.code==='session')setBlocked('session');else setHistoryError(err?.message??'History is unavailable right now.');}
 },[transport]);
 useEffect(()=>{if(open)void refreshHistory();},[open,refreshHistory]);
 useEffect(()=>{
  if(topics){historyClose.current?.focus();return;}
  if(open)historyTrigger.current?.focus();
  historyTrigger.current=null;
 },[open,topics]);
 const openHistory=(trigger:HTMLButtonElement)=>{
  historyTrigger.current=trigger;
  setPlus(false);setTopics(true);void refreshHistory();
 };
 const closePlus=()=>{setPlus(false);plusTrigger.current?.focus();};
 const lastRequest=useRef(0);
 useEffect(()=>{
  if(!request||request.n===lastRequest.current)return;
  lastRequest.current=request.n;
  if(request.chatId)void openChat({id:request.chatId,title:'',updatedAt:''});
  else{if(lines.length)newChat();if(request.ask)void ask(request.ask,true);}
 // openChat and newChat only use state setters and the transport, so the request alone drives this.
 },[request]);
 useEffect(()=>{const el=scroller.current;if(el)el.scrollTop=el.scrollHeight;},[lines,thinking]);

 const fail=(e:unknown)=>{
  const err=e instanceof AssistantError?e:new AssistantError('Little Assistant is unavailable right now. Nothing was saved.',503,'unavailable');
  if(err.code==='limit'){setRemaining(0);return;}
  if(err.code==='disabled'){setBlocked('disabled');return;}
  if(err.code==='session'){setBlocked('session');return;}
  setLines(l=>[...l,{id:nextId(),role:'note',text:err.message,at:new Date().toISOString()}]);
 };
 async function ask(text:string,fresh=false,file?:File){
  const message=text.trim().slice(0,500)||(file?'Summarize this attachment.':'');
  if(!message||thinking||busy||limitReached||blocked)return;
  setDraft('');setTopics(false);setAttachmentError('');
  setLines(l=>[...l.map(x=>x.proposal?.status==='pending'?{...x,proposal:{...x.proposal,status:'expired' as const}}:x),{id:nextId(),role:'member',text:message,at:new Date().toISOString()}]);
  setThinking(true);
  try{
   const r=await transport.ask(message,fresh?undefined:chatId,typeof window==='undefined'?undefined:window.location.pathname,file);
   if(file)setAttachment(null);
   setChatId(r.chatId);setRemaining(r.remaining);
   setLines(l=>[...l,{id:nextId(),role:'assistant',text:r.reply,at:new Date().toISOString(),proposal:r.proposal,fresh:true}]);
   if(!isOpen.current)onReplyWhileClosed?.();
  }catch(e){fail(e);}
  finally{setThinking(false);input.current?.focus();}
 }
 async function answer(line:Line,choice:'yes'|'no'){
  if(!line.proposal||busy)return;
  setBusy(line.id);
  try{
   const r=await transport.confirm(line.proposal.id,choice);
   setRemaining(r.remaining);
   setLines(l=>[...l.map(x=>x.id===line.id&&x.proposal?{...x,proposal:{...x.proposal,status:choice==='yes'?(r.saved?'accepted' as const:'failed' as const):'declined' as const}}:x),{id:nextId(),role:'assistant',text:r.reply,at:new Date().toISOString(),saved:r.saved,fresh:true}]);
   if(r.saved)onSaved();
  }catch(e){
   if(e instanceof AssistantError&&e.code==='stale')setLines(l=>l.map(x=>x.id===line.id&&x.proposal?{...x,proposal:{...x.proposal,status:'expired' as const}}:x));
   fail(e);
  }finally{setBusy('');}
 }
 async function openChat(summary:ChatSummary){
  setTopics(false);setBusy('chat');
  try{
   const chat=await transport.chat(summary.id);
   setChatId(chat.id);setAttachment(null);setAttachmentError('');
   setLines(chat.messages.map(m=>({id:nextId(),role:m.role,text:m.text,at:m.at,proposal:m.proposal})));
  }catch(e){fail(e);}finally{setBusy('');}
 }
 function newChat(){setTopics(false);setChatId(undefined);setLines([]);setDraft('');setAttachment(null);setAttachmentError('');}
 function selectAttachment(element:HTMLInputElement){
  const file=element.files?.[0];element.value='';
  if(!file)return;
  const issue=attachmentIssue(file);
  if(issue){setAttachmentError(issue);plusTrigger.current?.focus();return;}
  setAttachment(file);setAttachmentError('');input.current?.focus();
 }
 function submit(e:FormEvent){e.preventDefault();setPlus(false);void ask(draft,false,attachment??undefined);}
 function dictate(){
  const Speech=speech();if(!Speech)return;
  if(listening){recognition.current?.stop();return;}
  const r=new Speech();r.lang='en-US';r.interimResults=false;
  r.onresult=e=>{const text=Array.from(e.results).map(x=>x[0]?.transcript??'').join(' ').trim();if(text)setDraft(d=>(d?d+' ':'')+text);};
  r.onend=()=>setListening(false);
  recognition.current=r;setListening(true);r.start();
 }

 // The page path is only known in the browser; read it after mount so server and browser render the same.
 const [path,setPath]=useState('');
 useEffect(()=>{setPath(window.location.pathname);},[open]);
 const suggestions=suggestionsFor(path,canPreside,canManage);
 const status=thinking?'Little is on it!':busy==='chat'?'Opening chat…':busy?'Saving…':'';
 const whatsNew=(titleId:string)=>alerts.items.length>0&&<section className="wd-assist-new" aria-labelledby={titleId}>
  <h3 id={titleId}>Updates</h3>
  <ul>{alerts.items.map(item=><li key={item.key}><button type="button" onClick={()=>onGoTo(item)}>
   <span className="wd-assist-new-text">{item.state==='bell'&&<em className="wd-assist-flag">A little reminder</em>}<strong>{item.title}</strong><small>{item.detail}</small></span>
   <span className="wd-assist-new-tile"><Sheep state={item.state} size={30}/></span>
  </button></li>)}</ul>
 </section>;

 return <dialog ref={dialog} className="wd-assist" aria-label="Little Assistant" onClose={()=>{if(swapping.current){swapping.current=false;return;}onClose();}} onCancel={e=>{if(topics||plus){e.preventDefault();if(topics)setTopics(false);else closePlus();}}} onKeyDown={e=>{if(e.key!=='Escape'||!dialog.current?.dataset.beside)return;e.preventDefault();if(topics)setTopics(false);else if(plus)closePlus();else dialog.current.close();}} onPointerDown={e=>{backdropDown.current=e.target===e.currentTarget&&outside(e.currentTarget,e);startDrag(e);}} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onClickCapture={e=>{if(swallow.current){swallow.current=false;e.preventDefault();e.stopPropagation();}}} onClick={e=>{if(backdropDown.current&&e.target===e.currentTarget&&outside(e.currentTarget,e)){backdropDown.current=false;onClose();}}}>
  <div className="wd-assist-frame" data-thinking={thinking||undefined} data-welcome={!blocked&&lines.length===0||undefined}>
   <header className="wd-assist-header" inert={topics}>
    <button type="button" className="wd-assist-round wd-assist-history" aria-label="Chat history" aria-controls="wd-assist-chat-history" aria-expanded={topics} onClick={e=>openHistory(e.currentTarget)}><Clock3 size={20}/></button>
    <button type="button" className="wd-assist-name" aria-label="Little Assistant chat history" aria-controls="wd-assist-chat-history" aria-expanded={topics} onClick={e=>openHistory(e.currentTarget)}>
     <Sheep state="white" size={58} className="wd-assist-header-sheep"/>
     <span className="wd-assist-pill"><strong>Little Assistant</strong><span className="wd-assist-status" role="status">{status}</span></span>
    </button>
    <button type="button" className="wd-assist-round wd-assist-close" aria-label="Close Little Assistant" onClick={onClose}><X size={20}/></button>
   </header>

   <div className="wd-assist-scroll" ref={scroller} inert={topics}>
    {blocked?<div className="wd-assist-blocked">
     <Sheep state="white" size={96} className="wd-assist-float"/>
     <h2>{blocked==='disabled'?'Little Assistant is not turned on yet':'Sign in to use Little Assistant'}</h2>
     <p>{blocked==='disabled'?'Your duties and requests still work as usual in Worship Duty.':'Your session ended. Sign in again, then reopen the assistant.'}</p>
    </div>:lines.length===0?<div className="wd-assist-welcome">
     <WordHeading text="What can I help with?"/>
     <p className="wd-assist-tagline">Always here to lend a little help.</p>
     {whatsNew('wd-assist-new-title')}
     {!limitReached&&<ul className="wd-assist-suggest" aria-label="Suggested questions">{suggestions.map((s,i)=><li key={s} style={{animationDelay:`${300+i*60}ms`}}><button type="button" disabled={!!busy} onClick={()=>void ask(s)}>{s}<CornerDownRight size={18}/></button></li>)}</ul>}
    </div>:<ol className="wd-assist-thread" aria-label="Conversation">
     {lines.map((line,i)=>{
      const showDay=i===0||day(lines[i-1].at)!==day(line.at);
      return <li key={line.id} className="wd-assist-line" data-role={line.role}>
       {showDay&&<time className="wd-assist-day" dateTime={line.at}>{day(line.at)} {time(line.at)}</time>}
       {line.role==='member'?<p className="wd-assist-bubble">{line.text}</p>
       :line.role==='note'?<p className="wd-assist-note" role="alert">{line.text}</p>
       :<div className="wd-assist-answer">
        {line.saved&&<span className="wd-assist-burst" aria-hidden="true"><Check size={16}/></span>}
        <div className="wd-assist-text"><Rise text={line.text} animate={!!line.fresh}/></div>
        {line.proposal&&<div className="wd-assist-proposal">
         {line.proposal.changes.length>0&&<ul className="wd-assist-changes">{line.proposal.changes.map((c,k)=><li key={k}>{c.label}</li>)}</ul>}
         {line.proposal.status==='pending'?<div className="wd-assist-confirm" role="group" aria-label={`Confirm: ${line.proposal.summary}`}>
          <button type="button" className="wd-assist-yes" disabled={!!busy} onClick={()=>void answer(line,'yes')}>Yes</button>
          <button type="button" className="wd-assist-no" disabled={!!busy} onClick={()=>void answer(line,'no')}>No</button>
         </div>:<p className="wd-assist-proposal-state">{line.proposal.status==='accepted'?'Saved':line.proposal.status==='running'?'Saving…':line.proposal.status==='declined'?'Not sent':line.proposal.status==='failed'?'Not saved':'No longer available'}</p>}
        </div>}
        <time className="wd-assist-time" dateTime={line.at}>{time(line.at)}</time>
       </div>}
      </li>;
     })}
     {thinking&&<li className="wd-assist-line" data-role="assistant"><div className="wd-assist-thinking" aria-label="Little is on it!"><Sheep state="white" size={20} className="wd-assist-wobble"/><span/><span/><span/></div></li>}
    </ol>}
   </div>

   {!blocked&&(limitReached?<div className="wd-assist-limit" role="status">
    <Sheep state="white" size={56} className="wd-assist-float"/>
    <div><strong>That’s all {DAILY_QUESTIONS} questions for today</strong><p>They come back at midnight. Your chats stay in History, and Yes or No on a waiting answer still works.</p></div>
   </div>:<form inert={topics} className="wd-assist-composer" onSubmit={submit} data-focused={focused||plus||!!draft||undefined} onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setFocused(false);}}>
    <div className="wd-assist-chips" aria-label="Context"><span className="wd-assist-chip">{context}</span><span className="wd-assist-chip">Las Vegas time</span></div>
    <input ref={fileInput} type="file" hidden aria-label="Choose an image or file" accept={ATTACHMENT_ACCEPT} onChange={e=>selectAttachment(e.currentTarget)}/>
    {attachment&&<div className="wd-assist-attachment">
     <span className="wd-assist-attachment-name" title={attachment.name}>{attachment.name}</span>
     <button type="button" className="wd-assist-icon" aria-label="Remove attachment" disabled={thinking} onClick={()=>{setAttachment(null);setAttachmentError('');}}><X size={18}/></button>
    </div>}
    {attachmentError&&<p className="wd-assist-foot" role="alert">{attachmentError}</p>}
    <div className="wd-assist-input">
     <button ref={plusTrigger} type="button" className="wd-assist-icon" aria-label="Attachments and suggestions" aria-expanded={plus} aria-controls="wd-assist-composer-options" disabled={thinking||!!busy} onClick={()=>setPlus(v=>!v)}><Plus size={20}/></button>
     <label htmlFor="wd-assist-message" className="ui-visually-hidden">Ask Little</label>
     <input ref={input} id="wd-assist-message" value={draft} maxLength={500} autoComplete="off" placeholder="Ask Little" onChange={e=>setDraft(e.target.value)} disabled={thinking}/>
     {canDictate&&<button type="button" className="wd-assist-icon wd-assist-dictation" aria-label={listening?'Stop dictation':'Dictate'} aria-pressed={listening} onClick={dictate} data-listening={listening||undefined}><Mic size={20}/></button>}
     <button type="submit" className="wd-assist-send" aria-label="Send message" aria-describedby={attachment?'wd-assist-attachment-disclosure':undefined} disabled={(!draft.trim()&&!attachment)||thinking||!!busy} data-ready={!!draft.trim()||!!attachment||undefined}><ArrowUp size={20}/></button>
    </div>
    {plus&&<div id="wd-assist-composer-options" className="ui-picker-pop wd-assist-plus">
     <button type="button" className="ui-picker-add" disabled={thinking||!!busy} onClick={()=>{setPlus(false);fileInput.current?.click();}}><Paperclip size={18}/>Attach image or file</button>
     <ul className="wd-assist-suggestions" aria-label="Suggested questions">{suggestions.map(x=><li key={x}><button type="button" className="ui-picker-add" disabled={thinking||!!busy} onClick={()=>{setPlus(false);void ask(x);}}>{x}</button></li>)}</ul>
    </div>}

    {attachment&&<p id="wd-assist-attachment-disclosure" className="wd-assist-attachment-disclosure" tabIndex={0}>The file goes to OpenAI. Little keeps your question and reply in History and may use them later.</p>}
    {(!attachment||remaining!==null)&&<p className="wd-assist-foot">{!attachment&&'Changes need your Yes.'}{remaining!==null&&<> <span className="wd-assist-remaining">{remaining} {remaining===1?'question':'questions'} left today</span></>}</p>}
   </form>)}

   {topics&&<div className="wd-assist-topics-scrim" onClick={e=>{if(e.target===e.currentTarget)setTopics(false);}}>
    <section id="wd-assist-chat-history" className="wd-assist-topics" aria-label="Chat history">
     <div className="wd-assist-topics-head">
      <button ref={historyClose} type="button" className="wd-assist-round" aria-label="Close history" onClick={()=>setTopics(false)}><X size={20}/></button>
      <div className="wd-assist-topics-title"><Sheep state="white" size={56} className="wd-assist-wobble-slow"/><strong>Little Assistant</strong></div>
      <button type="button" className="wd-assist-new-chat" disabled={thinking||!!busy} onClick={newChat}>New chat</button>
     </div>
     <div className="wd-assist-topics-body">
      {whatsNew('wd-assist-history-updates-title')}
      {history&&history.topics.length>0&&<section aria-labelledby="wd-assist-topics-title" className="wd-assist-new">
       <h3 id="wd-assist-topics-title">For you</h3>
       <ul>{history.topics.map((t,i)=><li key={i}><button type="button" disabled={!t.ask||limitReached} onClick={()=>void ask(t.ask)}>
        <span className="wd-assist-new-text"><em className="wd-assist-flag" data-kind={t.kind}>{TOPIC_LABEL[t.kind]}{t.flag?` · ${t.flag}`:''}</em><strong>{t.title}</strong>{t.detail&&<small>{t.detail}</small>}</span>
        <ChevronRight size={18}/>
       </button></li>)}</ul>
      </section>}
      <section aria-labelledby="wd-assist-recent-title">
       <h3 id="wd-assist-recent-title">Last 3 days</h3>
       {historyError?<div className="wd-assist-empty"><p role="alert">{historyError}</p><button type="button" className="wd-assist-new-chat" onClick={()=>{historyClose.current?.focus();setHistoryError('');void refreshHistory();}}>Retry</button></div>:!history?<p className="wd-assist-empty">Loading…</p>:history.recent.length?<ul className="wd-assist-chats">{history.recent.map(c=><li key={c.id}><button type="button" disabled={thinking||!!busy} onClick={()=>void openChat(c)}><span><strong>{c.title}</strong><small>{day(c.updatedAt)}, {time(c.updatedAt)}</small></span><ChevronRight size={18}/></button></li>)}</ul>:<p className="wd-assist-empty">No recent chats.</p>}
      </section>
      {history&&<details className="wd-assist-archive">
       <summary><h3>Archive</h3><span>{history.archived.length}</span></summary>
       {history.archived.length?<ul className="wd-assist-chats">{history.archived.map(c=><li key={c.id}><button type="button" disabled={thinking||!!busy} onClick={()=>void openChat(c)}><span><strong>{c.title}</strong><small>{day(c.updatedAt)}</small></span><ChevronRight size={18}/></button></li>)}</ul>:<p className="wd-assist-empty">No archived chats.</p>}
      </details>}
     </div>
    </section>
   </div>}
  </div>
 </dialog>;
}
