'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {ACCEPT,FILE_TYPES,MANY_PEOPLE,MAX_FILE_BYTES,MAX_FILES,MAX_TEXT,mentionQuery,mentionText,namedIn,type Person,type TalkInput,type TalkOp} from '../../lib/talk/contract';
import {newRequestId} from '../gospel-planning/shared';
import {ClipboardCheck,Clock3,FileText,Paperclip,SendUp,X} from '../home-icons';

export type Send=<O extends TalkOp>(op:O,input:TalkInput<O>,quiet?:boolean)=>Promise<{ok:true;id:string;uploadUrl?:string}|null>;
type Pending={key:string;name:string;size:number;kind:'image'|'file';preview:string|null;id:string|null;state:'uploading'|'ready'|'failed'};
type Option={key:string;insert:string;label:string;detail:string};

const word=(text:string,tag:string)=>new RegExp('(^|\\s)@'+tag+'(?![\\p{L}\\p{N}])','u').test(text);
/** Who a message names: @Name for anyone who can read the space (picked from the list when two share a name), @leaders, and @everyone for leaders. */
export function mentionsIn(text:string,people:Person[],meId:string,leader:boolean,picked:ReadonlySet<string>=new Set()){
 return {mentions:namedIn(text,people,meId,picked),mentionLeaders:word(text,'leaders'),mentionAll:leader&&word(text,'everyone')};
}

/**
 * The Talk composer: text, pictures and files, @mentions with a picker, and (for leaders, top level only) pin as an
 * announcement. Used at the bottom of a space and inside a reply thread. Anything typed or attached while a
 * message is sending stays for the next one.
 */
