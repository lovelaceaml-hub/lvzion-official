'use client';
import {Fragment,useCallback,useEffect,useLayoutEffect,useRef,useState,type ReactNode,type MouseEvent as ReactMouseEvent} from 'react';
import {ACCEPT,FILE_TYPES,MAX_FILE_BYTES,MAX_FILES,MAX_TEXT,dayDivider,fileSize,firstUnread,micros,isSavedReceipt,sameDay,startsGroup,timeOf,
 type Message,type SpaceView,type TalkInput,type TalkOp} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {ArrowDown,FileText,MessageCircle,Paperclip,Pin,Smile,SendUp,X} from '../home-icons';
import {EmptyState,initialsOf} from '../ui-kit';
import {signInFrom} from '../../lib/sign-in-return';
import {EmojiPicker,QUICK,remember} from './emoji';
import {useTalkLive} from './live';
import './talk.css';

type Pending={key:string;name:string;size:number;kind:'image'|'file';preview:string|null;id:string|null;state:'uploading'|'ready'|'failed'};
type Send=<O extends TalkOp>(op:O,input:TalkInput<O>,quiet?:boolean)=>Promise<{ok:true;id:string;uploadUrl?:string}|null>;
const POLL_MS=60000;

/** Sends one Talk command. A retry of the same action (after a dropped connection) reuses its request id. */
function useSend(onNotice:(text:string)=>void,after:()=>Promise<void>):Send{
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
   if(!quiet)await after();
   return result as {ok:true;id:string;uploadUrl?:string};
  }catch{onNotice('Could not reach the server. Check your connection and try again.');return null;}
 },[onNotice,after]);
}

function Avatar({name,milestone}:{name:string|null;milestone?:boolean}){
 return <span className="talk-avatar" aria-hidden="true" data-milestone={milestone?'true':undefined}>{milestone?'★':initialsOf(name??'?')}</span>;
}

