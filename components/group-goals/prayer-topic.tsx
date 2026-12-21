'use client';

import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {dayLabel,vegasDay,type CareItem} from '../../lib/group-goals/contract';
import {readPrayerCounts,readPrayerThread,type PrayerCounts,type PrayerContributor,type PrayerReplyInput,type PrayerThread} from '../../lib/group-goals/prayer';
import {usePrayerRequest} from './prayer-request';

type WithoutRequestId<T>=T extends {requestId:string}?Omit<T,'requestId'>:never;
type ReplyInput=WithoutRequestId<PrayerReplyInput>;
type Feedback={error:boolean;text:string}|null;
type CountDraft={date:string;version:number;value:string};
const MAX_COUNT=2147483647;
const totals=(activeDays:number,count:number)=>`${activeDays} ${activeDays===1?'day':'days'} · ${count} ${count===1?'prayer':'prayers'}`;
const endpoint=(id:string,part:'counts'|'replies')=>'/api/group-goals/prayers/'+encodeURIComponent(id)+'/'+part;

function PrayerAction({children,onClick,disabled}:{children:ReactNode;onClick:()=>void;disabled?:boolean}){
 return <button type="button" className="ui-button ui-button-secondary gg-small-action" onClick={onClick} disabled={disabled}>{children}</button>;
}

export function PrayerTopicPanel({topic,mode,order,close}:{topic:CareItem;mode:'counts'|'replies';order:number;close:()=>void}){
 const title=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{title.current?.focus();},[]);
 return <section id={'prayer-panel-'+topic.id} className="ui-glass gg-prayer-panel" style={{order}}
  aria-labelledby={'prayer-title-'+topic.id}>
  <div className="gg-prayer-heading">
   <div><h3 id={'prayer-title-'+topic.id} ref={title} tabIndex={-1}>{mode==='counts'?'Prayer count':'Replies'}</h3>
    <p className="ui-hint gg-prayer-panel-topic">{topic.title}</p></div>
   <PrayerAction onClick={close}>Close</PrayerAction>
  </div>
  {mode==='counts'?<PrayerCountsPanel topic={topic}/>:<PrayerRepliesPanel topic={topic}/>}
 </section>;
}

function Status({notice}:{notice:Feedback}){
 return notice?<p className="ui-notice" role={notice.error?'alert':'status'} data-tone={notice.error?'warning':'success'}>{notice.text}</p>:null;
}

function DailyHistory({data}:{data:PrayerCounts}){
 const byMember=new Map(data.personal.daily.map(day=>[day.date,day.count]));
 const byGroup=new Map(data.group.daily.map(day=>[day.date,day.count]));
 const dates=[...new Set([...byMember.keys(),...byGroup.keys()])].filter(date=>byMember.get(date)||byGroup.get(date)).sort().reverse();
 return <details className="gg-prayer-history">
  <summary>Daily history</summary>
  {dates.length?<table>
   <thead><tr><th scope="col">Date</th><th scope="col">You</th><th scope="col">Group</th></tr></thead>
   <tbody>{dates.map(date=><tr key={date}><th scope="row">{dayLabel(date,false)}</th><td>{byMember.get(date)??0}</td><td>{byGroup.get(date)??0}</td></tr>)}</tbody>
  </table>:<p className="ui-hint">No counts yet.</p>}
 </details>;
}