export default function Composer({id,spaceId,name,people,meId,leader,parentId,send,onNotice,onSent,onPoll,onSchedule,docked=true}:{
 id:string;spaceId:string;name:string;people:Person[];meId:string;leader:boolean;parentId?:string;
 send:Send;onNotice:(text:string)=>void;onSent?:()=>void;onPoll?:()=>void;
 onSchedule?:(draft:{text:string;clear:()=>void})=>void;docked?:boolean;
}){
 const [draft,setDraft]=useState(''),[pinNext,setPinNext]=useState(false),[files,setFiles]=useState<Pending[]>([]),[sending,setSending]=useState(false);
 const [cursor,setCursor]=useState(0),[active,setActive]=useState(0),[picked,setPicked]=useState<ReadonlySet<string>>(new Set());
 const fileInput=useRef<HTMLInputElement>(null),box=useRef<HTMLTextAreaElement>(null),place=useRef<number|null>(null);
 // After a pick, put the cursor after the inserted name in the same paint, before anything else is typed.
 useLayoutEffect(()=>{const at=place.current;if(at===null||!box.current)return;place.current=null;box.current.focus();box.current.setSelectionRange(at,at);},[draft]);

 // The @ picker: people who can read this space, then @leaders and (for leaders) @everyone.
 const typing=cursor>=0?mentionQuery(draft,cursor):null;
 const options:Option[]=typing?[
  ...people.filter(p=>p.id!==meId&&(!typing.query||p.name.toLowerCase().split(/\s+/).some(w=>w.startsWith(typing.query.toLowerCase()))||p.name.toLowerCase().startsWith(typing.query.toLowerCase())))
   .slice(0,6).map(p=>({key:p.id,insert:mentionText(p.name),label:p.name,detail:p.leader?'Leader':''})),
  ...('leaders'.startsWith(typing.query.toLowerCase())?[{key:'leaders',insert:'@leaders',label:'@leaders',detail:'The leaders of this '+(parentId?'conversation':'space')}]:[]),
  ...(leader&&'everyone'.startsWith(typing.query.toLowerCase())?[{key:'everyone',insert:'@everyone',label:'@everyone',detail:'Everyone who can read this'}]:[]),
 ]:[];
 const pick=(o:Option)=>{
  if(!typing)return;
  const next=draft.slice(0,typing.start)+o.insert+' '+draft.slice(cursor).replace(/^\S*/,'').replace(/^\s/,'');
  const at=typing.start+o.insert.length+1;
  if(o.key!=='leaders'&&o.key!=='everyone')setPicked(p=>new Set([...p,o.key]));
  place.current=at;setDraft(next);setCursor(at);setActive(0);
 };

 async function attach(list:FileList|null){
  if(!list)return;
  const room=MAX_FILES-files.length;
  const chosen=[...list].slice(0,Math.max(0,room));
  if(list.length>room)onNotice('Up to '+MAX_FILES+' pictures or files at a time.');
  for(const file of chosen){
   const kind=FILE_TYPES[file.type];
   if(!kind){onNotice(file.name+': pictures, PDF, Word, Excel, PowerPoint and text files can be shared.');continue;}
   if(file.size>MAX_FILE_BYTES){onNotice(file.name+' is over 15 MB.');continue;}
   const key=newRequestId();
   const item:Pending={key,name:file.name,size:file.size,kind,preview:kind==='image'?URL.createObjectURL(file):null,id:null,state:'uploading'};
   setFiles(f=>[...f,item]);
   const update=(patch:Partial<Pending>)=>setFiles(f=>f.map(p=>p.key===key?{...p,...patch}:p));
   const started=await send('file.start',{spaceId,name:file.name.slice(0,120),mime:file.type,size:file.size},true);
   if(!started?.uploadUrl){update({state:'failed'});continue;}
   try{
    const put=await fetch(started.uploadUrl,{method:'PUT',headers:{'Content-Type':file.type,'x-upsert':'false'},body:file});
    update(put.ok?{state:'ready',id:started.id}:{state:'failed'});
    if(!put.ok)onNotice(file.name+' could not be uploaded.');
   }catch{update({state:'failed'});onNotice(file.name+' could not be uploaded.');}
  }
  if(fileInput.current)fileInput.current.value='';
 }
 const unattach=(key:string)=>setFiles(f=>{const gone=f.find(p=>p.key===key);if(gone?.preview)URL.revokeObjectURL(gone.preview);return f.filter(p=>p.key!==key);});

 async function post(){
  const ready=files.filter(f=>f.state==='ready'&&f.id).map(f=>f.id as string);
  if(sending||(!draft.trim()&&!ready.length)||files.some(f=>f.state==='uploading'))return;
  const text=draft,named=mentionsIn(text,people,meId,leader,picked);
  // Ask before telling many people at once (plan rule f28).
  const count=named.mentionAll?people.filter(p=>p.id!==meId).length:new Set([...named.mentions,...(named.mentionLeaders?people.filter(p=>p.leader&&p.id!==meId).map(p=>p.id):[])]).size;
  if(count>=MANY_PEOPLE&&!window.confirm('This will notify '+count+' people. Send it?'))return;
  setSending(true);
  const sentKeys=new Set(files.filter(f=>f.state==='ready'&&f.id).map(f=>f.key));
  const input:TalkInput<'message.post'>={spaceId,body:text.trim()||null,fileIds:ready,pinned:!parentId&&pinNext};
  if(parentId)input.parentId=parentId;
  if(named.mentions.length)input.mentions=named.mentions;
  if(named.mentionLeaders)input.mentionLeaders=true;
  if(named.mentionAll)input.mentionAll=true;
  const done=await send('message.post',input);
  setSending(false);
  if(done){
   setDraft(d=>d===text?'':d.startsWith(text)?d.slice(text.length).replace(/^\s+/,''):d);
   if(draft===text)setPicked(new Set());
   setFiles(f=>{f.filter(p=>sentKeys.has(p.key)).forEach(p=>p.preview&&URL.revokeObjectURL(p.preview));return f.filter(p=>!sentKeys.has(p.key));});
   setPinNext(false);if(box.current)box.current.style.height='';onSent?.();
  }
 }
 const canSend=(draft.trim().length>0||files.some(f=>f.state==='ready'))&&!files.some(f=>f.state==='uploading')&&!sending;
 const listId=id+'-people';

 const form=<form className="talk-composer" onSubmit={e=>{e.preventDefault();void post();}}>
  {options.length>0&&<ul id={listId} className="talk-mention-menu" role="listbox" aria-label="People to mention">
   {options.map((o,i)=><li key={o.key} role="option" aria-selected={i===active} id={listId+'-'+i}>
    <button type="button" tabIndex={-1} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(o)}><strong>{o.label}</strong>{o.detail&&<small>{o.detail}</small>}</button></li>)}
  </ul>}
  {files.length>0&&<ul className="talk-pending" aria-label="Attachments">{files.map(f=><li key={f.key} data-state={f.state}>
   {f.preview?<img src={f.preview} alt=""/>:<FileText size={20}/>}
   <div className="talk-pending-label">
    <strong title={f.name}>{f.name}</strong>
    <small aria-live="polite">{f.state==='uploading'?'Uploading…':f.state==='failed'?'Upload failed':'Ready'}</small>
   </div>
   <button type="button" aria-label={'Remove '+f.name} onClick={()=>unattach(f.key)}><X size={18}/></button></li>)}</ul>}
  {leader&&!parentId&&<label className="talk-pin-next"><input type="checkbox" checked={pinNext} onChange={e=>setPinNext(e.target.checked)}/> Pin as an announcement</label>}
  <div className="talk-composer-row">
   <button type="button" className="talk-round" aria-label="Add pictures or files" onClick={()=>fileInput.current?.click()}><Paperclip size={20}/></button>
   {onPoll&&!parentId&&<button type="button" className="talk-round" aria-label="Make a poll" onClick={onPoll}><ClipboardCheck size={20}/></button>}
   <input ref={fileInput} type="file" multiple accept={ACCEPT} hidden onChange={e=>{void attach(e.target.files);}}/>
   <label className="ui-visually-hidden" htmlFor={id}>{parentId?'Reply':'Message '+name}</label>
   <textarea ref={box} id={id} className="talk-input" rows={1} maxLength={MAX_TEXT} value={draft} placeholder={parentId?'Reply':'Message '+name}
    role="combobox" aria-expanded={options.length>0} aria-controls={options.length?listId:undefined} aria-autocomplete="list"
    aria-activedescendant={options.length?listId+'-'+Math.min(active,options.length-1):undefined}
    onChange={e=>{setDraft(e.target.value);setCursor(e.target.selectionStart);setActive(0);e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight,160)+'px';}}
    onSelect={e=>setCursor(e.currentTarget.selectionStart)}
    onKeyDown={e=>{
     if(options.length&&!e.nativeEvent.isComposing){
      if(e.key==='ArrowDown'){e.preventDefault();setActive(a=>(a+1)%options.length);return;}
      if(e.key==='ArrowUp'){e.preventDefault();setActive(a=>(a-1+options.length)%options.length);return;}
      if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();pick(options[Math.min(active,options.length-1)]);return;}
      if(e.key==='Escape'){e.preventDefault();setCursor(-1);return;}
     }
     if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(pointer:fine)').matches){e.preventDefault();void post();}
    }}/>
   {onSchedule&&!parentId&&draft.trim()&&!files.length&&!sending&&<button type="button" className="talk-round" aria-label="Send later"
    onClick={()=>{const text=draft;onSchedule({text,clear:()=>{setDraft(d=>d===text?'':d);setPicked(new Set());if(box.current)box.current.style.height='';}});}}><Clock3 size={20}/></button>}
   <button type="submit" className="talk-send" aria-label={sending?'Sending…':parentId?'Send reply':'Send'} disabled={!canSend}><SendUp size={34}/></button>
  </div>
 </form>;
 return docked?<div className="ui-primary-dock talk-dock">{form}</div>:<div className="talk-thread-dock">{form}</div>;
}
