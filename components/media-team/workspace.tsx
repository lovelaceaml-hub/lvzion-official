'use client';
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {driveLink,taskStageLabel,type MediaView,type MediaEvent,type MediaTask,type Person,type ProjectPerson} from '../../lib/media-team/model';
import {mediaRequestIds,type MediaCommandData} from '../../lib/media-team/requests';
import {dueThisWeek,fromPacific,pacificDisplay,pacificInput} from '../../lib/media-team/time';
import Picker,{type PickerOption} from '../picker';
import {ChevronLeft,ChevronRight} from '../home-icons';
import {Segmented} from '../ui-kit';
import styles from './workspace.module.css';

const home='/modules/media-team';
const project=(id:string)=>home+'?event='+encodeURIComponent(id);
type Save=(action:string,data:MediaCommandData,jump?:boolean)=>Promise<void>;
const val=(data:FormData,k:string)=>String(data.get(k)??'').trim();

function date(data:FormData,key:string){
 const parsed=fromPacific(val(data,key));
 if(!parsed)throw new Error('Choose a valid, unambiguous Pacific time.');
 return parsed;
}
function url(data:FormData,optional=false){
 const raw=val(data,'drive');if(optional&&!raw)return '';
 const safe=driveLink(raw);if(!safe)throw new Error('Paste a Google Drive file or folder link.');
 return safe;
}
type FormDraft=Map<string,string>;
const DraftStore=createContext<Map<string,FormDraft>|null>(null);
const PickerDraft=createContext<{initial:FormDraft|undefined;remember:(name:string,value:string)=>void}>({
 initial:undefined,remember:()=>{},
});
function Form({children,draftKey,label,send,compact=false,resetOnSave=false}:{children?:ReactNode;draftKey?:string;label:string;send:(f:FormData)=>Promise<void>;compact?:boolean;resetOnSave?:boolean}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[failed,setFailed]=useState(false);
 const formRef=useRef<HTMLFormElement>(null);
 const [revision,setRevision]=useState(0);
 const drafts=useContext(DraftStore);
 const initial=draftKey?drafts?.get(draftKey):undefined;
 function remember(name:string,value:string){
  if(!draftKey||!drafts)return;
  const draft=drafts.get(draftKey)??new Map();
  draft.set(name,value);
  drafts.set(draftKey,draft);
 }
 useLayoutEffect(()=>{
  const form=formRef.current;
  if(!form||!initial?.size)return;
  for(const [name,value] of initial){
   const field=form.elements.namedItem(name);
   if(field instanceof HTMLTextAreaElement||field instanceof HTMLInputElement&&field.type!=='hidden')field.value=value;
  }
  const details=form.closest('details');
  if(details)details.open=true;
 },[initial]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,set=new FormData(form);
  for(const picker of form.querySelectorAll<HTMLElement>('[data-media-required-picker]')){
   const name=picker.dataset.mediaRequiredPicker;
   if(name&&set.get(name))continue;
   setFailed(true);setStatus('Choose '+picker.dataset.mediaPickerLabel+'.');
   picker.querySelector('button')?.focus();
   return;
  }
  setBusy(true);setStatus('');setFailed(false);
  try{
   await send(set);
   if(draftKey)drafts?.delete(draftKey);
   if(resetOnSave){
    form.reset();
    setRevision(revision=>revision+1);
   }
   setStatus('Saved.');
  }
  catch(error){setFailed(true);setStatus(error instanceof Error?error.message:'Could not save.');}
  finally{setBusy(false);}
 }
 return <form ref={formRef} className={styles.form} onSubmit={submit} onChange={e=>{
  const field=e.target;
  if((field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement)&&field.name)remember(field.name,field.value);
 }}>
  <fieldset disabled={busy} aria-busy={busy}><PickerDraft.Provider key={revision} value={{initial,remember}}>{children}</PickerDraft.Provider><button type="submit" className={compact?'ui-button ui-button-secondary':'ui-button'}>{busy?'Saving…':label}</button></fieldset>
  {status&&<p role={failed?'alert':'status'}>{status}</p>}
 </form>;
}
function FormPicker({name,label,options,defaultValue='',optional=false,placeholder}:{name:string;label:string;options:PickerOption[];defaultValue?:string;optional?:boolean;placeholder?:string}){
 const {initial,remember}=useContext(PickerDraft);
 const field=useRef<HTMLDivElement>(null);
 const [selected,setSelected]=useState(()=>initial?.get(name)??defaultValue);
 const value=options.some(option=>option.value===selected&&!option.disabled)?selected:'';
 return <div ref={field} data-media-required-picker={optional?undefined:name} data-media-picker-label={label.toLowerCase()}>
  <Picker label={label} value={value} options={options} placeholder={placeholder} onChange={next=>{
   setSelected(next);remember(name,next);
   field.current?.querySelector('button')?.focus({preventScroll:true});
  }}/>
  <input type="hidden" name={name} value={value}/>
 </div>;
}
function PersonSelect({name,label,people,value,optional=false}:{name:string;label:string;people:Person[];value?:string|null;optional?:boolean}){
 const options=people.map(person=>({value:person.id,label:person.name}));
 if(optional)options.unshift({value:'',label:'None'});
 return <FormPicker name={name} label={label} options={options} defaultValue={value??''} optional={optional} placeholder="Choose someone"/>;
}
const rosterRoles=[
 {value:'participant',label:'Participant'},
 {value:'manager',label:'Coordinator'},
];