function PrayerCountsPanel({topic}:{topic:CareItem}){
 const read=useCallback((value:unknown)=>readPrayerCounts(value,topic.id),[topic.id]);
 const {data,notice,busy,denied,load,save}=usePrayerRequest(endpoint(topic.id,'counts'),read,60_000);
 const [chosenDay,setChosenDay]=useState('');
 const [draft,setDraft]=useState<CountDraft|null>(null);
 useEffect(()=>{if(denied){setChosenDay('');setDraft(null);}},[denied]);
 if(!data)return <>
  <Status notice={notice}/>
  {busy?<p role="status">Loading prayer counts…</p>:!denied&&<PrayerAction onClick={()=>void load()}>Try again</PrayerAction>}
 </>;
 const date=draft?.date??(chosenDay||data.today);
 const saved=data.personal.daily.find(day=>day.date===date);
 const version=saved?.version??0;
 const conflict=draft!==null&&draft.version!==version;
 const value=draft?.value??String(saved?.count??0);
 const setValue=(value:string)=>setDraft(current=>current?{...current,value}:{date,version,value});
 function reviewLatest(){setChosenDay(date);setDraft(null);}
 const count=Number(value);
 const valid=/^\d+$/.test(value)&&Number.isSafeInteger(count)&&count<=MAX_COUNT;
 const min=vegasDay(new Date(topic.createdAt));
 return <>
  <div className="gg-prayer-totals" aria-label="Topic totals">
   <div><strong>You</strong><small>{totals(data.personal.activeDays,data.personal.total)}</small></div>
   <div><strong>Group</strong><small>{totals(data.group.activeDays,data.group.total)}</small></div>
  </div>
  <form className="gg-form" aria-busy={busy} onSubmit={async event=>{
   event.preventDefault();
   if(!draft||!valid||count===(saved?.count??0)||busy||conflict)return;
   await save({date:draft.date,count,expectedVersion:draft.version},count===0?'Count cleared.':'Count saved.',true,()=>{
    setChosenDay(draft.date);
    setDraft(null);
   });
  }}>
   <label className="ui-field"><span className="gg-prayer-date-label">Date <small>{date===data.today?'Today · Las Vegas':'Las Vegas'}</small></span>
    <input className="ui-input" type="date" required min={min} max={data.today} value={date} disabled={busy}
     onChange={event=>{if(event.target.value){setChosenDay(event.target.value);setDraft(null);}}}/>
   </label>
   <div>
    <label htmlFor={'prayer-count-'+topic.id}>Prayers on this day</label>
    <div className="gg-prayer-stepper">
     <button className="ui-button ui-button-secondary" type="button" aria-label="Subtract one prayer" disabled={busy||!valid||count===0}
      onClick={()=>setValue(String(count-1))}>−</button>
     <input id={'prayer-count-'+topic.id} className="ui-input" type="number" inputMode="numeric" min={0} max={MAX_COUNT}
      aria-describedby={'prayer-sharing-'+topic.id}
      step={1} required value={value} readOnly={busy} onChange={event=>setValue(event.target.value)}/>
     <button className="ui-button ui-button-secondary" type="button" aria-label="Add one prayer" disabled={busy||!valid||count===MAX_COUNT}
      onClick={()=>setValue(String(count+1))}>+</button>
    </div>
    <p className="ui-hint" id={'prayer-sharing-'+topic.id}>
     {data.people!==undefined?'Your group can see your name and prayer counts.':'Your count contributes to the group total.'} Save 0 to clear this date.
    </p>
   </div>
   {conflict?<div className="ui-notice" data-tone="warning" role="alert">
    <p>The saved count changed to {saved?.count??0}. Review it before saving.</p>
    <PrayerAction onClick={reviewLatest} disabled={busy}>Review latest count</PrayerAction>
   </div>:<Status notice={notice}/>}
   <button className="ui-button" type="submit" disabled={busy||!draft||conflict||!valid||count===(saved?.count??0)}>{busy?'Saving…':'Save count'}</button>
  </form>
  <DailyHistory data={data}/>
  {data.people&&<PrayerContributors people={data.people}/>}
 </>;
}

function PrayerContributors({people}:{people:PrayerContributor[]}){
 return <section className="gg-prayer-history" aria-label="Contributors">
  <h4>Contributors</h4>
  {people.length?<ul className="gg-feed">{people.map(person=><li key={person.memberId}><details className="gg-prayer-person">
   <summary><span>{person.name}</span><small>{totals(person.activeDays,person.total)}</small></summary>
   <table>
    <thead><tr><th scope="col">Las Vegas date</th><th scope="col">Count</th></tr></thead>
    <tbody>{[...person.daily].reverse().map(day=><tr key={day.date}><th scope="row">{dayLabel(day.date,false)}</th><td>{day.count}</td></tr>)}</tbody>
   </table>
  </details></li>)}</ul>:<p className="ui-hint">No one has logged a count yet.</p>}
 </section>;
}

