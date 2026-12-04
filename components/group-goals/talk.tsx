'use client';
import {useState} from 'react';
import {Empty,Section} from '../gospel-planning/shared';
import {MessageCircle,Pin} from '../home-icons';
import {IconBox,Segmented,Tag,initialsOf} from '../ui-kit';
import type {Post} from '../../lib/group-goals/contract';
import {Reactions,whenPosted,type Props} from './shared';

export default function Talk({data,send,busy}:Props){
 const me=data.me,chats=data.units.filter(u=>u.canChat);
 const channels:[string,string][]=[['group','Group'],...chats.map(u=>[u.id,u.name] as [string,string])];
 const [channel,setChannel]=useState('group');
 const current=channels.some(([k])=>k===channel)?channel:'group';
 const unitId=current==='group'?null:current,unit=data.units.find(u=>u.id===unitId);
 const canPin=unitId===null?me.groupLeader:Boolean(unit?.leader||me.groupLeader);
 // A draft belongs to the conversation it was written in. If that conversation disappears (a move or an
 // ended appointment), the text is never sent somewhere else.
 // The key includes the group, so switching groups never carries a draft to another group's board.
 const key=(me.groupId??'')+':'+current;
 const [draftFor,setDraftFor]=useState<{key:string;text:string}>({key:'',text:''}),[pinned,setPinned]=useState(false);
 const draft=draftFor.key===key?draftFor.text:'';
 const setDraft=(text:string)=>setDraftFor({key,text});
 const [editing,setEditing]=useState<{id:string;body:string}|null>(null);
 const posts=data.posts.filter(p=>p.unitId===unitId);

 async function post(){
  if(!me.groupId||!draft.trim()||draftFor.key!==key)return;
  if(await send('post.create',{groupId:me.groupId,unitId,body:draft,pinned:canPin&&pinned})){setDraftFor({key,text:''});setPinned(false);}
 }
 async function saveEdit(){if(editing&&editing.body.trim()&&await send('post.edit',{postId:editing.id,body:editing.body}))setEditing(null);}
 const who=(p:Post)=>p.kind==='milestone'?'Celebration':p.authorId===me.id?'You':p.authorName??'Member';

 return <div className="gp-tab-body">
  {channels.length>1&&<Segmented label="Conversation" value={current} onChange={setChannel} options={channels}/>}
  <Section title={unitId===null?'Group board':(unit?.name??'Unit')+' chat'}
   note={unitId===null?'Everyone in the group sees this.':'Only this unit and its leaders see this.'}>
   <form className="gp-form gg-composer" onSubmit={e=>{e.preventDefault();void post();}}>
    <label className="ui-field"><span className="ui-visually-hidden">Message</span>
     <textarea className="ui-input" maxLength={1000} value={draft} placeholder="Share an update, a testimony or encouragement" onChange={e=>setDraft(e.target.value)}/></label>
    {canPin&&<label className="gp-check"><input type="checkbox" checked={pinned} onChange={e=>setPinned(e.target.checked)}/> Pin as an announcement</label>}
    <button type="submit" className="ui-button" disabled={busy||!draft.trim()}>Post</button>
   </form>
  </Section>
  {posts.length?<ul className="gg-feed gg-posts">{posts.map(p=><li key={p.id} className="ui-glass gg-post" data-kind={p.kind} data-pinned={p.pinned?'true':undefined}>
   <div className="gg-entry-head">
    <IconBox round>{p.kind==='milestone'?'★':initialsOf(p.authorName??'?')}</IconBox>
    <div><strong>{who(p)}</strong><small>{whenPosted(p.createdAt)}{p.edited?' · edited':''}</small></div>
    {p.pinned&&<Tag>Announcement</Tag>}
   </div>
   {editing?.id===p.id?<form className="gp-form" onSubmit={e=>{e.preventDefault();void saveEdit();}}>
    <label className="ui-field"><span className="ui-visually-hidden">Edit message</span><textarea className="ui-input" maxLength={1000} value={editing.body} onChange={e=>setEditing({...editing,body:e.target.value})}/></label>
    <div className="gp-actions"><button type="submit" className="ui-button" disabled={busy||!editing.body.trim()}>Save</button>
     <button type="button" className="ui-button ui-button-secondary" onClick={()=>setEditing(null)}>Cancel</button></div>
   </form>:<p className="gg-post-body">{p.body}</p>}
   <div className="gg-post-foot">
    <Reactions type="post" id={p.id} reactions={p.reactions} send={send} label={who(p)==='You'?'your message':who(p)+"'s message"}/>
    <div className="gg-post-actions">
     {p.canPin&&<button type="button" className="ui-text-action" onClick={()=>{void send('post.pin',{postId:p.id,pinned:!p.pinned});}}><Pin size={16}/> {p.pinned?'Unpin':'Pin'}</button>}
     {p.canEdit&&editing?.id!==p.id&&<button type="button" className="ui-text-action" onClick={()=>setEditing({id:p.id,body:p.body})}>Edit</button>}
     {p.canRemove&&<button type="button" className="ui-text-action" onClick={()=>{if(window.confirm('Remove this message?'))void send('post.delete',{postId:p.id});}}>Remove</button>}
    </div>
   </div>
  </li>)}</ul>:<div className="ui-glass gp-card"><Empty icon={<MessageCircle/>} title="No messages yet">Be the first to encourage the group.</Empty></div>}
 </div>;
}
