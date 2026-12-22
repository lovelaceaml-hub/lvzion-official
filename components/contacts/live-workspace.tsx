'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {ContactCard,ContactRecord,ContactsList,ContactsStudies,ContactsToday,ListFilter,ActivityKind,FollowUp} from '../../lib/contacts/server-contract';
import {dueTag} from '../../lib/contacts/presentation';
import {lessonsLabel,phoneHref,progressLine,quietLabel,startedCourses} from '../../lib/contacts/ministry';
import {FrameControls} from '../app-frame';
import {useSwipeTabs} from '../../lib/use-swipe-tabs';
import {BookOpen,CalendarDays,ChevronRight,MessageCircle,Phone,Plus,Search,UsersRound} from '../home-icons';
import {ConfirmSheet,Empty,Heading,Section,StatusTag,When,initialsOf,plural} from './bits';
import type {Confirm} from './bits';
import {DetailsForm,LogForm,QuietForm,ScheduleForm,ShareForm} from './forms';
import RecordPane from './record-pane';
import './contacts.css';
import {signInTo} from '../../lib/sign-in-return';
import {takeHandOff} from '../../lib/contacts/hand-off';

// Contacts (one app plan, Contacts tab, December 18, 2026): Today, People and Studies, the contact record with Call,
// Text and Log, planned studies, courses, quiet days and sharing with chosen members. Every read and change goes
// through /api/contacts with the member's own session; the database decides what each member may see.

type View='today'|'people'|'studies'|'reminder';
type Form={kind:'create'}|{kind:'edit'}|{kind:'log';activity?:ActivityKind;study?:FollowUp}|{kind:'schedule';reschedule?:string}|{kind:'share'};
type Packet={id:string;version:number;requestId:string;operation:string;data:Record<string,string>};
class RequestFailure extends Error {status:number;constructor(status:number){super(status===401?'Please sign in again.':status===403?'This contact or action is no longer available to you.':status===409?'This contact changed. It has been reloaded; review it and try again.':status===400?'Review what you entered and try again.':'The save result is uncertain. Try the same change again: it will not be saved twice.');this.status=status;}}
const isAbort=(e:unknown)=>e instanceof DOMException&&e.name==='AbortError';
const tabs:readonly View[]=['today','people'];
const segments:readonly [ListFilter,string][]=[['open','Open'],['quiet','Quiet'],['shared','Shared'],['all','All']];
const filterNames:Record<ListFilter,string>={open:'Open',new:'New',active:'Active',paused:'Paused',closed:'Closed',archived:'Archived',all:'All',shared:'Shared with me',quiet:'Quiet',dnc:'Do not contact'};
const formTitles={create:'Add contact',edit:'Edit details',log:'Log something',schedule:'Plan a next step',share:'Share'};
/** Remembered only in memory while the phone app is open: the contact id and call or text, never a name or number. */
type Called={id:string;kind:'call'|'text'};

function rowDetail(c:ContactCard){
 if(c.archived||c.doNotContact)return null;
 const parts=[c.lifecycle==='paused'?'Paused':c.lifecycle==='closed'?'Closed':quietLabel(c.quietDays)+' quiet',progressLine(c.progress)];
 if(c.role==='shared')parts.push('Shared by '+c.ownerName);else if(c.sharedCount)parts.push('Shared with '+plural(c.sharedCount,'person','people'));
 return parts.join(' · ');
}