/** Message text with links made tappable. Plain text only; nothing the member typed becomes markup. */
function Body({text}:{text:string}){
 const parts=text.split(/(https?:\/\/[^\s<>"]+)/g);
 return <p className="talk-body">{parts.map((part,i)=>i%2?<a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a>:<Fragment key={i}>{part}</Fragment>)}</p>;
}

function Files({message}:{message:Message}){
 const [broken,setBroken]=useState<string[]>([]);
 if(!message.files.length)return null;
 const pictures=message.files.filter(f=>f.kind==='image'&&!broken.includes(f.id)),others=message.files.filter(f=>f.kind!=='image'||broken.includes(f.id));
 return <>
  {pictures.length>0&&<div className="talk-pictures" data-count={Math.min(pictures.length,4)}>
   {pictures.map(f=><a key={f.id} href={'/api/talk/file/'+f.id} target="_blank" rel="noopener" aria-label={'Open picture '+f.name}>
    {/* eslint-disable-next-line @next/next/no-img-element -- private signed links, not optimizable */}
    <img src={'/api/talk/file/'+f.id} alt={f.name} loading="lazy" decoding="async" onError={()=>setBroken(b=>[...b,f.id])}/></a>)}
  </div>}
  {others.map(f=><a key={f.id} className="talk-file" href={'/api/talk/file/'+f.id+'?download'} target="_blank" rel="noopener">
   <FileText size={20}/><span><strong>{f.name}</strong><small>{fileSize(f.size)}</small></span></a>)}
 </>;
}

/**
 * The shared Talk conversation (Slack study, step pl-06): newest at the bottom, a person's messages grouped,
 * day dividers, a New line at the first unread message, jump to newest, pins, any emoji, pictures and files,
 * press and hold (or the ... button) for actions. Used by /talk/<space> and Our Group's Talk tab.
 */
export default function TalkConversation({spaceId,header}:{spaceId:string;header?:(view:SpaceView)=>ReactNode}){
 const [view,setView]=useState<SpaceView|null>(null),[older,setOlder]=useState<Message[]>([]),[hasOlder,setHasOlder]=useState(false);
 const [error,setError]=useState<{status:number;text:string}|null>(null),[notice,setNotice]=useState('');
 const [draft,setDraft]=useState(''),[pinNext,setPinNext]=useState(false),[files,setFiles]=useState<Pending[]>([]),[sending,setSending]=useState(false);
 const [editing,setEditing]=useState<{id:string;body:string}|null>(null);
 const [actions,setActions]=useState<Message|null>(null),[picker,setPicker]=useState<string|null>(null);
 const [newLine,setNewLine]=useState<string|null|undefined>(undefined),[away,setAway]=useState(false),[atEnd,setAtEnd]=useState(true);
 const sequence=useRef(0),list=useRef<HTMLOListElement>(null),fileInput=useRef<HTMLInputElement>(null),sheet=useRef<HTMLDialogElement>(null);
 const stick=useRef(true),readSent=useRef(''),olderRef=useRef<Message[]>([]);

 const load=useCallback(async()=>{
  const id=++sequence.current;
  try{
   const response=await fetch('/api/talk/space/'+spaceId,{cache:'no-store'});
   const result=await response.json().catch(()=>null);
   if(id!==sequence.current)return;
   if(!response.ok||!result?.space){
    // Signed out, moved out of the group or unit, or the space is gone: drop everything already shown.
    if([401,403,404].includes(response.status)){olderRef.current=[];setView(null);setOlder([]);setActions(null);setEditing(null);setPicker(null);setDraft('');setFiles([]);}
    setError({status:response.status,text:result?.error??'This conversation could not be opened.'});return;
   }
   // Earlier pages the member opened are fetched again too, so edits, removals and reactions show there as well.
   const oldest=olderRef.current[0]?.createdAt;
   let earlier:Message[]|null=null;
   if(oldest&&result.messages?.length){
    earlier=[];let cursor:string=result.messages[0].createdAt;
    for(let page=0;page<20;page++){
     const more=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(cursor),{cache:'no-store'});
     const got=await more.json().catch(()=>null) as SpaceView|null;
     if(!more.ok||!got?.messages){earlier=null;break;}
     earlier=[...got.messages,...earlier];
     if(!got.more||!got.messages.length||micros(got.messages[0].createdAt)<=micros(oldest))break;
     cursor=got.messages[0].createdAt;
    }
    if(id!==sequence.current)return;
    if(earlier)earlier=earlier.filter(m=>micros(m.createdAt)>=micros(oldest));
   }
   setView(result as SpaceView);setError(null);
   if(earlier){olderRef.current=earlier;setOlder(earlier);}
  }catch{if(id===sequence.current)setError({status:0,text:'Could not reach the server. Check your connection and try again.'});}
 },[spaceId]);
 const send=useSend(setNotice,load);
 const live=useTalkLive(view?spaceId:null,load);

 useEffect(()=>{
  setView(null);setOlder([]);olderRef.current=[];setHasOlder(false);setNewLine(undefined);setDraft('');setFiles([]);setEditing(null);stick.current=true;readSent.current='';
  void load();
 },[load]);
 // Refresh on return, and every minute while the live link is down.
 useEffect(()=>{
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  const timer=live?undefined:window.setInterval(refresh,POLL_MS);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.clearInterval(timer);};
 },[load,live]);

 const messages=view?[...older.filter(o=>!view.messages.some(m=>m.id===o.id)),...view.messages]:[];
 // The New line is placed once, from where the member had read up to when the space opened.
 useEffect(()=>{if(view&&newLine===undefined)setNewLine(firstUnread(view.messages,view.readAt,view.me.id));},[view,newLine]);
 // Mark read up to the newest message once the member can see it: the page is open and scrolled to the end.
 const newest=view?.messages.at(-1)?.createdAt??null;
 useEffect(()=>{
  if(!view||!newest||!atEnd||document.visibilityState!=='visible'||readSent.current===newest)return;
  if(view.readAt&&micros(view.readAt)>=micros(newest)){readSent.current=newest;return;}
  readSent.current=newest;
  // The database's own time string, so the read position keeps all six fraction digits.
  void send('read',{spaceId,at:newest},true).then(done=>{if(!done&&readSent.current===newest)readSent.current='';});
 },[view,newest,atEnd,send,spaceId]);
 // Stay at the newest message unless the member has scrolled up to read.
 useLayoutEffect(()=>{if(stick.current)window.scrollTo({top:document.documentElement.scrollHeight});},[messages.length,view]);
 useEffect(()=>{
  const onScroll=()=>{const gap=document.documentElement.scrollHeight-window.scrollY-window.innerHeight;stick.current=gap<120;setAtEnd(gap<120);setAway(gap>400);};
  window.addEventListener('scroll',onScroll,{passive:true});
  return()=>window.removeEventListener('scroll',onScroll);
 },[]);
 useEffect(()=>{const d=sheet.current;if(!d)return;if(actions&&!d.open)d.showModal();if(!actions&&d.open)d.close();},[actions]);

 async function loadOlder(){
  const first=messages[0];if(!first)return;
  const height=document.documentElement.scrollHeight;
  const response=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(first.createdAt),{cache:'no-store'});
  const result=await response.json().catch(()=>null) as SpaceView|null;
  if(!response.ok||!result?.messages){setNotice('Older messages could not be loaded.');return;}
  stick.current=false;
  olderRef.current=[...result.messages,...olderRef.current];setOlder(olderRef.current);setHasOlder(result.more);
  requestAnimationFrame(()=>window.scrollBy({top:document.documentElement.scrollHeight-height}));
 }
 // A pin can be older than the loaded pages: load earlier pages until its message is there, then go to it.
 async function openPin(event:ReactMouseEvent,id:string){
  if(document.getElementById('m-'+id))return;
  event.preventDefault();
  let loaded=[...olderRef.current,...(view?.messages??[])];
  for(let page=0;page<20&&!loaded.some(m=>m.id===id);page++){
   const first=loaded[0];if(!first)break;
   const response=await fetch('/api/talk/space/'+spaceId+'?before='+encodeURIComponent(first.createdAt),{cache:'no-store'});
   const result=await response.json().catch(()=>null) as SpaceView|null;
   if(!response.ok||!result?.messages?.length){setNotice('That message could not be loaded.');return;}
   stick.current=false;
   olderRef.current=[...result.messages,...olderRef.current];loaded=[...result.messages,...loaded];
   setOlder(olderRef.current);setHasOlder(result.more);
   if(!result.more)break;
  }
  requestAnimationFrame(()=>document.getElementById('m-'+id)?.scrollIntoView({block:'center'}));
 }
 useEffect(()=>{if(view&&!older.length)setHasOlder(view.more);},[view,older.length]);

 async function attach(list:FileList|null){
  if(!list)return;
  const room=MAX_FILES-files.length;
  const chosen=[...list].slice(0,Math.max(0,room));
  if(list.length>room)setNotice('Up to '+MAX_FILES+' pictures or files at a time.');
  for(const file of chosen){
   const kind=FILE_TYPES[file.type];
   if(!kind){setNotice(file.name+': pictures, PDF, Word, Excel, PowerPoint and text files can be shared.');continue;}
   if(file.size>MAX_FILE_BYTES){setNotice(file.name+' is over 15 MB.');continue;}
   const key=newRequestId();
   const item:Pending={key,name:file.name,size:file.size,kind,preview:kind==='image'?URL.createObjectURL(file):null,id:null,state:'uploading'};
   setFiles(f=>[...f,item]);
   const update=(patch:Partial<Pending>)=>setFiles(f=>f.map(p=>p.key===key?{...p,...patch}:p));
   const started=await send('file.start',{spaceId,name:file.name.slice(0,120),mime:file.type,size:file.size},true);
   if(!started?.uploadUrl){update({state:'failed'});continue;}
   try{
    const put=await fetch(started.uploadUrl,{method:'PUT',headers:{'Content-Type':file.type,'x-upsert':'false'},body:file});
    update(put.ok?{state:'ready',id:started.id}:{state:'failed'});
    if(!put.ok)setNotice(file.name+' could not be uploaded.');
   }catch{update({state:'failed'});setNotice(file.name+' could not be uploaded.');}
  }
  if(fileInput.current)fileInput.current.value='';
 }
 const unattach=(key:string)=>setFiles(f=>{const gone=f.find(p=>p.key===key);if(gone?.preview)URL.revokeObjectURL(gone.preview);return f.filter(p=>p.key!==key);});

 async function post(){
  const ready=files.filter(f=>f.state==='ready'&&f.id).map(f=>f.id as string);
  if(sending||(!draft.trim()&&!ready.length)||files.some(f=>f.state==='uploading'))return;
  setSending(true);setNotice('');
  const text=draft,sentKeys=new Set(files.filter(f=>f.state==='ready'&&f.id).map(f=>f.key));
  const done=await send('message.post',{spaceId,body:text.trim()||null,fileIds:ready,pinned:pinNext});
  setSending(false);
  if(done){
   // Clear only what was sent: anything typed or attached while it was sending stays in the composer.
   setDraft(d=>d===text?'':d.startsWith(text)?d.slice(text.length).replace(/^\s+/,''):d);
   setFiles(f=>{f.filter(p=>sentKeys.has(p.key)).forEach(p=>p.preview&&URL.revokeObjectURL(p.preview));return f.filter(p=>!sentKeys.has(p.key));});
   setPinNext(false);stick.current=true;
  }
 }
 async function saveEdit(){
  if(!editing)return;
  if(await send('message.edit',{messageId:editing.id,body:editing.body.trim()||null}))setEditing(null);
 }
 const react=(m:Message,emoji:string)=>{remember(emoji);const mine=m.reactions.some(r=>r.emoji===emoji&&r.mine);void send('react',{messageId:m.id,emoji,on:!mine},true).then(()=>load());};

 // Press and hold opens the actions; a short tap does nothing so links and pictures still open.
 const hold=useRef<number|undefined>(undefined);
 const press=(m:Message)=>({
  onPointerDown:(e:React.PointerEvent)=>{if(e.pointerType==='mouse')return;window.clearTimeout(hold.current);hold.current=window.setTimeout(()=>{navigator.vibrate?.(8);setActions(m);},450);},
  onPointerUp:()=>window.clearTimeout(hold.current),onPointerLeave:()=>window.clearTimeout(hold.current),onPointerCancel:()=>window.clearTimeout(hold.current),
  onContextMenu:(e:React.MouseEvent)=>{e.preventDefault();setActions(m);},
 });

 if(!view)return <div className="talk" data-state={error?'error':'loading'}>
  <div className="ui-glass talk-empty"><EmptyState icon={<MessageCircle/>} title={error?'Not available right now':'Opening the conversation'} role="status"
   action={error&&error.status!==403&&error.status!==401?<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>:error?.status===401?<a className="ui-button" href={signInFrom('/talk/'+spaceId)}>Sign in</a>:undefined}>
   {error?.text??'One moment…'}</EmptyState></div>
 </div>;

 const space=view.space;
 const who=(m:Message)=>m.kind==='milestone'?'Celebration':m.mine?'You':m.authorName??'Member';
 const canSend=(draft.trim().length>0||files.some(f=>f.state==='ready'))&&!files.some(f=>f.state==='uploading')&&!sending;

 return <div className="talk" data-space={space.id} data-live={live?'true':undefined}>
  {header?.(view)}
  <p className="talk-who">{space.who}</p>
  {view.pinned.length>0&&<section className="talk-pins" aria-label="Pinned">
   {view.pinned.slice(0,3).map(m=><a key={m.id} href={'#m-'+m.id} className="talk-pin" onClick={e=>void openPin(e,m.id)}><Pin size={16}/><span><strong>{who(m)}</strong> {m.body??'Picture or file'}</span></a>)}
  </section>}
  {hasOlder&&<button type="button" className="ui-text-action talk-older" onClick={()=>{void loadOlder();}}>Show earlier messages</button>}
  {messages.length===0?<div className="talk-empty-box"><p>No messages yet. Say hello to {space.kind==='group'?'your group':'your unit'}.</p></div>:
  <ol ref={list} className="talk-list" aria-label={'Messages in '+space.name}>
   {messages.map((m,i)=>{
    const prev=messages[i-1],first=startsGroup(prev,m);
    return <Fragment key={m.id}>
     {(!prev||!sameDay(prev.createdAt,m.createdAt))&&<li className="talk-day" aria-hidden="false"><span>{dayDivider(m.createdAt)}</span></li>}
     {newLine===m.id&&<li className="talk-new" id="talk-new"><span>New</span></li>}
     <li id={'m-'+m.id} className="talk-msg" data-first={first?'true':undefined} data-mine={m.mine?'true':undefined} data-kind={m.kind} data-pinned={m.pinned?'true':undefined} {...press(m)}>
      {first?<Avatar name={m.authorName} milestone={m.kind==='milestone'}/>:<span className="talk-gutter" aria-hidden="true"/>}
      <div className="talk-main">
       {first&&<div className="talk-meta"><strong>{who(m)}</strong><time dateTime={m.createdAt}>{timeOf(m.createdAt)}</time>{m.pinned&&<span className="talk-tag"><Pin size={12}/>Pinned</span>}</div>}
       {editing?.id===m.id?<form className="talk-edit" onSubmit={e=>{e.preventDefault();void saveEdit();}}>
        <label className="ui-visually-hidden" htmlFor={'edit-'+m.id}>Edit message</label>
        <textarea id={'edit-'+m.id} className="ui-input" maxLength={MAX_TEXT} value={editing.body} autoFocus onChange={e=>setEditing({...editing,body:e.target.value})}/>
        <div className="talk-edit-actions"><button type="submit" className="ui-button">Save</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>setEditing(null)}>Cancel</button></div>
       </form>:m.body?<Body text={m.body}/>:null}
       {m.edited&&editing?.id!==m.id&&<small className="talk-edited">(edited)</small>}
       <Files message={m}/>
       {m.reactions.length>0&&<div className="talk-reactions" role="group" aria-label={'Reactions to '+who(m)+"'s message"}>
        {m.reactions.map(r=><button key={r.emoji} type="button" aria-pressed={r.mine} aria-label={r.emoji+' '+r.count+(r.mine?', including you':'')} onClick={()=>react(m,r.emoji)}>
         <span aria-hidden="true">{r.emoji}</span><span>{r.count}</span></button>)}
        <button type="button" className="talk-add-reaction" aria-label="Add a reaction" onClick={()=>setPicker(m.id)}><Smile size={16}/></button>
       </div>}
      </div>
      <button type="button" className="talk-more" aria-label={'Actions for '+who(m)+"'s message"} onClick={()=>setActions(m)}>···</button>
     </li>
    </Fragment>;
   })}
  </ol>}
  {away&&<button type="button" className="talk-jump" onClick={()=>{stick.current=true;window.scrollTo({top:document.documentElement.scrollHeight,behavior:'smooth'});}}><ArrowDown size={16}/>Newest</button>}
  {notice&&<p role="status" className="ui-notice talk-notice" data-tone="warning">{notice}</p>}

  <div className="ui-primary-dock talk-dock">
   <form className="talk-composer" onSubmit={e=>{e.preventDefault();void post();}}>
    {files.length>0&&<ul className="talk-pending" aria-label="Ready to send">{files.map(f=><li key={f.key} data-state={f.state}>
     {f.preview?<img src={f.preview} alt=""/>:<FileText size={20}/>}
     <span>{f.state==='uploading'?'Adding…':f.state==='failed'?'Not added':f.name}</span>
     <button type="button" aria-label={'Remove '+f.name} onClick={()=>unattach(f.key)}><X size={14}/></button></li>)}</ul>}
    {space.leader&&<label className="talk-pin-next"><input type="checkbox" checked={pinNext} onChange={e=>setPinNext(e.target.checked)}/> Pin as an announcement</label>}
    <div className="talk-composer-row">
     <button type="button" className="talk-round" aria-label="Add pictures or files" onClick={()=>fileInput.current?.click()}><Paperclip size={20}/></button>
     <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={e=>{void attach(e.target.files);}}/>
     <label className="ui-visually-hidden" htmlFor={'talk-draft-'+space.id}>Message {space.name}</label>
     <textarea id={'talk-draft-'+space.id} className="talk-input" rows={1} maxLength={MAX_TEXT} value={draft} placeholder={'Message '+space.name}
      onChange={e=>{setDraft(e.target.value);e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,160)+'px';}}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(pointer:fine)').matches){e.preventDefault();void post();}}}/>
     <button type="submit" className="talk-send" aria-label="Send" disabled={!canSend}><SendUp size={34}/></button>
    </div>
   </form>
  </div>

  <dialog ref={sheet} className="ui-sheet talk-actions" aria-label="Message actions" onClose={()=>setActions(null)} onClick={e=>{if(e.target===sheet.current)setActions(null);}}>
   {actions&&<div className="ui-sheet-body">
    <div className="talk-quick" role="group" aria-label="React">
     {QUICK.map(e=><button key={e} type="button" aria-label={'React with '+e} aria-pressed={actions.reactions.some(r=>r.emoji===e&&r.mine)} onClick={()=>{react(actions,e);setActions(null);}}>{e}</button>)}
     <button type="button" aria-label="More emoji" onClick={()=>{setPicker(actions.id);setActions(null);}}><Smile size={22}/></button>
    </div>
    <div className="talk-action-list">
     {actions.body&&<button type="button" onClick={()=>{void navigator.clipboard?.writeText(actions.body??'');setActions(null);}}>Copy text</button>}
     {actions.canEdit&&<button type="button" onClick={()=>{setEditing({id:actions.id,body:actions.body??''});setActions(null);}}>Edit</button>}
     {actions.canPin&&<button type="button" onClick={()=>{void send('message.pin',{messageId:actions.id,pinned:!actions.pinned});setActions(null);}}>{actions.pinned?'Unpin':'Pin as an announcement'}</button>}
     {actions.canRemove&&<button type="button" data-tone="danger" onClick={()=>{const m=actions;setActions(null);if(window.confirm('Remove this message for everyone?'))void send('message.remove',{messageId:m.id});}}>Remove</button>}
     <button type="button" onClick={()=>setActions(null)}>Cancel</button>
    </div>
   </div>}
  </dialog>
  <EmojiPicker open={picker!==null} onClose={()=>setPicker(null)} onPick={e=>{const m=messages.find(x=>x.id===picker);setPicker(null);if(m)react(m,e);}}/>
 </div>;
}
