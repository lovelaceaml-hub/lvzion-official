'use client';
import {TalkCard} from './card';
import {Fragment,useEffect,useRef,useState} from 'react';
import {MAX_TEXT,dayDivider,fileSize,mentionPieces,replyLabel,sameDay,timeOf,type Forward,type Message,type Seen} from '../../lib/talk/contract';
import {FileText,Smile} from '../home-icons';
import {initialsOf} from '../ui-kit';
import {reminderLabel} from './save';
import {PollCard} from './poll';

export function Avatar({name,milestone}:{name:string|null;milestone?:boolean}){
 return <span className="talk-avatar" aria-hidden="true" data-milestone={milestone?'true':undefined}>{milestone?'★':initialsOf(name??'?')}</span>;
}

const Links=({text}:{text:string})=><>{text.split(/(https?:\/\/[^\s<>"]+)/g).map((part,i)=>i%2?<a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a>:<Fragment key={i}>{part}</Fragment>)}</>;
/** Message text with links made tappable and @mentions in bold. Plain text only; nothing the member typed becomes markup. */
export function Body({message,meId}:{message:Message;meId:string}){
 return <p className="talk-body">{mentionPieces(message.body??'',message,meId).map((piece,i)=>piece.mention
  ?<span key={i} className="talk-mention" data-me={piece.mention==='me'?'true':undefined}>{piece.text}</span>
  :<Links key={i} text={piece.text}/>)}</p>;
}

export function Files({message}:{message:Message}){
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
   <FileText size={20}/><span><strong>{f.name}</strong><small>{broken.includes(f.id)?'Preview unavailable · ':''}{fileSize(f.size)}</small></span></a>)}
 </>;
}

const when=(iso:string)=>sameDay(iso,new Date().toISOString())?timeOf(iso):dayDivider(iso)+' '+timeOf(iso);
/** A forwarded original, as it is now. Opening it is offered only to people who can read where it came from. */
export function ForwardCard({forward:f}:{forward:Forward}){
 if(f.removed)return <div className="talk-forward" data-removed="true"><p>The original message was removed.</p></div>;
 // A reply opens its thread; a message is found in its space, loading earlier pages if needed.
 const open='/talk/'+f.spaceId+(f.parentId?'#thread-'+f.parentId:'#m-'+f.id);
 return <div className="talk-forward" role="group" aria-label={'Forwarded from '+f.spaceName}>
  <small>Forwarded from {f.spaceName}</small>
  <small><strong>{f.authorName??'Member'}</strong> · <time dateTime={f.createdAt}>{when(f.createdAt)}</time>{f.edited?' (edited)':''}</small>
  {f.body&&<p className="talk-body"><Links text={f.body}/></p>}
  {f.files>0&&<small>{f.files===1?'1 picture or file':f.files+' pictures or files'} with the original</small>}
  {f.canOpen&&<a className="ui-link" href={open}>Open original</a>}
 </div>;
}

/** "Seen by 3" under your own message; tap for the names. Nobody else sees it (tk-f45). */
export function SeenBy({message:m}:{message:Message}){
 const ref=useRef<HTMLDialogElement>(null);
 const [open,setOpen]=useState(false),[seen,setSeen]=useState<Seen|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open)d.showModal();if(!open&&d.open)d.close();
  if(!open)return;
  let live=true;setSeen(null);setError('');
  fetch('/api/talk/seen/'+m.id,{cache:'no-store'}).then(async r=>{
   const got=await r.json().catch(()=>null);
   if(!live)return;
   if(!r.ok||!Array.isArray(got?.people)){setError(got?.error??'This could not be loaded.');return;}
   setSeen(got as Seen);
  }).catch(()=>{if(live)setError('Could not reach the server. Check your connection and try again.');});
  return()=>{live=false;};
 },[open,m.id]);
 if(!m.seenBy)return null;
 return <>
  <button type="button" className="talk-seen" onClick={()=>setOpen(true)}>Seen by {m.seenBy}</button>
  {/* Inside the message's row (or the Replies sheet): keep taps and closing from reaching them. */}
  <dialog ref={ref} className="ui-sheet talk-seen-sheet" aria-label="Seen by" onClose={e=>{e.stopPropagation();setOpen(false);}} onClick={e=>{if(e.target===ref.current)setOpen(false);}}
   onPointerDown={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}>
   {open&&<div className="ui-sheet-body">
    <h2 className="talk-forward-title">Seen by</h2>
    {error?<p role="alert" className="ui-notice" data-tone="warning">{error}</p>:!seen?<p role="status">Loading…</p>:<>
     <p className="talk-forward-hint">{seen.people.length} of {seen.of} who can read this have read up to your message. Only you see this.</p>
     <ul className="talk-seen-list">{seen.people.map(p=><li key={p.id}>{p.name}</li>)}</ul>
    </>}
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>setOpen(false)}>Close</button>
   </div>}
  </dialog>
 </>;
}