export default function ContactsLiveWorkspace(){
 const [view,setView]=useState<View>('today');
 const [list,setList]=useState<ContactsList|null>(null),[today,setToday]=useState<ContactsToday|null>(null),[studies,setStudies]=useState<ContactsStudies|null>(null);
 const [record,setRecord]=useState<ContactRecord|null>(null),[form,setForm]=useState<Form|null>(null);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<ListFilter>('open');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[status,setStatus]=useState(0),[notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState<Confirm|null>(null),[duplicates,setDuplicates]=useState<{id:string;name:string}[]|null>(null);
 const [called,setCalled]=useState<Called|null>(null);
 const requests=useRef(new Set<AbortController>()),epoch=useRef(0),pending=useRef<Packet|null>(null),submitting=useRef(false),calledRef=useRef<Called|null>(null),recordTurn=useRef(0),viewRef=useRef<View>('today');
 const listTurn=useRef(0),todayTurn=useRef(0),studiesTurn=useRef(0),search=useRef({query:'',filter:'open' as ListFilter});
 const callReturn=useRef<string|null>(null),opener=useRef<HTMLElement|null>(null);
 const pane=useRef<HTMLElement>(null),paneHeading=useRef<HTMLHeadingElement>(null),first=useRef(true);
 useEffect(()=>{calledRef.current=called;},[called]);

 const abortAll=useCallback(()=>{epoch.current++;for(const r of requests.current)r.abort();requests.current.clear();},[]);
 /** Private data never stays on screen while the page is hidden (another app, the lock screen). */
 const clearPrivate=useCallback(()=>{abortAll();setList(null);setToday(null);setStudies(null);setRecord(null);setForm(null);setDuplicates(null);setConfirm(null);pending.current=null;setBusy(false);setLoading(false);},[abortAll]);
 const send=useCallback(async<T,>(endpoint:string,body:unknown):Promise<T>=>{
  const abort=new AbortController();requests.current.add(abort);
  try{
   const response=await fetch('/api/contacts/'+endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:abort.signal});
   if(!response.ok)throw new RequestFailure(response.status);
   return await response.json() as T;
  }finally{requests.current.delete(abort);}
 },[]);
 const failure=useCallback((e:unknown)=>{
  if(isAbort(e))return;
  if(e instanceof RequestFailure&&(e.status===401||e.status===403)&&!submitting.current)clearPrivate();
  setStatus(e instanceof RequestFailure?e.status:0);
  setError(e instanceof RequestFailure?e.message:'Contacts is unavailable right now. Try again in a moment.');
 },[clearPrivate]);

 const loadList=useCallback(async(q:string,f:ListFilter)=>{
  const version=epoch.current,turn=++listTurn.current;
  try{const value=await send<ContactsList>('list',{query:q.trim()||null,filter:f});if(epoch.current===version&&listTurn.current===turn)setList(value);}
  catch(e){if(epoch.current===version&&listTurn.current===turn)failure(e);}
 },[send,failure]);
 const loadToday=useCallback(async()=>{
  const version=epoch.current,turn=++todayTurn.current;
  try{const value=await send<ContactsToday>('today',{});if(epoch.current===version&&todayTurn.current===turn)setToday(value);}
  catch(e){if(epoch.current===version&&todayTurn.current===turn)failure(e);}
 },[send,failure]);
 const openRecord=useCallback(async(id:string,keep=false)=>{
  const version=epoch.current,turn=++recordTurn.current;if(!keep){callReturn.current=null;opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setNotice('');setForm(null);setDuplicates(null);setConfirm(null);pending.current=null;}setError('');
  // Only the latest person opened may fill the pane: a slower earlier answer is dropped.
  try{const value=await send<ContactRecord>('record',{id});if(epoch.current===version&&recordTurn.current===turn){setRecord(value);return value;}}
  catch(e){if(epoch.current===version&&recordTurn.current===turn)failure(e);}
 },[send,failure]);
 const loadStudies=useCallback(async()=>{
  const version=epoch.current,turn=++studiesTurn.current;
  try{const value=await send<ContactsStudies>('studies',{});if(epoch.current===version&&studiesTurn.current===turn)setStudies(value);}
  catch(e){if(epoch.current===version&&studiesTurn.current===turn)failure(e);}
 },[send,failure]);
 /** Read again after returning to Contacts. Never continue a reload that was cancelled while hidden. */
 const loadAll=useCallback(async()=>{
  const version=epoch.current,turn=recordTurn.current;
  setLoading(true);setError('');
  await loadList(search.current.query,search.current.filter);
  if(epoch.current!==version)return;
  await Promise.all([loadToday(),viewRef.current==='studies'?loadStudies():null]);
  if(epoch.current!==version)return;
  setLoading(false);
  if(recordTurn.current!==turn)return;
  // My Week only opens a log after the requested contact is authorized and loaded.
  const handed=takeHandOff();
  if(handed){
   const value=await openRecord(handed.id);
   if(value&&handed.log&&!value.archived&&!value.doNotContact)setForm({kind:'log',activity:'study'});
  }else if(callReturn.current){
   const back=callReturn.current;
   callReturn.current=null;
   void openRecord(back,true);
  }
 },[loadList,loadToday,loadStudies,openRecord]);
 useEffect(()=>{
  void loadAll();
  const visibility=()=>{if(document.hidden)clearPrivate();else void loadAll();};
  const online=()=>{if(!document.hidden)void loadAll();};
  document.addEventListener('visibilitychange',visibility);window.addEventListener('online',online);
  return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',online);abortAll();};
 },[loadAll,clearPrivate,abortAll]);
 // Server search: a short pause after typing, then one read.
 useEffect(()=>{
  if(first.current){first.current=false;return;}
  const timer=setTimeout(()=>{if(!document.hidden)void loadList(query,filter);},250);
  return()=>clearTimeout(timer);
 },[query,filter,loadList]);
 useEffect(()=>{
  if(!record&&!form)return;
  // The right pane stays mounted when selecting another contact or opening its form.
  if(pane.current)pane.current.scrollTop=0;
  paneHeading.current?.focus({preventScroll:true});
  if(window.matchMedia('(max-width: 639px)').matches||document.documentElement.hasAttribute('data-lvz-beside'))window.scrollTo({top:0});
 },[record?.id,form?.kind]);

 async function more(){
  if(!list?.more||busy)return;const last=list.contacts[list.contacts.length-1];const version=epoch.current,turn=++listTurn.current;
  try{const value=await send<ContactsList>('list',{query:query.trim()||null,filter,after:{name:last.name,id:last.id}});
   if(epoch.current!==version||turn!==listTurn.current)return;
   if(value.memberId!==list.memberId){clearPrivate();return;}
   setList({...value,contacts:[...list.contacts,...value.contacts.filter(c=>!list.contacts.some(o=>o.id===c.id))]});}
  catch(e){if(epoch.current===version&&turn===listTurn.current)failure(e);}
 }
 function setSearch(q:string,f:ListFilter){
  if(q===search.current.query&&f===search.current.filter)return;
  search.current={query:q,filter:f};listTurn.current++;
  setQuery(q);setFilter(f);
 }
 function closePane(restoreFocus=false){
  recordTurn.current++;callReturn.current=null;setRecord(null);setForm(null);setDuplicates(null);setConfirm(null);setNotice('');pending.current=null;
  const trigger=opener.current;opener.current=null;
  if(restoreFocus)requestAnimationFrame(()=>trigger?.focus());
 }
 function selectTab(next:View){
  viewRef.current=next;setView(next);closePane();
  if(next==='studies')void loadStudies();
 }
 function showFilter(next:ListFilter){setSearch(query,next);selectTab('people');}
 function markCalled(id:string,kind:Called['kind']){
  callReturn.current=id;
  setCalled({id,kind});
 }
 function dismissCalled(){callReturn.current=null;setCalled(null);}

 /** One change. An unchanged retry reuses its request ID, so an uncertain save is never applied twice. */
 async function change(operation:string,data:Record<string,string>={},target:ContactRecord|null=record,study?:FollowUp):Promise<boolean>{
  if(submitting.current)return false;submitting.current=true;const version=epoch.current,turn=recordTurn.current;setBusy(true);setError('');setNotice('');
  const id=target?.id??pending.current?.id??crypto.randomUUID(),stamp=target?.version??0;
  const same=pending.current&&pending.current.operation===operation&&pending.current.id===(target?.id??pending.current.id)&&pending.current.version===stamp&&JSON.stringify(pending.current.data)===JSON.stringify(data);
  if(!same)pending.current={id,version:stamp,requestId:crypto.randomUUID(),operation,data};
  const packet=pending.current!;
  try{
   const receipt=await send<{id:string;version:number}>('command',packet);
   if(epoch.current!==version)return false;
   void loadList(search.current.query,search.current.filter);
   void loadToday();
   if(viewRef.current==='studies')void loadStudies();
   if(turn!==recordTurn.current)return false;
   pending.current=null;if(operation!=='share'&&operation!=='revoke')setForm(null);setNotice(operation==='log'?'Logged.':operation==='share'?'Shared.':'Saved.');
   if(calledRef.current?.id===receipt.id&&operation==='log')dismissCalled();
   const saved=await openRecord(receipt.id,true);
   if(saved&&study)setForm({kind:'log',activity:'study',study});
   return true;
  }catch(e){
   if(epoch.current!==version||turn!==recordTurn.current)return false;
   failure(e);
   if(e instanceof RequestFailure&&e.status===409&&target){pending.current=null;void openRecord(target.id,true);}
   return false;
  }finally{submitting.current=false;if(epoch.current===version)setBusy(false);}
 }
 const findPeople=useCallback((q:string)=>send<{id:string;name:string}[]>('people',{query:q}),[send]);
 async function saveQuiet(days:number){
  setBusy(true);setError('');
  try{await send('settings',{quietDays:days});setNotice('Saved.');await loadToday();void loadList(query,filter);}catch(e){failure(e);}finally{setBusy(false);}
 }
 async function showDuplicates(){
  if(!record)return;
  const version=epoch.current,turn=recordTurn.current;
  try{
   const matches=await send<{id:string;name:string}[]>('duplicates',{id:record.id});
   if(epoch.current===version&&turn===recordTurn.current)setDuplicates(matches);
  }catch(e){if(epoch.current===version&&turn===recordTurn.current)failure(e);}
 }
 const swipe=useSwipeTabs(tabs,view==='today'||view==='people'?view:'today',selectTab);

 const memberId=list?.memberId??'';
 const paneOpen=Boolean(list&&(record||form));
 const add=list?.canCreate?<button type="button" className="ui-button ct-add" disabled={busy} onClick={()=>{closePane();setError('');setForm({kind:'create'});}}><Plus size={20}/>Add contact</button>:null;
 const logAny=list&&list.contacts.length>0?<button type="button" className="ui-button ct-add" disabled={busy} onClick={()=>{closePane();setError('');setForm({kind:'log'});}}><Plus size={20}/>Log something</button>:add;
 const callLinks=(c:{id:string;name:string;phone:string|null})=>{const tel=phoneHref('tel',c.phone),sms=phoneHref('sms',c.phone);return <span className="ct-row-actions">
  {tel&&<a className="ui-button ui-button-quiet ct-icon-button" href={tel} aria-label={`Call ${c.name}`} onClick={()=>markCalled(c.id,'call')}><Phone size={18}/></a>}
  {sms&&<a className="ui-button ui-button-quiet ct-icon-button" href={sms} aria-label={`Text ${c.name}`} onClick={()=>markCalled(c.id,'text')}><MessageCircle size={18}/></a>}
 </span>;};

 return <div className="ui-page ct-page">
  <FrameControls left={{label:'Today',icon:'calendar',onClick:()=>selectTab('today'),active:view==='today'&&!paneOpen,disabled:!list}} right={{label:'People',icon:'people',onClick:()=>selectTab('people'),active:view==='people'&&!paneOpen,disabled:!list}}
   more={[{label:'Studies',icon:'clipboard',onClick:()=>selectTab('studies'),disabled:!list},{label:'Quiet days reminder',icon:'clock',onClick:()=>selectTab('reminder'),disabled:!list},{label:'Reload',icon:'clock',onClick:()=>void loadAll(),disabled:busy}]}/>
  <main className="ui-main ct-main">
   {error&&<div className="ui-notice ct-notice" data-tone="danger" role="alert"><p>{!list&&status===403?'Contacts is not available for your account.':error}</p><div className="ct-notice-actions"><button type="button" className="ui-button ui-button-secondary" onClick={()=>{pending.current=null;void loadAll();}} disabled={busy}>Reload</button>{!list&&status===401&&<a className="ui-link" href={signInTo('contacts')}>Sign in</a>}</div></div>}
   {notice&&<p className="ui-notice" data-tone="success" role="status">{notice}</p>}
   {loading&&!list&&<p className="ct-loading" role="status">Loading your contacts…</p>}
   {!list&&!loading&&!error&&<><Heading eyebrow="Contacts" title="Sign in to use Contacts"/><Empty icon={<UsersRound/>} title="Your contacts are private to you.">Only people you choose to share a contact with can see it.</Empty></>}

   {list&&<div className="ct-layout" data-pane={paneOpen?'open':'closed'}>
    <section className="ct-list-pane" aria-label="Contacts" {...swipe}>
     {view==='today'&&<>
      <Heading eyebrow={new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',weekday:'long',month:'long',day:'numeric'}).format(new Date())} title="Today"/>
      <div className="ct-today-summary">
       {today&&<p>Last 7 days · {plural(today.week.studies,'study','studies')} · {today.week.reachOuts} calls and texts</p>}
       <button type="button" className="ui-button ui-button-quiet" onClick={()=>showFilter('open')}>Open people <span>{list.counts.open}</span></button>
      </div>
      {!today&&!error&&<p className="ct-loading" role="status">Loading agenda…</p>}
      {today&&today.next.length===0&&today.quiet.length===0&&<p className="ct-empty">No next steps or quiet contacts.</p>}
      {today&&today.next.length>0&&<Section title="Next steps">
       <div className="ct-card"><ul className="ui-list">{today.next.map(n=>{const tag=dueTag(n.due);const lessons=n.course&&n.lessons?lessonsLabel(n.lessons.map(lesson=>({course:n.course!,lesson}))):'';return <li key={n.id}>
        <button type="button" className="ui-row ct-contact" aria-current={record?.id===n.contactId?'true':undefined} onClick={()=>void openRecord(n.contactId)}>
         <span className="ui-icon-box" aria-hidden="true">{n.kind==='study'?<BookOpen size={22}/>:<CalendarDays size={22}/>}</span>
         <span className="ui-row-body"><strong>{n.name}</strong><small>{tag&&<span className="ct-due" data-tone={tag==='Overdue'?'warning':undefined}>{tag} · </span>}{n.action}{lessons?' · '+lessons:''} · <When at={n.due}/></small></span>
         <ChevronRight size={18}/>
        </button></li>;})}</ul></div>
      </Section>}
      {today&&today.quiet.length>0&&<Section title={`Quiet ${today.quietSetting}+ days`}>
       <div className="ct-card"><ul className="ui-list">{today.quiet.map(c=><li key={c.id} className="ct-row-wrap">
        <button type="button" className="ui-row ct-contact" aria-current={record?.id===c.id?'true':undefined} onClick={()=>void openRecord(c.id)}>
         <span className="ui-icon-box" aria-hidden="true">{initialsOf(c.name)}</span>
         <span className="ui-row-body"><strong>{c.name}</strong><small>{quietLabel(c.quietDays)} quiet{c.role==='shared'?' · shared by '+c.ownerName:''}</small></span>
        </button>{callLinks(c)}</li>)}</ul></div>
      </Section>}
      {logAny&&<div className="ui-primary-dock">{logAny}</div>}
     </>}

     {view==='people'&&<>
      <Heading title="People"/>
      <label className="ui-search ct-search"><Search size={20}/><span className="ui-visually-hidden">Search people</span><input type="search" maxLength={120} autoComplete="off" value={query} placeholder="Search names or phone numbers" onChange={e=>setSearch(e.target.value,filter)}/></label>
      <div className="ui-segmented ct-segments" role="group" aria-label="Show people">
       {segments.map(([value,label])=><button key={value} type="button" aria-pressed={filter===value} onClick={()=>setSearch(query,value)}>{label} <span className="ct-seg-count">{list.counts[value]}</span></button>)}
      </div>
      {!segments.some(([v])=>v===filter)&&<p className="ct-filter-note">Showing {filterNames[filter]} only. <button type="button" className="ui-text-action" onClick={()=>setSearch(query,'open')}>Show all open</button></p>}
      {list.contacts.length>0&&<div className="ct-card"><ul className="ui-list">{list.contacts.map(c=>{const detail=rowDetail(c);return <li key={c.id}>
       <button type="button" className="ui-row ct-contact" aria-current={record?.id===c.id?'true':undefined} onClick={()=>void openRecord(c.id)} disabled={busy}>
        <span className="ui-icon-box" aria-hidden="true">{initialsOf(c.name)}</span>
        <span className="ui-row-body"><strong>{c.name}</strong>{detail&&<small>{detail}</small>}</span>
        {(c.doNotContact||c.archived||c.lifecycle==='new')&&<StatusTag contact={c}/>}<ChevronRight size={18}/>
       </button></li>;})}</ul></div>}
      {!list.contacts.length&&<div className="ct-card"><Empty title={list.counts.all?'No one matches':'No contacts yet'} action={add}>{list.counts.all?'Change the search or the filter.':'People you add appear here with their next step.'}</Empty></div>}
      {add&&list.contacts.length>0&&<div className="ui-primary-dock">{add}</div>}
      {list.more&&<button type="button" className="ui-button ui-button-secondary ct-block" disabled={busy} onClick={()=>void more()}>Load next 100</button>}
      <div className="ct-overview" role="group" aria-label="By stage">
       {(['new','active','paused','closed','archived','dnc'] as const).map(f=><button key={f} type="button" className="ui-button ui-button-quiet" aria-pressed={filter===f} onClick={()=>setSearch(query,f)}>{filterNames[f]} <span>{list.counts[f]}</span></button>)}
      </div>
     </>}

     {view==='studies'&&<>
      <Heading eyebrow="Contacts" title="Studies"/>
      {!studies&&!error&&<p className="ct-loading" role="status">Loading studies…</p>}
      {studies&&<>
      <Section title="Last 30 days">
       <div className="ct-card">{studies.recent.length?<ul className="ui-list">{studies.recent.map(s=><li key={s.id}>
        <button type="button" className="ui-row ct-contact" onClick={()=>void openRecord(s.contactId)}>
         <span className="ui-icon-box" aria-hidden="true">{s.kind==='study'?<BookOpen size={22}/>:<UsersRound size={22}/>}</span>
         <span className="ui-row-body"><strong>{s.name}</strong><small>{s.kind==='church'?'Came to church':(lessonsLabel(s.lessons)||'Study')+(s.mode==='virtual'?' · online':'')} · <When at={s.at} dateOnly/> · {s.authorName}</small></span><ChevronRight size={18}/>
        </button></li>)}</ul>:<p className="ct-empty">No studies or visits in the last 30 days</p>}</div>
      </Section>
      {studies.progress.length>0&&<Section title="Progress">
       <div className="ct-card">{studies.progress.map(p=><button key={p.contactId} type="button" className="ct-progress-row" onClick={()=>void openRecord(p.contactId)}>
        <strong>{p.name}{p.archived?' (archived)':''}</strong>
        {startedCourses(p.progress).map(c=><span key={c.key} className="ct-course"><span className="ct-course-head"><span>{c.short}</span><span>{c.done}/{c.total}</span></span><span className="ct-bar" aria-hidden="true"><span style={{width:`${Math.round(c.done/c.total*100)}%`}}/></span><small>{c.complete?'Complete':`Next ${c.short} ${c.next}`}</small></span>)}
       </button>)}</div>
      </Section>}
      </>}
     </>}

     {view==='reminder'&&<>
      <Heading eyebrow="Contacts" title="Quiet days reminder"/>
      <QuietForm value={list.quietSetting} busy={busy} onSave={days=>void saveQuiet(days)}/>
     </>}
    </section>

    <section ref={pane} className="ct-record-pane" aria-label={form?formTitles[form.kind]:record?record.name:'Contact'}>
     {!record&&!form&&<div className="ct-pane-empty"><p className="ct-empty">Choose a person</p></div>}
     {record&&!form&&<RecordPane key={record.id} record={record} memberId={memberId} busy={busy} headingRef={paneHeading} justCalled={called?.id===record.id?called.kind:null}
      onBack={()=>closePane(true)} onForm={(kind,extra)=>{setError('');setNotice('');pending.current=null;setForm(kind==='log'?{kind,activity:extra?.kind}:kind==='schedule'?{kind,reschedule:extra?.reschedule}:{kind});}}
      onChange={(op,data,study)=>change(op,data??{},record,study)} onConfirm={setConfirm} onCalled={kind=>markCalled(record.id,kind)} onDismissCalled={dismissCalled}
      onDuplicates={()=>void showDuplicates()} duplicates={duplicates} onOpen={id=>void openRecord(id)}/>}
     {form&&<div className="ct-form">
      <Heading level={2} headingRef={paneHeading} eyebrow={record?.name??'Contacts'} title={formTitles[form.kind]}/>
      {(form.kind==='create'||form.kind==='edit')&&<DetailsForm record={form.kind==='edit'?record:null} busy={busy} error={setError} onCancel={()=>{setForm(null);pending.current=null;}} onSubmit={(op,data)=>void change(op,data,op==='create'?null:record)}/>}
      {form.kind==='log'&&<LogForm key={record?.id??'none'} record={record} people={list.contacts} initialKind={form.activity} study={form.study} busy={busy} error={setError} onCancel={()=>{setForm(null);pending.current=null;}} onPick={id=>void openRecord(id,true)} onSubmit={(op,data)=>void change(op,data,record)}/>}
      {form.kind==='schedule'&&record&&<ScheduleForm record={record} memberId={memberId} reschedule={form.reschedule?{id:form.reschedule}:undefined} busy={busy} error={setError} onCancel={()=>{setForm(null);pending.current=null;}} onSubmit={(op,data)=>void change(op,data,record)}/>}
      {form.kind==='share'&&record&&<ShareForm record={record} busy={busy} find={findPeople} onCancel={()=>{setForm(null);pending.current=null;}}
       onShare={p=>setConfirm({title:`Share with ${p.name}?`,message:`${p.name} will see the phone number, notes and everything logged for ${record.name}, and can log calls and studies. You can remove them at any time.`,action:'Share',run:()=>void change('share',{target:p.id},record)})}
       onRemove={s=>setConfirm({title:`Remove ${s.name}?`,message:`${s.name} stops seeing ${record.name} at once, and any next step assigned to them is cancelled.`,action:'Remove',danger:true,run:()=>void change('revoke',{target:s.member},record)})}/>}
     </div>}
    </section>
   </div>}
  </main>
  <ConfirmSheet confirm={confirm} onClose={()=>setConfirm(null)}/>
 </div>;
}
