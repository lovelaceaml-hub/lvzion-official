'use client';
/** One contact: Call and Text, next step, courses, counters, history and notes. The owner also sees sharing, details
 * and stage controls. A shared member sees everything and can log, but changes nothing else. */
import {Fragment,useState} from 'react';
import type {FormEvent,Ref} from 'react';
import type {ContactRecord,FollowUp} from '../../lib/contacts/server-contract';
import {dueTag} from '../../lib/contacts/presentation';
import {activityLine,counterLabels,counters,lessonsLabel,phoneHref,quietLabel,startedCourses} from '../../lib/contacts/ministry';
import {Empty,Heading,Section,StatusTag,When,initialsOf,plural} from './bits';
import type {Confirm} from './bits';
import {BookOpen,CalendarDays,Check,ChevronLeft,Clock3,MessageCircle,Phone,Plus,UsersRound,X} from '../home-icons';

const methodNames={unknown:'Not confirmed',text:'Text',phone:'Phone',email:'Email'};
const modeNames={in_person:'in person',virtual:'online'};
const reasons:Record<string,string>={rescheduled:'Rescheduled',agreed_cancellation:'Cancelled',do_not_contact:'Do not contact',paused:'Paused',closed:'Closed',archived:'Archived',share_removed:'Sharing ended'};
export type RecordAction={op:string;data?:Record<string,string>};
function stepDetail(f:Pick<FollowUp,'kind'|'mode'|'course'|'lessons'>){
 if(f.kind!=='study')return '';
 const lessons=f.course&&f.lessons?lessonsLabel(f.lessons.map(lesson=>({course:f.course!,lesson}))):'';
 return ['Study',f.mode?modeNames[f.mode]:'',lessons].filter(Boolean).join(' · ');
}

