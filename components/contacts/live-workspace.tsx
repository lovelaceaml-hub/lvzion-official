'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {ContactCard,ContactRecord,ContactsList,ContactsStudies,ContactsToday,ListFilter,ActivityKind} from '../../lib/contacts/server-contract';
import {dueTag} from '../../lib/contacts/presentation';
import {lessonsLabel,phoneHref,progressLine,quietLabel,startedCourses} from '../../lib/contacts/ministry';
import {FrameControls} from '../app-frame';
import {useSwipeTabs} from '../../lib/use-swipe-tabs';
import {BookOpen,CalendarDays,ChevronRight,Clock3,MessageCircle,Phone,Plus,Search,UsersRound} from '../home-icons';
import {ConfirmSheet,Empty,Heading,Section,Stat,StatusTag,When,initialsOf,plural} from './bits';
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
type Form={kind:'create'}|{kind:'edit'}|{kind:'log';activity?:ActivityKind}|{kind:'schedule';reschedule?:string}|{kind:'share'};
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
 if(c.archived)return 'Archived';
 if(c.doNotContact)return 'Do not contact';
 const parts=[c.lifecycle==='paused'?'Paused':c.lifecycle==='closed'?'Closed':'Quiet '+quietLabel(c.quietDays).toLowerCase(),progressLine(c.progress)];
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
 const paneHeading=useRef<HTMLHeadingElement>(null),first=useRef(true);
 useEffect(()=>{calledRef.current=called;},[called]);
 useEffect(()=>{viewRef.current=view;},[view]);

 const abortAll=useCallback(()=>{epoch.current++;for(const r of requests.current)r.abort();requests.current.clear();},[]);
 /** Private data never stays on screen while the page is hidden (another app, the lock screen). */
 const clearPrivate=useCallback(()=>{abortAll();setList(null);setToday(null);setStudies(null);setRecord(null);setForm(null);setDuplicates(null);setConfirm(null);pending.current=null;setBusy(false);},[abortAll]);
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
  const version=epoch.current;
  try{const value=await send<ContactsList>('list',{query:q.trim()||null,filter:f});if(epoch.current===version)setList(value);}
  catch(e){if(epoch.current===version)failure(e);}
 },[send,failure]);
 const loadToday=useCallback(async()=>{
  const version=epoch.current;
  try{const value=await send<ContactsToday>('today',{});if(epoch.current===version)setToday(value);}
  catch(e){if(epoch.current===version)failure(e);}
 },[send,failure]);
 const openRecord=useCallback(async(id:string,keep=false)=>{
  const version=epoch.current,turn=++recordTurn.current;if(!keep){setNotice('');setForm(null);setDuplicates(null);}setError('');
  // Only the latest person opened may fill the pane: a slower earlier answer is dropped.
  try{const value=await send<ContactRecord>('record',{id});if(epoch.current===version&&recordTurn.current===turn)setRecord(value);}
  catch(e){if(epoch.current===version&&recordTurn.current===turn)failure(e);}
 },[send,failure]);
 /** Everything on screen, read fresh. The list is read first: it says who the member is. */
 const loadAll=useCallback(async()=>{
  setLoading(true);setError('');
  await loadList(query,filter);
  await loadToday();
  if(viewRef.current==='studies'){const v=epoch.current;try{const value=await send<ContactsStudies>('studies',{});if(epoch.current===v)setStudies(value);}catch(e){if(epoch.current===v)failure(e);}}
  setLoading(false);
  const back=calledRef.current;if(back)void openRecord(back.id,true);
  // Opened from My Week: that person's page, or the study log for them.
  const handed=takeHandOff();
  if(handed){await openRecord(handed.id);if(handed.log)setForm({kind:'log',activity:'study'});}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[loadList,loadToday,openRecord]);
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
  const timer=setTimeout(()=>void loadList(query,filter),250);
  return()=>clearTimeout(timer);
 },[query,filter,loadList]);
 useEffect(()=>{if(record||form){paneHeading.current?.focus({preventScroll:true});if(window.matchMedia('(max-width: 639px)').matches||document.documentElement.dataset.lvzBeside)window.scrollTo({top:0});}},[record?.id,form?.kind]);

 async function more(){
  if(!list?.more||busy)return;const last=list.contacts[list.contacts.length-1];const version=epoch.current;
  try{const value=await send<ContactsList>('list',{query:query.trim()||null,filter,after:{name:last.name,id:last.id}});
   if(epoch.current!==version)return;
   if(value.memberId!==list.memberId){clearPrivate();return;}
   setList({...value,contacts:[...list.contacts,...value.contacts.filter(c=>!list.contacts.some(o=>o.id===c.id))]});}
  catch(e){if(epoch.current===version)failure(e);}
 }
 async function showStudies(){
  setView('studies');closePane();const version=epoch.current;
  try{const value=await send<ContactsStudies>('studies',{});if(epoch.current===version)setStudies(value);}catch(e){if(epoch.current===version)failure(e);}
 }
 function closePane(){setRecord(null);setForm(null);setDuplicates(null);setNotice('');pending.current=null;}
 function selectTab(next:View){if(next==='studies'){void showStudies();return;}setView(next);closePane();}
 function showFilter(next:ListFilter){setFilter(next);setView('people');closePane();}

 /** One change. An unchanged retry reuses its request ID, so an uncertain save is never applied twice. */
 async function change(operation:string,data:Record<string,string>={},target:ContactRecord|null=record,then?:'log'):Promise<boolean>{
  if(submitting.current)return false;submitting.current=true;const version=epoch.current;setBusy(true);setError('');setNotice('');
  const id=target?.id??pending.current?.id??crypto.randomUUID(),stamp=target?.version??0;
  const same=pending.current&&pending.current.operation===operation&&pending.current.id===(target?.id??pending.current.id)&&pending.current.version===stamp&&JSON.stringify(pending.current.data)===JSON.stringify(data);
  if(!same)pending.current={id,version:stamp,requestId:crypto.randomUUID(),operation,data};
  const packet=pending.current!;
  try{
   const receipt=await send<{id:string;version:number}>('command',packet);
   if(epoch.current!==version)return false;
   pending.current=null;setForm(null);setNotice(operation==='log'?'Logged.':operation==='share'?'Shared.':'Saved.');
   if(calledRef.current?.id===receipt.id&&operation==='log')setCalled(null);
   await openRecord(receipt.id,true);
   if(then==='log')setForm({kind:'log'});
   void loadList(query,filter);void loadToday();
   return true;
  }catch(e){
   if(epoch.current!==version)return false;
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
 async function showDuplicates(){if(!record)return;try{setDuplicates(await send<{id:string;name:string}[]>('duplicates',{id:record.id}));}catch(e){failure(e);}}
 const swipe=useSwipeTabs(tabs,view==='today'||view==='people'?view:'today',selectTab);

 const memberId=list?.memberId??'';
 const paneOpen=Boolean(list&&(record||form));
 const add=list?.canCreate?<button type="button" className="ui-button ct-add" disabled={busy} onClick={()=>{setRecord(null);setNotice('');setError('');setForm({kind:'create'});}}><Plus size={20}/>Add contact</button>:null;
 const logAny=list&&list.contacts.length>0?<button type="button" className="ui-button ct-add" disabled={busy} onClick={()=>{setRecord(null);setNotice('');setError('');setForm({kind:'log'});}}><Plus size={20}/>Log something</button>:add;
 const callLinks=(c:{id:string;phone:string|null})=>{const tel=phoneHref('tel',c.phone),sms=phoneHref('sms',c.phone);return <span className="ct-row-actions">
  {tel&&<a className="ui-button ui-button-quiet ct-icon-button" href={tel} aria-label="Call" onClick={()=>setCalled({id:c.id,kind:'call'})}><Phone size={18}/></a>}
  {sms&&<a className="ui-button ui-button-quiet ct-icon-button" href={sms} aria-label="Text" onClick={()=>setCalled({id:c.id,kind:'text'})}><MessageCircle size={18}/></a>}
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
      <div className="ui-stats ct-stats ct-stats-3" role="group" aria-label="Your last 7 days">
       <Stat label="Studies" value={today?.week.studies??'·'} note="7 days"/>
       <Stat label="Calls" value={today?.week.reachOuts??'·'} note="And texts"/>
       <Stat label="Open" value={list.counts.open} note="People" onClick={()=>showFilter('open')}/>
      </div>
      <Section title="Next steps" note={today?.next.length?plural(today.next.length,'planned','planned'):undefined}>
       <div className="ui-glass ct-card">{today&&today.next.length?<ul className="ui-list">{today.next.map(n=>{const tag=dueTag(n.due);const lessons=n.course&&n.lessons?lessonsLabel(n.lessons.map(lesson=>({course:n.course!,lesson}))):'';return <li key={n.id}>
        <button type="button" className="ui-row ct-contact" aria-current={record?.id===n.contactId?'true':undefined} onClick={()=>void openRecord(n.contactId)}>
         <span className="ui-icon-box" aria-hidden="true">{n.kind==='study'?<BookOpen size={22}/>:<CalendarDays size={22}/>}</span>
         <span className="ui-row-body"><strong>{n.name}</strong><small>{tag&&<span className="ct-due" data-tone={tag==='Overdue'?'warning':undefined}>{tag} · </span>}{n.action}{lessons?' · '+lessons:''} · <When at={n.due}/></small></span>
         <ChevronRight size={18}/>
        </button></li>;})}</ul>
        :<Empty icon={<CalendarDays/>} title="Nothing planned in the next two weeks">Plan a study or follow-up from a person's page.</Empty>}</div>
      </Section>
      <Section title={`Quiet ${today?.quietSetting??7}+ days`} note={today?.quiet.length?plural(today.quiet.length,'person','people'):undefined}>
       <div className="ui-glass ct-card">{today&&today.quiet.length?<ul className="ui-list">{today.quiet.map(c=><li key={c.id} className="ct-row-wrap">
        <button type="button" className="ui-row ct-contact" aria-current={record?.id===c.id?'true':undefined} onClick={()=>void openRecord(c.id)}>
         <span className="ui-icon-box" aria-hidden="true">{initialsOf(c.name)}</span>
         <span className="ui-row-body"><strong>{c.name}</strong><small>{quietLabel(c.quietDays)} quiet{c.role==='shared'?' · shared by '+c.ownerName:''}</small></span>
        </button>{callLinks(c)}</li>)}</ul>
        :<Empty icon={<Clock3/>} title="Nobody is quiet">Everyone has been reached within {today?.quietSetting??7} days.</Empty>}</div>
      </Section>
      <p className="ct-legend">Quiet means nothing logged for that many days. Change the number in More, Quiet days reminder.</p>
      {logAny&&<div className="ui-primary-dock">{logAny}</div>}
     </>}

     {view==='people'&&<>
      <Heading eyebrow="Contacts" title="People"/>
      <label className="ui-search ct-search"><Search size={20}/><span className="ui-visually-hidden">Search people</span><input type="search" maxLength={120} autoComplete="off" value={query} placeholder="Search names or phone numbers" onChange={e=>setQuery(e.target.value)}/></label>
      <div className="ui-segmented ct-segments" role="group" aria-label="Show people">
       {segments.map(([value,label])=><button key={value} type="button" aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label} <span className="ct-seg-count">{list.counts[value]}</span></button>)}
      </div>
      {!segments.some(([v])=>v===filter)&&<p className="ct-filter-note">Showing {filterNames[filter]} only. <button type="button" className="ui-text-action" onClick={()=>setFilter('open')}>Show all open</button></p>}
      {list.contacts.length>0&&<div className="ui-glass ct-card"><ul className="ui-list">{list.contacts.map(c=><li key={c.id}>
       <button type="button" className="ui-row ct-contact" aria-current={record?.id===c.id?'true':undefined} onClick={()=>void openRecord(c.id)} disabled={busy}>
        <span className="ui-icon-box" aria-hidden="true">{initialsOf(c.name)}</span>
        <span className="ui-row-body"><strong>{c.name}</strong><small>{rowDetail(c)}</small></span>
        {(c.doNotContact||c.archived||c.lifecycle==='new')&&<StatusTag contact={c}/>}<ChevronRight size={18}/>
       </button></li>)}</ul></div>}
      {!list.contacts.length&&<div className="ui-glass ct-card">{list.counts.all
       ?<Empty icon={<Search/>} title="No one matches" action={add}>Change the search or the filter.</Empty>
       :<Empty icon={<UsersRound/>} title="No contacts yet" action={add}>People you add appear here with their next step.</Empty>}</div>}
      {add&&list.contacts.length>0&&<div className="ui-primary-dock">{add}</div>}
      {list.more&&<button type="button" className="ui-button ui-button-secondary ct-block" disabled={busy} onClick={()=>void more()}>Load next 100</button>}
      <div className="ui-stats ct-stats ct-stats-3 ct-overview" role="group" aria-label="By stage">
       {(['new','active','paused','closed','archived','dnc'] as const).map(f=><Stat key={f} label={filterNames[f]} value={list.counts[f]} pressed={filter===f} onClick={()=>setFilter(f)}/>)}
      </div>
      <p className="ct-legend">{plural(list.contacts.length,'person','people')} shown. Search covers all your contacts and contacts shared with you: names, or phone numbers when you type digits. Notes are never searched.</p>
     </>}

     {view==='studies'&&<>
      <Heading eyebrow="Contacts" title="Studies" lede="Studies and church visits in the last 30 days, and lesson progress."/>
      <Section title="Last 30 days">
       <div className="ui-glass ct-card">{studies&&studies.recent.length?<ul className="ui-list">{studies.recent.map(s=><li key={s.id}>
        <button type="button" className="ui-row ct-contact" onClick={()=>void openRecord(s.contactId)}>
         <span className="ui-icon-box" aria-hidden="true">{s.kind==='study'?<BookOpen size={22}/>:<UsersRound size={22}/>}</span>
         <span className="ui-row-body"><strong>{s.name}</strong><small>{s.kind==='church'?'Came to church':(lessonsLabel(s.lessons)||'Study')+(s.mode==='virtual'?' · online':'')} · <When at={s.at} dateOnly/> · {s.authorName}</small></span><ChevronRight size={18}/>
        </button></li>)}</ul>:<Empty icon={<BookOpen/>} title={studies?'No studies in the last 30 days':'Loading…'}>{studies?'Log a study from a person\'s page.':null}</Empty>}</div>
      </Section>
      <Section title="Progress">
       <div className="ui-glass ct-card">{studies&&studies.progress.length?studies.progress.map(p=><button key={p.contactId} type="button" className="ct-progress-row" onClick={()=>void openRecord(p.contactId)}>
        <strong>{p.name}{p.archived?' (archived)':''}</strong>
        {startedCourses(p.progress).map(c=><span key={c.key} className="ct-course"><span className="ct-course-head"><span>{c.short}</span><span>{c.done}/{c.total}</span></span><span className="ct-bar" aria-hidden="true"><span style={{width:`${Math.round(c.done/c.total*100)}%`}}/></span><small>{c.complete?'Complete':`Next ${c.short} ${c.next}`}</small></span>)}
       </button>):<Empty icon={<BookOpen/>} title="No lessons yet">Progress appears once a study is logged with its lessons.</Empty>}</div>
      </Section>
     </>}

     {view==='reminder'&&<>
      <Heading eyebrow="Contacts" title="Quiet days reminder"/>
      <QuietForm value={list.quietSetting} busy={busy} onSave={days=>void saveQuiet(days)}/>
     </>}
    </section>

    <section className="ct-record-pane" aria-label={form?formTitles[form.kind]:record?record.name:'Contact'}>
     {!record&&!form&&<div className="ct-pane-empty"><Empty icon={<UsersRound/>} title="Choose a person">Their next step, lessons and history open here.</Empty></div>}
     {record&&!form&&<RecordPane record={record} memberId={memberId} busy={busy} headingRef={paneHeading} justCalled={called?.id===record.id?called.kind:null}
      onBack={closePane} onForm={(kind,extra)=>{setError('');setNotice('');pending.current=null;setForm(kind==='log'?{kind,activity:extra?.kind}:kind==='schedule'?{kind,reschedule:extra?.reschedule}:{kind});}}
      onChange={(op,data,then)=>change(op,data??{},record,then)} onConfirm={setConfirm} onCalled={kind=>setCalled({id:record.id,kind})} onDismissCalled={()=>setCalled(null)}
      onDuplicates={()=>void showDuplicates()} duplicates={duplicates} onOpen={id=>void openRecord(id)}/>}
     {form&&<div className="ct-form">
      <button type="button" className="ui-button ui-button-quiet ct-back ct-back-always" onClick={()=>{setForm(null);pending.current=null;}}>Cancel</button>
      <Heading level={2} headingRef={paneHeading} eyebrow={record?.name??'Contacts'} title={formTitles[form.kind]}/>
      {(form.kind==='create'||form.kind==='edit')&&<DetailsForm record={form.kind==='edit'?record:null} busy={busy} error={setError} onCancel={()=>setForm(null)} onSubmit={(op,data)=>void change(op,data,op==='create'?null:record)}/>}
      {form.kind==='log'&&<LogForm key={record?.id??'none'} record={record} people={list.contacts} initialKind={form.activity} busy={busy} error={setError} onCancel={()=>setForm(null)} onPick={id=>void openRecord(id,true)} onSubmit={(op,data)=>void change(op,data,record)}/>}
      {form.kind==='schedule'&&record&&<ScheduleForm record={record} memberId={memberId} reschedule={form.reschedule?{id:form.reschedule}:undefined} busy={busy} error={setError} onCancel={()=>setForm(null)} onSubmit={(op,data)=>void change(op,data,record)}/>}
      {form.kind==='share'&&record&&<ShareForm record={record} busy={busy} find={findPeople} onCancel={()=>setForm(null)}
       onShare={p=>setConfirm({title:`Share with ${p.name}?`,message:`${p.name} will see the phone number, notes and everything logged for ${record.name}, and can log calls and studies. You can remove them at any time.`,action:'Share',run:()=>void change('share',{target:p.id},record).then(()=>setForm({kind:'share'}))})}
       onRemove={s=>setConfirm({title:`Remove ${s.name}?`,message:`${s.name} stops seeing ${record.name} at once, and any next step assigned to them is cancelled.`,action:'Remove',danger:true,run:()=>void change('revoke',{target:s.member},record).then(()=>setForm({kind:'share'}))})}/>}
     </div>}
    </section>
   </div>}
  </main>
  <ConfirmSheet confirm={confirm} onClose={()=>setConfirm(null)}/>
 </div>;
}