function TeamRoster({roster,actor,save}:{roster:Person[];actor:string;save:Save}){
 const candidates=roster.filter(person=>person.id!==actor&&!person.enabled&&person.can_sign_in);
 const members=roster.filter(person=>person.id!==actor&&person.enabled);
 return <details className={styles.section} id="media-roster">
  <summary>Team roster{members.length>0&&' ('+members.length+')'}</summary>
  {candidates.length>0?<Form draftKey="roster" label="Add team member" resetOnSave send={d=>save('roster',{
   person:val(d,'person'),role:val(d,'role'),
  })}>
   <PersonSelect name="person" label="Member with confirmed sign-in" people={candidates}/>
   <FormPicker name="role" label="Team role" defaultValue="participant" options={rosterRoles}/>
  </Form>:<p className={styles.empty}>No other members with confirmed sign-in can be added.</p>}
  {members.length>0&&<ul className={styles.roster} aria-label="Media Team members">{members.map(person=><li key={person.id}>
   <details>
    <summary><span>{person.name}</span><small>{person.can_sign_in===false?'Sign-in unavailable':person.role==='manager'?'Coordinator':'Participant'}</small></summary>
    <Form draftKey={'roster:'+person.id} label="Save team access" send={d=>save('roster',{person:person.id,role:val(d,'role')})}>
     <FormPicker key={person.role} name="role" label="Team role" defaultValue={person.role} options={[
      ...rosterRoles,{value:'disabled',label:'Remove team access'},
     ]}/>
    </Form>
   </details>
  </li>)}</ul>}
 </details>;
}