export default function RecordPane({record,memberId,busy,headingRef,justCalled,onBack,onForm,onChange,onConfirm,onCalled,onDismissCalled,onDuplicates,duplicates,onOpen}:{
 record:ContactRecord;memberId:string;busy:boolean;headingRef:Ref<HTMLHeadingElement>;justCalled:'call'|'text'|null;
 onBack:()=>void;onForm:(form:'edit'|'log'|'schedule'|'share',extra?:{kind?:'call'|'text';reschedule?:string})=>void;
 onChange:(op:string,data?:Record<string,string>,then?:'log')=>Promise<boolean>|void;onConfirm:(c:Confirm)=>void;onCalled:(kind:'call'|'text')=>void;onDismissCalled:()=>void;
 onDuplicates:()=>void;duplicates:{id:string;name:string}[]|null;onOpen:(id:string)=>void;
}){
 const [note,setNote]=useState('');
 const owner=record.role==='owner',open=!record.archived&&!record.doNotContact,stepOpen=open&&['new','active'].includes(record.lifecycle);
 const scheduled=record.followUps.filter(f=>f.state==='scheduled'),past=record.followUps.filter(f=>f.state!=='scheduled');
 const tel=open?phoneHref('tel',record.phone):null,sms=open?phoneHref('sms',record.phone):null;
 const count=counters(record.activities),started=startedCourses(record.progress);
 async function saveNote(e:FormEvent){e.preventDefault();const sent=note;if(!sent.trim())return;
  // The draft stays until the save is confirmed, so a failed save can be tried again; text typed meanwhile is kept.
  if(await onChange('interact',{text:sent.trim(),visibility:record.sharedCount>0||!owner?'collaborators':'author'}))setNote(current=>current===sent?'':current);}
 return <article>
  <button type="button" className="ui-button ui-button-quiet ct-back" onClick={onBack}><ChevronLeft/>Back</button>
  <Heading level={2} headingRef={headingRef} eyebrow={owner?(record.sharedCount?`Your contact · shared with ${plural(record.sharedCount,'person','people')}`:'Your contact'):`Shared with you by ${record.ownerName}`} title={record.name}/>

  {justCalled&&open&&<div className="ui-notice ct-just" role="status"><p>Just {justCalled==='call'?'called':'texted'} {record.name}? Log it.</p>
   <div className="ct-actions"><button type="button" className="ui-button" onClick={()=>onForm('log',{kind:justCalled})}>Log it</button><button type="button" className="ui-button ui-button-quiet" onClick={onDismissCalled}>Not now</button></div></div>}

  <div className="ui-glass ct-profile">
   <div className="ct-profile-top"><span className="ct-avatar" aria-hidden="true">{initialsOf(record.name)}</span><StatusTag contact={record}/></div>
   <div className="ct-quick">
    {tel?<a className="ui-button ui-button-secondary" href={tel} onClick={()=>onCalled('call')}><Phone size={20}/>Call</a>:<button type="button" className="ui-button ui-button-secondary" disabled><Phone size={20}/>Call</button>}
    {sms?<a className="ui-button ui-button-secondary" href={sms} onClick={()=>onCalled('text')}><MessageCircle size={20}/>Text</a>:<button type="button" className="ui-button ui-button-secondary" disabled><MessageCircle size={20}/>Text</button>}
    <button type="button" className="ui-button" disabled={busy||!open} onClick={()=>onForm('log')}><Plus size={20}/>Log</button>
   </div>
   <dl className="ui-pairs">
    <dt>Phone</dt><dd>{record.phone??'None saved'}</dd>
    <dt>Preferred</dt><dd>{methodNames[record.preferred]}</dd>
    <dt>Quiet</dt><dd>{quietLabel(record.quietDays)}</dd>
    {(record.metAt||record.metOn)&&<><dt>Met</dt><dd>{[record.metAt,record.metOn?new Date(record.metOn+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):''].filter(Boolean).join(' · ')}</dd></>}
    {record.metWith&&<><dt>With you</dt><dd>{record.metWith}</dd></>}
    {owner&&record.shares.length>0&&<><dt>Shared with</dt><dd>{record.shares.map(s=>s.name).join(', ')}</dd></>}
   </dl>
   {owner&&!record.archived&&<div className="ct-actions">
    <button type="button" className="ui-button ui-button-quiet" onClick={()=>onForm('edit')}>Edit details</button>
    <button type="button" className="ui-button ui-button-quiet" onClick={()=>onForm('share')}><UsersRound size={18}/>Share</button>
   </div>}
  </div>
  <p className="ct-legend">Call and Text open your own phone. lvz.app never calls or messages anyone.</p>

  <Section title="Next step">
   <div className="ui-glass ct-card">
    {scheduled.map(f=>{const tag=dueTag(f.due),mine=f.assignee===memberId;return <div key={f.id} className="ct-next">
     <div className="ui-row"><span className="ui-icon-box" aria-hidden="true">{f.kind==='study'?<BookOpen size={22}/>:<CalendarDays size={22}/>}</span>
      <span className="ui-row-body"><strong>{f.action}</strong><small><When at={f.due}/>{stepDetail(f)?' · '+stepDetail(f):''}{mine?'':' · '+f.assigneeName}</small></span>
      {tag&&<span className="ui-tag" data-tone={tag==='Overdue'?'warning':undefined}>{tag}</span>}</div>
     {(owner||mine)&&!record.archived&&<div className="ct-actions">
      <button type="button" className="ui-button ui-button-secondary" disabled={busy||!stepOpen} onClick={()=>onChange('complete',{target:f.id},f.kind==='study'&&mine?'log':undefined)}><Check size={20}/>Done</button>
      <button type="button" className="ui-button ui-button-secondary" disabled={busy||!stepOpen} onClick={()=>onForm('schedule',{reschedule:f.id})}>Reschedule</button>
      <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onConfirm({title:'Cancel this next step?',message:'Its history is kept.',action:'Cancel next step',run:()=>onChange('cancel-followup',{target:f.id})})}>Cancel</button>
     </div>}
    </div>;})}
    {!scheduled.length&&<div className="ui-row"><span className="ui-icon-box" aria-hidden="true"><CalendarDays size={22}/></span><span className="ui-row-body"><strong>Nothing planned</strong><small>{record.archived?'Archived contacts keep their history.':stepOpen?'Plan a study or a follow-up so it shows in My Week.':'Next steps are for new or active contacts.'}</small></span></div>}
    {!scheduled.length&&stepOpen&&<div className="ct-actions"><button type="button" className="ui-button" disabled={busy} onClick={()=>onForm('schedule')}><Plus size={20}/>Plan a next step</button></div>}
   </div>
  </Section>

  <Section title="Courses">
   <div className="ui-glass ct-card">
    {started.length?started.map(p=><div key={p.key} className="ct-course">
     <div className="ct-course-head"><strong>{p.name}</strong><span>{p.done}/{p.total}</span></div>
     <div className="ct-bar" role="progressbar" aria-label={p.name} aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done}><span style={{width:`${Math.round(p.done/p.total*100)}%`}}/></div>
     <small>{p.complete?'Complete':`Next: ${p.short} ${p.next} ${p.nextTitle}`}</small>
    </div>):<div className="ui-row"><span className="ui-icon-box" aria-hidden="true"><BookOpen size={22}/></span><span className="ui-row-body"><strong>No lessons yet</strong><small>Log a study with its lessons to see progress here.</small></span></div>}
   </div>
  </Section>

  {record.activityTotal>0&&<Section title="Counts">
   <dl className="ct-counts">{counterLabels.map(([key,label])=><Fragment key={key}><div><dt>{label}</dt><dd>{count[key]}</dd></div></Fragment>)}</dl>
  </Section>}

  <Section title="History" note={record.activityTotal?plural(record.activityTotal,'entry','entries'):undefined}>
   <div className="ui-glass ct-card">
    {record.activities.length?<ul className="ui-list">{record.activities.map(a=><li key={a.id} className="ui-row ct-history">
     <span className="ui-row-body"><strong>{activityLine(a,record.name,memberId)}</strong>
      <small><When at={a.at}/>{a.response?` · response ${a.response}/5`:''}</small>
      {a.note&&<span className="ct-history-note">{a.note}</span>}</span>
     {(a.author===memberId||owner)&&!record.archived&&<button type="button" className="ui-button ui-button-quiet ct-icon-button" aria-label="Remove this entry" disabled={busy} onClick={()=>onConfirm({title:'Remove this entry?',message:'Use this for an entry logged by mistake. A record that it was removed is kept.',action:'Remove entry',danger:true,run:()=>onChange('remove-log',{target:a.id})})}><X size={18}/></button>}
    </li>)}</ul>:<Empty icon={<Clock3/>} title="Nothing logged yet">Calls, texts, studies and visits you log appear here.</Empty>}
    {record.activityTotal>record.activities.length&&<p className="ct-legend">Showing the latest {record.activities.length}.</p>}
   </div>
  </Section>

  <Section title="Notes" note={record.notes.length?plural(record.notes.length,'note'):undefined}>
   {!record.archived&&<form className="ui-glass ct-composer" onSubmit={e=>void saveNote(e)}>
    <label className="ui-field">Add a note<textarea className="ui-input ct-textarea-short" value={note} onChange={e=>setNote(e.target.value)} required maxLength={500} rows={3} autoComplete="off"/></label>
    <p className="ui-hint">{record.sharedCount>0||!owner?'Everyone this contact is shared with can read notes.':'Only you can read notes until you share this contact.'} Notes cannot be changed later.</p>
    <button className="ui-button ct-block" type="submit" disabled={busy}>Save note</button>
   </form>}
   {record.notes.length>0&&<ul className="ct-notes">{record.notes.map(n=><li key={n.id} className="ui-glass ct-note-card"><p className="ui-eyebrow"><When at={n.at}/>{n.author===memberId?'':' · '+n.authorName}</p><p className="ct-note">{n.text}</p></li>)}</ul>}
  </Section>

  {past.length>0&&<Section title="Earlier next steps">
   <div className="ui-glass ct-card"><ul className="ui-list">{past.map(f=><li key={f.id} className="ui-row"><span className="ui-icon-box" aria-hidden="true">{f.state==='completed'?<Check size={22}/>:<Clock3 size={22}/>}</span><span className="ui-row-body"><strong>{f.action}</strong><small><When at={f.due}/> · {f.state==='completed'?'Done':reasons[f.reason??'']??'Cancelled'}</small></span></li>)}</ul></div>
  </Section>}

  {record.phoneChanges.length>0&&<Section title="Phone changes">
   <div className="ui-glass ct-card"><ul className="ui-list">{record.phoneChanges.map((p,i)=><li key={i} className="ui-row"><span className="ui-row-body"><strong>Was {p.old??'none'}</strong><small><When at={p.at}/> · {p.byName}</small></span></li>)}</ul></div>
  </Section>}

  {owner&&<Section title="Possible duplicates">
   <div className="ui-glass ct-panel">
    <p className="ct-panel-text">Checks your own contacts for the same name or phone number. A match does not mean they are the same person; nothing is merged.</p>
    <button type="button" className="ui-button ui-button-secondary ct-block" disabled={busy} onClick={onDuplicates}>Find possible matches</button>
    {duplicates&&<div role="status">{duplicates.length?<ul className="ui-list ct-panel-result">{duplicates.map(d=><li key={d.id} className="ui-row"><span className="ui-row-body"><strong>{d.name}</strong></span><button type="button" className="ui-button ui-button-quiet" onClick={()=>onOpen(d.id)}>Open</button></li>)}</ul>:<p className="ct-panel-text ct-panel-result">No similar contacts found.</p>}</div>}
   </div>
  </Section>}

  {owner&&<Section title="Stage">
   <div className="ui-glass ct-panel"><div className="ct-actions">
    {record.archived?<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>onChange('restore')}>Restore as closed</button>:<>
     {!record.doNotContact&&record.lifecycle!=='active'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>onChange('status',{lifecycle:'active'})}>Set active</button>}
     {stepOpen&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>onChange('status',{lifecycle:'paused'})}>Pause</button>}
     {record.lifecycle!=='closed'
      ?<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>onConfirm({title:'Close this contact?',message:'Any planned next step is cancelled. You can set it active again later.',action:'Close contact',run:()=>onChange('status',{lifecycle:'closed'})})}>Close</button>
      :<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>onConfirm({title:'Archive this contact?',message:'It becomes read-only for you and everyone it is shared with. Its history is kept.',action:'Archive',run:()=>onChange('archive')})}>Archive</button>}
     {!record.doNotContact&&<button type="button" className="ui-button ui-button-secondary ct-danger" disabled={busy} onClick={()=>onConfirm({title:'Record do not contact?',message:'This closes the contact, cancels any next step and stops logging for everyone. It cannot be undone.',action:'Do not contact',danger:true,run:()=>onChange('dnc')})}>Do not contact</button>}
    </>}
   </div></div>
  </Section>}
  {!owner&&<p className="ct-legend">Shared by {record.ownerName}. Only they can change details, the stage or who it is shared with.</p>}
 </article>;
}