export type Editing={id:string;body:string}|null;
/** What sits under the name line: the text (or the edit box), edited mark, pictures and files, and reactions. */
export function MessageContent({message:m,meId,who,editing,setEditing,saveEdit,react,openPicker,vote,refresh,onNotice}:{
 message:Message;meId:string;who:string;editing:Editing;setEditing:(e:Editing)=>void;saveEdit:()=>void;
 react:(m:Message,emoji:string)=>void;openPicker:(m:Message)=>void;vote?:(m:Message,choices:number[])=>Promise<unknown>|void;
 refresh?:()=>void;onNotice?:(text:string)=>void;
}){
 if(m.removed)return <p className="talk-removed">This message was removed.</p>;
 return <>
  {editing?.id===m.id?<form className="talk-edit" onSubmit={e=>{e.preventDefault();saveEdit();}}>
   <label className="ui-visually-hidden" htmlFor={'edit-'+m.id}>Edit message</label>
   <textarea id={'edit-'+m.id} className="ui-input" maxLength={MAX_TEXT} value={editing.body} autoFocus onChange={e=>setEditing({...editing,body:e.target.value})}/>
   <div className="talk-edit-actions"><button type="submit" className="ui-button">Save</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>setEditing(null)}>Cancel</button></div>
  </form>:m.body?<Body message={m} meId={meId}/>:null}
  {m.edited&&editing?.id!==m.id&&<small className="talk-edited">(edited)</small>}
  {m.forward&&<ForwardCard forward={m.forward}/>}
  {m.poll&&<PollCard message={m} vote={vote}/>}
  {m.kind==='card'&&<TalkCard message={m} refresh={refresh} onNotice={onNotice}/>}
  <SeenBy message={m}/>
  {m.saved&&<small className="talk-saved-mark">Saved{m.remindAt?' · reminder '+reminderLabel(m.remindAt):''}</small>}
  <Files message={m}/>
  {m.reactions.length>0&&<div className="talk-reactions" role="group" aria-label={'Reactions to '+who+"'s message"}>
   {m.reactions.map(r=><button key={r.emoji} type="button" aria-pressed={r.mine} aria-label={r.emoji+' '+r.count+(r.mine?', including you':'')} onClick={()=>react(m,r.emoji)}>
    <span aria-hidden="true">{r.emoji}</span><span>{r.count}</span></button>)}
   <button type="button" className="talk-add-reaction" aria-label="Add a reaction" onClick={()=>openPicker(m)}><Smile size={16}/></button>
  </div>}
 </>;
}

const lastAt=(iso:string)=>sameDay(iso,new Date().toISOString())?'today '+timeOf(iso):dayDivider(iso)+' '+timeOf(iso);
/** "3 replies · Last reply today 4:05 PM", with a count of new replies for people who follow the thread. */
export function ReplySummary({message:m,onOpen}:{message:Message;onOpen:()=>void}){
 if(!m.replyCount)return null;
 return <button type="button" className="talk-replies" data-new={m.replyNew>0?'true':undefined} onClick={onOpen}
  aria-label={replyLabel(m.replyCount)+(m.replyNew?', '+m.replyNew+' new':'')+(m.repliesClosed?', closed':'')}>
  <strong>{replyLabel(m.replyCount)}</strong>
  {m.replyNew>0&&<span className="talk-count">{m.replyNew>99?'99+':m.replyNew} new</span>}
  {m.lastReplyAt&&<small><span className="ui-visually-hidden">Last reply </span>{lastAt(m.lastReplyAt)}</small>}
  {m.repliesClosed&&<small>Closed</small>}
 </button>;
}