function EventForm({save,event}:{save:Save;event?:MediaEvent}){
 return <Form draftKey={event?'brief:'+event.id:'create'} label={event?'Save brief':'Create event'} send={d=>save(event?'edit':'create',{
  ...(event?{event:event.id}:{}),title:val(d,'title'),brief:val(d,'brief'),location:val(d,'location'),callAt:date(d,'callAt'),drive:url(d,true)
 },!event)}>
  <label>Event name<input name="title" required maxLength={100} defaultValue={event?.title}/></label>
  <label>Call time (Pacific)<input name="callAt" type="datetime-local" required defaultValue={event?pacificInput(event.call_at):undefined}/></label>
  <label>Location<input name="location" maxLength={200} defaultValue={event?.location}/></label>
  <label>Brief<textarea name="brief" rows={4} maxLength={4000} defaultValue={event?.brief}/></label>
  <label>Drive project link (optional)<input name="drive" type="url" maxLength={320} defaultValue={event?.drive_url??undefined} aria-describedby="media-drive-access"/></label>
  <p className={styles.hint} id="media-drive-access">Paste the project folder link. Give the project team access in Drive.</p>
 </Form>;
}
function TaskForm({save,event,people,task}:{save:Save;event:string;people:ProjectPerson[];task?:MediaTask}){
 return <Form draftKey={task?'edit-task:'+task.id:'new-task:'+event} label={task?'Save assignment':'Add assignment'} resetOnSave={!task} send={d=>save(task?'edit-task':'task',{
  event,...(task?{task:task.id}:{kind:val(d,'kind')}),title:val(d,'title'),owner:val(d,'owner'),backup:val(d,'backup'),dueAt:date(d,'dueAt')
 })}>
  {!task&&<FormPicker name="kind" label="Work type" defaultValue="checklist" options={[
   {value:'checklist',label:'Checklist or coverage'},{value:'deliverable',label:'Media deliverable (requires review)'},
  ]}/>}
  <label>Assignment<input name="title" required maxLength={120} defaultValue={task?.title}/></label>
  <PersonSelect name="owner" label="Owner" people={people} value={task?.owner_id}/>
  <PersonSelect name="backup" label="Backup (optional)" people={people} value={task?.backup_id} optional/>
  <label>Due (Pacific)<input name="dueAt" type="datetime-local" required defaultValue={task?pacificInput(task.due_at):undefined}/></label>
 </Form>;
}
function TaskRow({task,view,event,people,save}:{task:MediaTask;view:MediaView;event:string;people:ProjectPerson[];save:Save}){
 const assignable=people.filter(person=>person.access_role!==null);
 const versions=view.versions.filter(v=>v.task_id===task.id).sort((a,b)=>b.version-a.version);
 const last=versions[0],mine=task.owner_id===view.actor||task.backup_id===view.actor,manager=view.role==='manager';
 const ids={event,task:task.id},name=(id:string|null)=>people.find(p=>p.id===id)?.name??'Not assigned';
 return <article className={styles.task}>
  <div className={styles.taskHead}><h3>{task.title}</h3><span data-stage={task.state}>{task.kind==='checklist'&&task.state==='delivered'?'Complete':taskStageLabel[task.state]}</span></div>
  <dl className={styles.facts}>
   <div><dt>Owner</dt><dd>{name(task.owner_id)}</dd></div>
   {task.backup_id&&<div><dt>Backup</dt><dd>{name(task.backup_id)}</dd></div>}
   <div><dt>Due</dt><dd><time dateTime={task.due_at}>{pacificDisplay(task.due_at)}</time></dd></div>
  </dl>
  {versions.length>0&&<details open={task.state==='review'}><summary>Review cuts ({versions.length})</summary>
  {versions.map(v=><section className={styles.version} key={v.version}>
   <strong>Version {v.version} · {v.decision==='approved'?'Approved':v.decision==='changes'?'Needs changes':'Awaiting review'}</strong>
   <a className="ui-link" href={v.drive_url} target="_blank" rel="noreferrer">Open version {v.version} in Drive</a>
   {v.note&&<p className={styles.prose}>{v.note}</p>}
  </section>)}</details>}
  {mine&&(task.state==='todo'||task.kind==='checklist'&&task.state==='progress')&&<div className={styles.actions}>
  {task.state==='todo'&&<Form compact label="Start work" send={()=>save('start',ids)}/>}
  {mine&&task.kind==='checklist'&&(task.state==='todo'||task.state==='progress')&&<Form compact label="Mark complete" send={()=>save('complete',ids)}/>}
  </div>}
  {mine&&task.kind==='deliverable'&&(task.state==='todo'||task.state==='progress')&&<details><summary>Submit a Drive cut</summary>
   <Form draftKey={'submit:'+task.id} label="Send for review" send={d=>save('submit',{...ids,drive:url(d)})}>
    <label>Drive link<input name="drive" type="url" required maxLength={320}/></label>
   </Form></details>}
  {manager&&last&&task.state==='review'&&last.submitted_by!==view.actor&&
   <Form key={last.version} draftKey={'review:'+task.id+':'+last.version} label="Save review" send={d=>save('decide',{...ids,version:last.version,decision:val(d,'decision'),note:val(d,'note')})}>
    <FormPicker name="decision" label="Review decision" defaultValue="changes" options={[
     {value:'changes',label:'Needs changes'},{value:'approved',label:'Approve version '+last.version},
    ]}/>
    <label>Feedback (required for changes)<textarea name="note" maxLength={1000} rows={2}/></label>
   </Form>}
  {manager&&last&&task.state==='review'&&last.submitted_by===view.actor&&<p className={styles.hint}>
   {people.some(person=>person.id!==view.actor&&person.access_role==='manager')
    ?'Another project coordinator must review your cut.'
    :view.owner?'Add another coordinator under Project access to review your cut.'
    :'Ask the app owner or another project coordinator to review your cut.'}
  </p>}
  {manager&&task.state==='approved'&&<Form compact label="Mark delivered" send={()=>save('deliver',ids)}/>}
  {manager&&(task.state==='todo'||task.state==='progress')&&<details><summary>Edit assignment</summary><TaskForm task={task} event={event} people={assignable} save={save}/></details>}
 </article>;
}
export default function MediaTeamWorkspace({eventId}:{eventId?:string}){
 const router=useRouter();
 const [view,setView]=useState<MediaView|null>(null);
 const [status,setStatus]=useState<'checking'|'unavailable'>('checking');
 const active=useRef<AbortController|null>(null);
 const scope=useRef<string|null>(null);
 const [requests]=useState(mediaRequestIds);
 const [drafts]=useState(()=>new Map<string,FormDraft>());
 const deny=useCallback(()=>{
  scope.current=null;
  requests.clear();
  drafts.clear();
  setView(null);
  setStatus('unavailable');
 },[drafts,requests]);
 const clear=useCallback(()=>{
  active.current?.abort();
  setView(null);
  setStatus('checking');
 },[]);
 const refresh=useCallback(async()=>{
  active.current?.abort();
  const request=new AbortController();active.current=request;
  try{
   const query=eventId?'?event='+encodeURIComponent(eventId):'';
   const response=await fetch('/api/media-team'+query,{
    cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(8_000)]),
   });
   if([401,403,404].includes(response.status)){
    if(!request.signal.aborted)deny();
    return;
   }
   if(!response.ok)throw new Error('Media Team unavailable');
   const next:MediaView=await response.json();
   if(request.signal.aborted)return;
   const nextScope=JSON.stringify([next.actor,next.role,next.owner]);
   if(scope.current!==nextScope){requests.clear();drafts.clear();}
   scope.current=nextScope;
   setView(next);
  }catch{
   if(!request.signal.aborted){setView(null);setStatus('unavailable');}
  }
 },[deny,drafts,eventId,requests]);
 useEffect(()=>{
  function onVisibility(){
   clear();
   if(!document.hidden)void refresh();
  }
  function onPageShow(event:PageTransitionEvent){if(event.persisted)onVisibility();}
  void refresh();
  const timer=window.setInterval(()=>{if(!document.hidden)void refresh();},30_000);
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',onPageShow);
  return()=>{
   active.current?.abort();
   requests.clear();
   drafts.clear();
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange',onVisibility);
   window.removeEventListener('pagehide',clear);
   window.removeEventListener('pageshow',onPageShow);
  };
 },[clear,drafts,refresh,requests]);
 async function save(action:string,data:MediaCommandData,jump=false){
  const submission=requests.begin(action,data);
  const response=await fetch('/api/media-team',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,requestId:submission.id,data})})
   .catch(()=>{throw new Error('Could not confirm the save. Retry this submission to check the result.');});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result){
   if([401,403,404].includes(response.status)){deny();void refresh();}
   throw new Error(result?.error??'Could not confirm the save. Retry this submission to check the result.');
  }
  if(!submission.confirm())throw new Error('Access changed before the save could be confirmed.');
  if(jump&&typeof result.event==='string')router.push(project(result.event));
  else await refresh();
 }
 if(!view)return <main className={`ui-main ${styles.workspace}`}>
  <h1 className="ui-title">Media Team</h1>
  <div className={styles.section}>
   <p role="status">{status==='checking'?'Checking access…':'Media Team is unavailable.'}</p>
   {status==='unavailable'&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>{clear();void refresh();}}>Check again</button>}
  </div>
 </main>;
 return <DraftStore.Provider value={drafts}>
  <MediaTeamContent key={view.actor+':'+view.role+':'+view.owner} view={view} eventId={eventId} save={save}/>
 </DraftStore.Provider>;
}
function MediaTeamContent({view,eventId,save}:{view:MediaView;eventId?:string;save:Save}){
 const manager=view.role==='manager',event=view.events.find(e=>e.id===eventId);
 const [tab,setTab]=useState<'week'|'work'|'review'>('week');
 const [now]=useState(()=>new Date());
 const people=view.people.filter(p=>p.event_id===eventId);
 const allowed=view.roster.filter(p=>p.enabled&&p.can_sign_in!==false&&!people.some(x=>x.id===p.id));
 const assignable=people.filter(person=>person.access_role!==null);
 const firstEvent=manager&&view.events.length===0;
 const hasTeammates=view.roster.some(person=>person.id!==view.actor&&person.enabled&&person.can_sign_in!==false);
 const tasks=event?view.tasks.filter(t=>t.event_id===event.id):view.tasks.filter(t=>tab==='review'?t.state==='review':tab==='work'?(t.owner_id===view.actor||t.backup_id===view.actor)&&t.state!=='delivered':dueThisWeek(t.due_at,now)&&t.state!=='delivered');
 return <main className={`ui-main ${styles.workspace}`}>
  {event&&<Link prefetch={false} href={home} className={styles.back}><ChevronLeft size={16}/>Media Team</Link>}
  <h1 className="ui-title">{event?.title??'Media Team'}</h1>
  {!event?<div className={styles.panes}>
  {!firstEvent&&<section className={styles.section} aria-label="Work board">
   <Segmented label="Task view" className={styles.views} value={tab} onChange={setTab} options={[['week','This Week'],['work','My Work'],['review','In Review']]}/>
   {tasks.length===0?<p className={styles.empty}>{tab==='review'?'No cuts awaiting review.':tab==='work'?'No open assignments for you.':'No assignments due this week.'}</p>:<ul className={styles.rows}>{tasks.map(t=><li key={t.id}>
    <Link prefetch={false} href={project(t.event_id)}>
     <div className={styles.rowText}>
      <strong>{t.title}</strong>
      <span>{[view.events.find(e=>e.id===t.event_id)?.title,tab==='review'?null:t.kind==='checklist'&&t.state==='delivered'?'Complete':taskStageLabel[t.state]].filter(Boolean).join(' · ')}</span>
      <time dateTime={t.due_at}>{pacificDisplay(t.due_at)}</time>
     </div><ChevronRight size={16}/>
    </Link>
   </li>)}</ul>}
  </section>}
  <div className={styles.pane}>
  {firstEvent?<section className={styles.section} aria-labelledby="media-setup"><h2 id="media-setup">Set up Media Team</h2>
   <p className={styles.hint}>{view.owner&&!hasTeammates?'Add teammates, then create your first event. Choose a coordinator who can review submitted cuts.':'Create your first event, then add project members and assign work.'}</p>
  </section>:<section className={styles.section} aria-labelledby="media-events"><h2 id="media-events">Events</h2>{view.events.length===0?<p className={styles.empty}>No assigned events yet.</p>:<ul className={styles.rows}>{view.events.map(e=>{
   const checklist=view.tasks.filter(t=>t.event_id===e.id),delivered=checklist.filter(t=>t.state==='delivered').length;
   return <li key={e.id}><Link prefetch={false} href={project(e.id)}>
    <div className={styles.rowText}><strong>{e.title}</strong>
     <time dateTime={e.call_at}>{pacificDisplay(e.call_at)}</time>
     <span>{checklist.length?delivered+' of '+checklist.length+' done':'No assignments yet'}</span>
    </div><ChevronRight size={16}/></Link></li>;
  })}</ul>}</section>}
  {view.owner&&<TeamRoster roster={view.roster} actor={view.actor} save={save}/>}
  {manager&&<details className={styles.section}><summary>{firstEvent?'Create first event':'New event'}</summary><EventForm save={save}/></details>}
  <section className={styles.section} aria-labelledby="media-workstation"><h2 id="media-workstation">Studio workstation</h2>
   <ul className={styles.rows}><li>
    <a href="https://mini.lvz.app" target="_blank" rel="noreferrer">
     <div className={styles.rowText}><strong>Mac mini Remote</strong><span>Live screen, unlock, clipboard &amp; file drop · mini.lvz.app</span></div>
     <ChevronRight size={16}/>
    </a>
   </li></ul>
  </section>
  </div>
  </div>:<>
  <div className={styles.panes}>
  <div className={styles.pane}>
  <section className={styles.section} aria-labelledby="media-brief"><h2 id="media-brief">Event brief</h2>
   <p>Call time <time dateTime={event.call_at}>{pacificDisplay(event.call_at)}</time></p>
   {event.location&&<p>{event.location}</p>}{event.brief&&<p className={styles.prose}>{event.brief}</p>}
   {event.drive_url&&<a className="ui-link" href={event.drive_url} target="_blank" rel="noreferrer">Open project files in Drive</a>}
   {manager&&<details><summary>{event.drive_url?'Edit brief':'Edit brief or add Drive link'}</summary><EventForm save={save} event={event}/></details>}
  </section>
  {manager&&<details className={styles.section}><summary>Project access</summary>
   {people.length>0&&<ul className={styles.roster} aria-label="Project team">{people.map(person=><li key={person.id}>
    <span>{person.name}</span>{person.access_role!==undefined&&<small>{person.access_role===null?'Access unavailable':person.access_role==='manager'?'Coordinator':'Participant'}</small>}
   </li>)}</ul>}
   {allowed.length>0?<Form draftKey={'person:'+event.id} label="Add to project" resetOnSave send={d=>save('person',{event:event.id,person:val(d,'person')})}>
    <PersonSelect name="person" label="Team member" people={allowed}/></Form>:<p className={styles.empty}>No other team members to add.{view.owner&&<> Manage the <Link href={home} prefetch={false}>team roster</Link> to add someone.</>}</p>}
   {people.filter(p=>p.id!==view.actor).length>0&&<Form draftKey={'remove-person:'+event.id} label="Remove project access" send={d=>save('remove-person',{event:event.id,person:val(d,'person')})}>
    <PersonSelect name="person" label="Project member" people={people.filter(p=>p.id!==view.actor)}/>
    <p>Reassign any work before removal.</p></Form>}
  </details>}
  </div>
  <section className={styles.section} aria-labelledby="media-assignments"><h2 id="media-assignments">Assignments</h2>
   {tasks.length===0&&<p className={styles.empty}>{manager?'Add project members under Project access before assigning their work.':'No assignments yet.'}</p>}
   {tasks.length>0&&<ul className={styles.taskList}>{tasks.map(task=><li key={task.id}>
    <TaskRow task={task} view={view} event={event.id} people={people} save={save}/>
   </li>)}</ul>}
   {manager&&assignable.length>0&&<details><summary>{tasks.length===0?'Add first assignment':'New assignment'}</summary>
    <p className={styles.hint}>A media deliverable needs approval from a coordinator other than the person submitting the cut.</p>
    <TaskForm save={save} event={event.id} people={assignable}/>
   </details>}
  </section>
  </div>
  <div className={styles.panes}>
  <section className={styles.section} aria-labelledby="media-decisions"><h2 id="media-decisions">Pinned decisions</h2>
   {view.notes.filter(n=>n.kind==='decision').length===0&&<p className={styles.empty}>No decisions pinned yet.</p>}
   {view.notes.filter(n=>n.kind==='decision').map(n=><p key={n.id} className={styles.prose}><strong>{n.author_name}</strong>: {n.body}</p>)}
   {manager&&<Form draftKey={'decision:'+event.id} label="Pin decision" send={d=>save('decision',{event:event.id,body:val(d,'body')})}>
    <label>Decision<textarea name="body" rows={2} maxLength={2000} required/></label></Form>}
  </section>
  <section className={styles.section} aria-labelledby="media-discussion"><h2 id="media-discussion">Project discussion</h2>
   {view.notes.filter(n=>n.kind==='discussion').map(n=><article key={n.id} className={styles.note}>
    <strong>{n.author_name}</strong><time dateTime={n.created_at}>{pacificDisplay(n.created_at)}</time><p className={styles.prose}>{n.body}</p>
   </article>)}
   <Form draftKey={'discussion:'+event.id} label="Post update" send={d=>save('discussion',{event:event.id,body:val(d,'body')})}>
    <label>Update<textarea name="body" rows={3} maxLength={2000} required/></label>
   </Form>
  </section>
  </div>
  </>}
 </main>;
}