function PrayerRepliesPanel({topic}:{topic:CareItem}){
 const read=useCallback((value:unknown)=>readPrayerThread(value,topic.id),[topic.id]);
 const {data,notice,busy,denied,load,save}=usePrayerRequest(endpoint(topic.id,'replies'),read);
 const [draft,setDraft]=useState('');
 const [editing,setEditing]=useState<string|null>(null);
 const [removing,setRemoving]=useState<string|null>(null);
 useEffect(()=>{if(denied){setDraft('');setEditing(null);setRemoving(null);}},[denied]);
 const submit=(input:ReplyInput,text:string)=>save(input,text);
 if(!data)return <>
  <Status notice={notice}/>
  {busy?<p role="status">Loading replies…</p>:!denied&&<PrayerAction onClick={()=>void load()}>Try again</PrayerAction>}
 </>;
 const older=data.replies.at(-1);
 const hasOlder=older&&data.replies.length<data.replyCount;
 return <>
  <Status notice={notice}/>
  {data.closed&&<p className="ui-hint">Replies are closed.</p>}
  {data.replies.length?<ol className="gg-feed">
   {data.replies.map(item=><li key={item.id} className="gg-entry">
    <div><strong>{item.author}</strong> <small>{dayLabel(vegasDay(new Date(item.createdAt)),false)}{item.editedAt?' · Edited':''}</small></div>
    <p className="gg-pre">{item.body}</p>
    <div className="gg-actions">
     {item.canEdit&&<PrayerAction disabled={busy} onClick={()=>{setEditing(item.id);setDraft(item.body);}}>Edit reply</PrayerAction>}
     {item.canRemove&&<PrayerAction disabled={busy} onClick={()=>setRemoving(item.id)}>Remove reply</PrayerAction>}
     {removing===item.id&&<><PrayerAction disabled={busy} onClick={async()=>{if(await submit({op:'reply.remove',replyId:item.id},'Reply removed.'))setRemoving(null);}}>Confirm removal</PrayerAction>
      <PrayerAction onClick={()=>setRemoving(null)}>Cancel</PrayerAction></>}
    </div>
   </li>)}
  </ol>:<p className="ui-hint">No replies yet.</p>}
  {hasOlder&&<PrayerAction disabled={busy} onClick={()=>void load(null,older.id,(previous:PrayerThread,next)=>(
   {...next,replies:[...previous.replies,...next.replies]}))}>Older replies</PrayerAction>}
  {(!data.closed||data.canModerate||editing)&&<form className="gg-form" onSubmit={async event=>{
   event.preventDefault();
   const body=draft.trim();
   if(!body||busy)return;
   const input:ReplyInput=editing?{op:'reply.edit',replyId:editing,body}:{op:'reply.post',body};
   if(await submit(input,editing?'Reply updated.':'Reply posted.')){setDraft('');setEditing(null);}
  }}>
   <label className="ui-field">{editing?'Edit reply':'Write a reply'}
    <textarea className="ui-input" required rows={2} maxLength={2000} value={draft} readOnly={busy}
     onChange={event=>setDraft(event.target.value)}/>
   </label>
   <p className="ui-hint">Visible to your group.</p>
   <button className="ui-button" disabled={busy||!draft.trim()}>{editing?'Save reply':'Post reply'}</button>
   {editing&&<PrayerAction onClick={()=>{setEditing(null);setDraft('');}}>Cancel edit</PrayerAction>}
  </form>}
  {data.canModerate&&<PrayerAction disabled={busy} onClick={()=>void submit({op:'thread.close',closed:!data.closed},data.closed?'Replies reopened.':'Replies closed.')}>
   {data.closed?'Reopen replies':'Close replies'}
  </PrayerAction>}
 </>;
}
