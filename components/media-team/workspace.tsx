'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {driveLink,taskStageLabel,type MediaView,type MediaEvent,type MediaTask,type Person} from '../../lib/media-team/model';
import {mediaRequestIds,type MediaCommandData} from '../../lib/media-team/requests';
import {dueThisWeek,fromPacific,pacificDisplay,pacificInput} from '../../lib/media-team/time';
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
function Form({children,label,send}:{children?:ReactNode;label:string;send:(f:FormData)=>Promise<void>}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[failed,setFailed]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,set=new FormData(form);setBusy(true);setStatus('');setFailed(false);
  try{await send(set);setStatus('Saved.');}
  catch(error){setFailed(true);setStatus(error instanceof Error?error.message:'Could not save.');}
  finally{setBusy(false);}
 }
 return <form className={styles.form} onSubmit={submit}>
  <fieldset disabled={busy}>{children}<button type="submit" className="ui-button">{busy?'Saving…':label}</button></fieldset>
  {status&&<p role={failed?'alert':'status'}>{status}</p>}
 </form>;
}
function PersonSelect({name,label,people,value,optional=false}:{name:string;label:string;people:Person[];value?:string|null;optional?:boolean}){
 return <label>{label}<select name={name} defaultValue={value??''} required={!optional}>
  <option value="">{optional?'None':'Choose someone'}</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
 </select></label>;
}
function EventForm({save,event}:{save:Save;event?:MediaEvent}){
 return <Form label={event?'Save brief':'Create event'} send={d=>save(event?'edit':'create',{
  ...(event?{event:event.id}:{}),title:val(d,'title'),brief:val(d,'brief'),location:val(d,'location'),callAt:date(d,'callAt'),drive:url(d,true)
 },!event)}>
  <label>Event name<input name="title" required maxLength={100} defaultValue={event?.title}/></label>
  <label>Call time (Pacific)<input name="callAt" type="datetime-local" required defaultValue={event?pacificInput(event.call_at):undefined}/></label>
  <label>Location<input name="location" maxLength={200} defaultValue={event?.location}/></label>
  <label>Brief<textarea name="brief" rows={4} maxLength={4000} defaultValue={event?.brief}/></label>
  <label>Production Drive folder or file<input name="drive" type="url" maxLength={320} defaultValue={event?.drive_url??undefined}/></label>
 </Form>;
}
function TaskForm({save,event,people,task}:{save:Save;event:string;people:Person[];task?:MediaTask}){
 return <Form label={task?'Save assignment':'Add assignment'} send={d=>save(task?'edit-task':'task',{
  event,...(task?{task:task.id}:{kind:val(d,'kind')}),title:val(d,'title'),owner:val(d,'owner'),backup:val(d,'backup'),dueAt:date(d,'dueAt')
 })}>
  {!task&&<label>Work type<select name="kind" defaultValue="checklist"><option value="checklist">Checklist / coverage</option><option value="deliverable">Media deliverable (requires review)</option></select></label>}
  <label>Assignment<input name="title" required maxLength={120} defaultValue={task?.title}/></label>
  <PersonSelect name="owner" label="Owner" people={people} value={task?.owner_id}/>
  <PersonSelect name="backup" label="Backup (optional)" people={people} value={task?.backup_id} optional/>
  <label>Due (Pacific)<input name="dueAt" type="datetime-local" required defaultValue={task?pacificInput(task.due_at):undefined}/></label>
 </Form>;
}
function TaskCard({task,view,event,people,save}:{task:MediaTask;view:MediaView;event:string;people:Person[];save:Save}){
 const versions=view.versions.filter(v=>v.task_id===task.id).sort((a,b)=>b.version-a.version);
 const last=versions[0],mine=task.owner_id===view.actor||task.backup_id===view.actor,manager=view.role==='manager';
 const ids={event,task:task.id},name=(id:string|null)=>people.find(p=>p.id===id)?.name??'Not assigned';
 return <article className={styles.card}>
  <div className={styles.taskHead}><h3>{task.title}</h3><span data-stage={task.state}>{task.kind==='checklist'&&task.state==='delivered'?'Complete':taskStageLabel[task.state]}</span></div>
  <p>Owner: {name(task.owner_id)}{task.backup_id?' · Backup: '+name(task.backup_id):''}</p>
  <p>Due <time dateTime={task.due_at}>{pacificDisplay(task.due_at)}</time></p>
  {versions.length>0&&<details open={task.state==='review'}><summary>Review cuts ({versions.length})</summary>
  {versions.map(v=><section className={styles.version} key={v.version}>
   <strong>Version {v.version} · {v.decision==='approved'?'Approved':v.decision==='changes'?'Needs changes':'Awaiting review'}</strong>
   <a className="ui-link" href={v.drive_url} target="_blank" rel="noreferrer">Open version {v.version} in Drive</a>
   {v.note&&<p className={styles.prose}>{v.note}</p>}
  </section>)}</details>}
  {mine&&task.state==='todo'&&<Form label="Start work" send={()=>save('start',ids)}/>}
  {mine&&task.kind==='checklist'&&(task.state==='todo'||task.state==='progress')&&<Form label="Mark complete" send={()=>save('complete',ids)}/>}
  {mine&&task.kind==='deliverable'&&(task.state==='todo'||task.state==='progress')&&<details><summary>Submit a Drive cut</summary>
   <Form label="Send for review" send={d=>save('submit',{...ids,drive:url(d)})}>
    <label>Drive cut<input name="drive" type="url" required maxLength={320}/></label>
   </Form></details>}
  {manager&&last&&task.state==='review'&&last.submitted_by!==view.actor&&
   <Form key={last.version} label="Save review" send={d=>save('decide',{...ids,version:last.version,decision:val(d,'decision'),note:val(d,'note')})}>
    <label>Review decision<select name="decision" defaultValue="changes"><option value="changes">Needs changes</option><option value="approved">Approve version {last.version}</option></select></label>
    <label>Feedback (required for changes)<textarea name="note" maxLength={1000} rows={2}/></label>
   </Form>}
  {manager&&last&&task.state==='review'&&last.submitted_by===view.actor&&<p>Another coordinator must review your cut.</p>}
  {manager&&task.state==='approved'&&<Form label="Mark delivered" send={()=>save('deliver',ids)}/>}
  {manager&&(task.state==='todo'||task.state==='progress')&&<details><summary>Edit assignment</summary><TaskForm task={task} event={event} people={people} save={save}/></details>}
 </article>;
}
export default function MediaTeamWorkspace({eventId}:{eventId?:string}){
 const router=useRouter();
 const [view,setView]=useState<MediaView|null>(null);
 const [status,setStatus]=useState<'checking'|'unavailable'>('checking');
 const active=useRef<AbortController|null>(null);
 const scope=useRef<string|null>(null);
 const [requests]=useState(mediaRequestIds);
 const deny=useCallback(()=>{
  scope.current=null;
  requests.clear();
  setView(null);
  setStatus('unavailable');
 },[requests]);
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
   if(scope.current!==nextScope)requests.clear();
   scope.current=nextScope;
   setView(next);
  }catch{
   if(!request.signal.aborted){setView(null);setStatus('unavailable');}
  }
 },[deny,eventId,requests]);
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
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange',onVisibility);
   window.removeEventListener('pagehide',clear);
   window.removeEventListener('pageshow',onPageShow);
  };
 },[clear,refresh,requests]);
 async function save(action:string,data:MediaCommandData,jump=false){
  const submission=requests.begin(action,data);
  const response=await fetch('/api/media-team',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,requestId:submission.id,data})})
   .catch(()=>{throw new Error('Could not confirm the save. Retry this submission to check the result.');});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result){
   if([401,403,404].includes(response.status)){deny();void refresh();}
   throw new Error(result?.error??'Could not confirm the save. Retry this submission to check the result.');
  }
  if(!submission.confirm())return;
  if(jump&&typeof result.event==='string')router.push(project(result.event));
  else await refresh();
 }
 if(!view)return <main className={`ui-main ${styles.workspace}`}>
  <h1 className="ui-title">Media Team</h1>
  <p role="status">{status==='checking'?'Checking access…':'This workspace is unavailable.'}</p>
  {status==='unavailable'&&<div><button type="button" className="ui-button" onClick={()=>{clear();void refresh();}}>Check again</button></div>}
 </main>;
 return <MediaTeamContent key={view.actor+':'+view.role+':'+view.owner} view={view} eventId={eventId} save={save}/>;
}
function MediaTeamContent({view,eventId,save}:{view:MediaView;eventId?:string;save:Save}){
 const manager=view.role==='manager',event=view.events.find(e=>e.id===eventId);
 const [tab,setTab]=useState<'week'|'work'|'review'>('week');
 const [now]=useState(()=>new Date());
 const people=view.people.filter(p=>p.event_id===eventId);
 const allowed=view.roster.filter(p=>p.enabled&&!people.some(x=>x.id===p.id));
 const tasks=event?view.tasks.filter(t=>t.event_id===event.id):view.tasks.filter(t=>tab==='review'?t.state==='review':tab==='work'?(t.owner_id===view.actor||t.backup_id===view.actor)&&t.state!=='delivered':dueThisWeek(t.due_at,now)&&t.state!=='delivered');
 return <main className={`ui-main ${styles.workspace}`}>
  {event&&<Link prefetch={false} href={home} className="ui-link">Back to Media Team</Link>}
  <p className="ui-kicker">{event?'Media Team · Project':'Team workspace'}</p>
  <h1 className="ui-title">{event?.title??'Media Team'}</h1>
  {!event?<><p>Prep events, assign coverage and review the next cut.</p>
  <section className={styles.card} aria-label="Work board">
   <div className={styles.tabs} aria-label="Task view">{([['week','This Week'],['work','My Work'],['review','In Review']] as const).map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
   {tasks.length===0?<p>No assignments in this view.</p>:<ul className={styles.rows}>{tasks.map(t=><li key={t.id}>
    <Link prefetch={false} href={project(t.event_id)}><strong>{t.title}</strong><span>{view.events.find(e=>e.id===t.event_id)?.title} · {t.kind==='checklist'&&t.state==='delivered'?'Complete':taskStageLabel[t.state]}</span><time dateTime={t.due_at}>{pacificDisplay(t.due_at)}</time></Link>
   </li>)}</ul>}
  </section>
  <section><h2>Events and projects</h2>{view.events.length===0?<p>No assigned projects yet.</p>:<ul className={styles.rows}>{view.events.map(e=>{
   const checklist=view.tasks.filter(t=>t.event_id===e.id),delivered=checklist.filter(t=>t.state==='delivered').length;
   return <li key={e.id}><Link prefetch={false} href={project(e.id)}><strong>{e.title}</strong><span>{pacificDisplay(e.call_at)}</span>
    <span>{checklist.length?delivered+' of '+checklist.length+' complete or delivered':'No assignments yet'}</span></Link></li>;
  })}</ul>}</section>
  {manager&&<details className={styles.card}><summary>New event or project</summary><EventForm save={save}/></details>}
  {view.owner&&<details className={styles.card}><summary>Manage Media Team roster</summary>
   <p>Only people on this roster can be added to individual projects. Changing a role does not send an invitation.</p>
   <Form label="Save team access" send={d=>save('roster',{person:val(d,'person'),role:val(d,'role')})}>
    <PersonSelect name="person" label="Active LV Zion member" people={view.roster}/>
    <label>Team role<select name="role" defaultValue="participant"><option value="participant">Participant</option><option value="manager">Coordinator</option><option value="disabled">Remove team access</option></select></label>
   </Form>
   <ul>{view.roster.filter(p=>p.enabled).map(p=><li key={p.id}>{p.name} · {p.role==='manager'?'Coordinator':'Participant'}</li>)}</ul>
  </details>}</>:<>
  <section className={styles.card}><h2>Event brief</h2>
   <p>Call time <time dateTime={event.call_at}>{pacificDisplay(event.call_at)}</time></p>
   {event.location&&<p>{event.location}</p>}{event.brief&&<p className={styles.prose}>{event.brief}</p>}
   {event.drive_url&&<a className="ui-link" href={event.drive_url} target="_blank" rel="noreferrer">Open project files in Drive</a>}
   {manager&&<details><summary>Edit the pinned brief</summary><EventForm save={save} event={event}/></details>}
  </section>
  {manager&&<details className={styles.card}><summary>Project access</summary>
   {allowed.length>0?<Form label="Add to project" send={d=>save('person',{event:event.id,person:val(d,'person')})}>
    <PersonSelect name="person" label="Team member" people={allowed}/></Form>:<p>No additional active team members to add.</p>}
   {people.filter(p=>p.id!==view.actor).length>0&&<Form label="Remove project access" send={d=>save('remove-person',{event:event.id,person:val(d,'person')})}>
    <PersonSelect name="person" label="Project member" people={people.filter(p=>p.id!==view.actor)}/>
    <p>Reassign any work before removal.</p></Form>}
  </details>}
  <section><h2>Coverage and checklist</h2>
   {tasks.length===0&&<p>No assignments have been added.</p>}
   <div className={styles.stack}>{tasks.map(task=><TaskCard key={task.id} task={task} view={view} event={event.id} people={people} save={save}/>)}</div>
   {manager&&<details className={styles.card}><summary>New assignment</summary><TaskForm save={save} event={event.id} people={people}/></details>}
  </section>
  <section className={styles.card}><h2>Pinned decisions</h2>
   {view.notes.filter(n=>n.kind==='decision').length===0&&<p>No decisions pinned yet.</p>}
   {view.notes.filter(n=>n.kind==='decision').map(n=><p key={n.id} className={styles.prose}><strong>{n.author_name}</strong>: {n.body}</p>)}
   {manager&&<Form label="Pin decision" send={d=>save('decision',{event:event.id,body:val(d,'body')})}>
    <label>Decision<textarea name="body" rows={2} maxLength={2000} required/></label></Form>}
  </section>
  <section className={styles.card}><h2>Project discussion</h2>
   <p>Only this project's participants can read or post here.</p>
   {view.notes.filter(n=>n.kind==='discussion').map(n=><article key={n.id} className={styles.note}>
    <strong>{n.author_name}</strong><time dateTime={n.created_at}>{pacificDisplay(n.created_at)}</time><p className={styles.prose}>{n.body}</p>
   </article>)}
   <Form label="Post update" send={d=>save('discussion',{event:event.id,body:val(d,'body')})}>
    <label>Update<textarea name="body" rows={3} maxLength={2000} required/></label>
   </Form>
  </section>
  </>}
 </main>;
}
