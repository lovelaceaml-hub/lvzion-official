'use client';
/**
 * Worship Duty in the shared Liquid Opal material (Atlas worship-calendar,
 * worship-duties, worship-service, worship-presider, worship-manage). Every
 * service, assignment and song comes from the authorized workspace; empty is valid.
 */
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {allDepartments,departmentOf,dutyLabel as title,hasChoir,hasThanks} from '../../lib/worship-duty/domain';
import type {Duty} from '../../lib/worship-duty/domain';
import {WorshipError,firstSuggestion,isClosed} from '../../lib/worship-duty/api-contract';
import type {CandidateList,Command,ProgramItem,ProgramView,ServiceView,SongList,Workspace} from '../../lib/worship-duty/api-contract';
import {createHttpTransport} from '../../lib/worship-duty/client-transport';
import type {WorshipTransport} from '../../lib/worship-duty/client-transport';
import {serviceClock,serviceDay,serviceLabel,vegasDate} from '../../lib/worship-duty/service-time';
import {FrameControls} from '../app-frame';
import type {FrameAction} from '../app-frame';
import {ArrowDown,ArrowUp,CalendarDays,Check,ChevronLeft,ChevronRight,ClipboardList,Clock3,ShieldCheck,UsersRound,X} from '../home-icons';
import {EmptyState,Glass,IconBox,PageHeading,Row,SectionHeader,Tag} from '../ui-kit';
import {useSwipeTabs} from '../../lib/use-swipe-tabs';
import {useUnsavedPlan} from './use-unsaved-plan';
import MonthlyPlanner from './monthly-planner';
import Picker from '../picker';
import ManageBoard from './manage-board';
import {ASSISTANT_SAVED,WORSHIP_CHANGED,WORSHIP_GOTO} from '../assistant/host';
import type {AlertItem} from '../../lib/worship-duty/alerts';
import {STATUS,STATUS_TONE,Strip,longDate} from './parts';
import './worship-duty.css';
import WorshipBoard from './board/board';
import ManageTools from './board/manage-tools';
import {SongFinder,SongsSection,AgeDot,useSongBook} from './board/songs';
import type {SongBook} from '../../lib/worship-duty/song-contract';
import {createBoardClient,type BoardClient} from './board/client';
import {signInTo} from '../../lib/sign-in-return';
const label=(s:ServiceView)=>serviceLabel(s.startsAt);
type Tab='schedule'|'mine'|'tasks'|'presider'|'manage';
type Act=(command:Command)=>Promise<boolean>;
const TAB_NAMES:Record<Tab,string>={schedule:'Schedule',mine:'My Duties',tasks:'Tasks',presider:'Presider',manage:'Manage'};
const TAB_ICONS={schedule:'calendar',mine:'clipboard',tasks:'bell',presider:'music',manage:'people'} as const;
const EYEBROWS:Record<Tab,string>={schedule:'Prepare to serve',mine:'Your part matters',tasks:'Waiting on you',presider:'Prepare with care',manage:'Authorized management'};
const LEDES:Record<Exclude<Tab,'manage'>,string>={schedule:'Every service and who serves, in Las Vegas time.',mine:'Your duties by date, in Las Vegas time.',tasks:'Swaps to answer, duties you can cover and your own requests.',presider:'The song plan for each service you preside.'};
const asError=(error:unknown)=>error instanceof WorshipError?error:new WorshipError('The workspace could not be loaded. Reload to verify your access.',503,'unavailable');

export default function ConnectedWorkspace({canSetup=false,transport,board}:{canSetup?:boolean;transport?:WorshipTransport;board?:BoardClient}){
 const api=useMemo(()=>transport??createHttpTransport(),[transport]);
 const songsApi=useMemo(()=>board??createBoardClient(),[board]);
 // Song editors and recent presiders may read the song book even with no service to plan right now.
 const {book:songAccess}=useSongBook(songsApi);
 const {markDirty,permitNavigation}=useUnsavedPlan();
 const [data,setData]=useState<Workspace|null>(null),[tab,setTab]=useState<Tab>('mine'),[selected,setSelected]=useState('');
 const [detail,setDetail]=useState('');
 const [loading,setLoading]=useState(true),[pending,setPending]=useState(false),[readOnly,setReadOnly]=useState(false),[message,setMessage]=useState(''),[issue,setIssue]=useState<WorshipError|null>(null);
 const generation=useRef(0),writeLock=useRef(false),alive=useRef(true);
 const error=useCallback((e:unknown)=>{
  if(!alive.current)return;
  const value=asError(e);setIssue(value);
  if(value.status===401||value.status===403){
   // Confidentiality takes priority over draft retention when authorization ends.
   markDirty(false);generation.current++;setData(null);setSelected('');setDetail('');setTab('mine');setLoading(false);
  }
  if(value.status!==422&&value.status!==400)setReadOnly(true);
 },[markDirty]);
 const load=useCallback(async(clear=false)=>{
  const current=++generation.current;if(clear)setData(null);setLoading(true);
  try{const next=await api.workspace();if(current!==generation.current||!alive.current)return false;setData(next);setReadOnly(false);setIssue(null);setSelected(old=>next.services.some(s=>s.id===old)?old:(next.services.find(s=>!isClosed(s,next.now))??next.services[0])?.id??'');return true;}
  catch(e){if(current===generation.current)error(e);return false;}finally{if(current===generation.current&&alive.current)setLoading(false);}
 },[api,error]);
 useEffect(()=>{alive.current=true;markDirty(false);setTab('mine');setSelected('');setDetail('');setIssue(null);setMessage('');setReadOnly(false);void load(true);return()=>{alive.current=false;markDirty(false);generation.current++;};},[load,markDirty]);
 const act:Act=async command=>{
  if(writeLock.current||readOnly||loading)return false;
  if(command.op!=='batch'&&command.op!=='program'&&!permitNavigation())return false;
  writeLock.current=true;setPending(true);setIssue(null);setMessage('');let accepted=false;
  try{
   await api.command(command);accepted=true;
   if(!alive.current)return false;
   const refreshed=await load();
   if(!alive.current)return false;
   window.dispatchEvent(new Event(WORSHIP_CHANGED));
   setMessage(refreshed?'Saved.':'Save was accepted, but the refreshed schedule is unavailable. Reload; do not submit it again.');
   if(!refreshed)setReadOnly(true);return refreshed;
  }catch(e){if(alive.current){error(e);if(!accepted&&(asError(e).status===0||asError(e).status>=500))setMessage('Save status is uncertain. Reload to verify before trying again.');}return false;}
  finally{writeLock.current=false;if(alive.current)setPending(false);}
 };

 // The shared Little Assistant (components/assistant/host.tsx) reloads this view after it saves.
 useEffect(()=>{const reload=()=>void load();window.addEventListener(ASSISTANT_SAVED,reload);return()=>window.removeEventListener(ASSISTANT_SAVED,reload);},[load]);
 const service=data?.services.find(s=>s.id===selected),planServices=data?.services.filter(s=>s.canPlan)??[];
 const canManage=!!data?.manageDepartments.length,canPreside=planServices.length>0||!!songAccess;
 const safeTab=tab==='manage'&&!canManage||tab==='presider'&&!canPreside?'mine':tab;
 const tabs:Tab[]=['schedule','mine','tasks',...(canPreside?['presider' as const]:[]),...(canManage?['manage' as const]:[])];
 // The service detail opens from the calendar or a duty card and closes with any section change.
 const opened=(safeTab==='schedule'||safeTab==='mine')?data?.services.find(s=>s.id===detail):undefined;
 const changeTab=(next:Tab)=>{if(next===safeTab&&!opened||pending||loading||!permitNavigation())return;setTab(next);setDetail('');setMessage('');if(next==='presider'&&!planServices.some(s=>s.id===selected))setSelected(planServices[0]?.id??'');};
 const swipe=useSwipeTabs(tabs,safeTab,changeTab);
 const reload=()=>{if(permitNavigation()){setMessage('');void load(true);}};
 const openService=(id:string)=>{setDetail(id);setMessage('');window.scrollTo?.({top:0});};
 const tabAction=(key:Tab):FrameAction=>({label:TAB_NAMES[key],icon:TAB_ICONS[key],onClick:()=>changeTab(key),active:safeTab===key,disabled:!data||pending||loading});
 const openSetup=()=>{if(permitNavigation())window.location.assign('/modules/worship-duty/setup');};
 // Icon dock: Schedule, My Duties, then Manage, Presider or Tasks; the rest (Home included) is under More.
 const fourth:Tab=canManage?'manage':canPreside?'presider':'tasks';
 const goHome=()=>{if(permitNavigation())window.location.assign('/members');};
 const homeAction:FrameAction={label:'Home',icon:'home',onClick:goHome};
 const more:FrameAction[]=[...tabs.filter(key=>key!=='mine'&&key!=='schedule'&&key!==fourth).map(tabAction),homeAction,...(canSetup?[{label:'Setup',icon:'more' as const,onClick:openSetup}]:[]),{label:'Reload',icon:'clock',onClick:reload,disabled:loading||pending}];
 const inDock=safeTab==='schedule'||safeTab==='mine'||safeTab===fourth;
 // "What's new" items go straight to their place: leader items to Manage, songs to Presider, the rest to the service.
 const goTo=(item:Pick<AlertItem,'key'|'serviceId'>)=>{
  if(!data||!permitNavigation())return;
  setMessage('');
  if(['empty','requests','conflicts'].includes(item.key)&&canManage){setTab('manage');setDetail('');if(item.serviceId)setSelected(item.serviceId);return;}
  if(item.key==='songs'&&canPreside){setTab('presider');setDetail('');if(item.serviceId)setSelected(item.serviceId);return;}
  if(item.serviceId&&data.services.some(s=>s.id===item.serviceId)){setTab(t=>t==='schedule'?t:'mine');openService(item.serviceId);}
 };
 const goToRef=useRef(goTo);goToRef.current=goTo;
 useEffect(()=>{const on=(e:Event)=>goToRef.current((e as CustomEvent<AlertItem>).detail);window.addEventListener(WORSHIP_GOTO,on);return()=>window.removeEventListener(WORSHIP_GOTO,on);},[]);
 // A "What's new" item chosen on another page arrives as ?goto=key&service=id.
 const linked=useRef(false);
 useEffect(()=>{
  if(!data||linked.current)return;linked.current=true;
  const q=new URLSearchParams(window.location.search),key=q.get('goto');
  if(!key&&q.get('tab')==='manage'&&data.manageDepartments.length)setTab('manage');
  if(key){goToRef.current({key,serviceId:q.get('service')??undefined});window.history.replaceState(null,'',window.location.pathname);}
 },[data]);
 const denied=!data&&issue&&(issue.status===401||issue.status===403);
 const serviceSelect=(list:ServiceView[])=><Picker label="Selected service" value={selected} placeholder="Choose a service" options={list.map(s=>({value:s.id,label:`${label(s)} · ${s.period}`}))} onChange={v=>{if(permitNavigation())setSelected(v);}} addLabel={canSetup?'Add a service in Setup':undefined} onAdd={canSetup?openSetup:undefined}/>;
 return <div className="ui-page wd-page" data-worship-workspace="">
  <FrameControls title="Worship Duty" module="worship-duty" dock="icons" home={tabAction('schedule')} left={tabAction('mine')} right={tabAction(fourth)} more={more} moreActive={!!data&&!inDock} onHome={goHome}/>
  <main className="ui-main wd-main" aria-busy={loading||pending}>
   {opened?<>
    <button type="button" className="wd-back" onClick={()=>setDetail('')}><ChevronLeft size={20}/>{TAB_NAMES[safeTab]}</button>
    <PageHeading eyebrow={longDate(vegasDate(opened.startsAt))} title={opened.worship} lede={`${opened.period} service, in Las Vegas time.`}/>
   </>:denied?<PageHeading eyebrow="Prepare to serve" title="Worship Duty"/>:<PageHeading eyebrow={EYEBROWS[safeTab]} title={TAB_NAMES[safeTab]} lede={safeTab==='manage'&&data?`You schedule: ${data.manageDepartments.join(', ')}.`:safeTab==='manage'?'':LEDES[safeTab]}>
    {canSetup&&<p className="wd-heading-links"><a className="ui-text-action" href="/modules/worship-duty/setup" onClick={e=>{if(!permitNavigation())e.preventDefault();}}>Setup<ChevronRight size={16}/></a></p>}
   </PageHeading>}
   {data&&tabs.length>1&&!opened&&<nav className="ui-tabs wd-sections" aria-label="Worship workspace sections" style={{'--wd-tab-count':tabs.length,'--wd-tab-index':Math.max(0,tabs.indexOf(safeTab))} as CSSProperties}><span className="wd-sections-pill" aria-hidden="true"/>{tabs.map(key=><button type="button" className="ui-tab" disabled={pending||loading} key={key} aria-current={safeTab===key?'page':undefined} onClick={()=>changeTab(key)}>{TAB_NAMES[key]}</button>)}</nav>}
   {message&&<p className="ui-notice" data-tone={message==='Saved.'?'success':'warning'} role="status">{message}</p>}
   {denied?<Glass className="wd-state" role="alert"><EmptyState icon={<ShieldCheck/>} title={issue.status===401?'Sign in to continue':'Worship Duty is not available'} action={<a className="ui-button" href={signInTo('worship-duty')}>Sign in</a>}>{issue.message}</EmptyState></Glass>
    :issue&&<div className="ui-notice wd-issue" data-tone="danger" role="alert"><p>{issue.message}</p><button type="button" className="ui-button ui-button-secondary" disabled={pending||loading} onClick={reload}>Reload workspace</button></div>}
   {loading&&!data&&<Glass className="wd-state"><EmptyState icon={<Clock3/>} title="Loading your duties…" role="status"/></Glass>}
   {!loading&&!data&&!issue&&<Glass className="wd-state"><EmptyState icon={<CalendarDays/>} title="No workspace is available">Reload to try again.</EmptyState></Glass>}
   {data&&<fieldset className="wd-controls" disabled={pending||readOnly||loading} {...swipe}>
    {readOnly&&<p className="ui-notice" data-tone="warning">Read-only until the latest schedule and permissions are verified.</p>}
    {opened?<ServiceDetail service={opened} data={data} act={act}/>:<>
     {(safeTab==='schedule'||safeTab==='mine'||safeTab==='tasks')&&<WorshipBoard key={safeTab} view={safeTab} client={board}/>}
     {safeTab==='presider'&&<div className="wd-reading">
      <Glass className="wd-next">
       <p className="ui-eyebrow">Service to prepare</p>
       {service?.canPlan&&<><h2>{service.worship} · {service.period}</h2><p>{label(service)} · Las Vegas time</p><PlanTag program={data.programs.find(p=>p.serviceId===service.id)}/></>}
       {planServices.length?serviceSelect(planServices):<p className="ui-hint">No service to plan right now. Songs below are still yours to look through.</p>}
      </Glass>
      {service&&service.canPlan&&<ProgramEditor key={`${service.id}:${service.version}:${data.programs.find(p=>p.serviceId===service.id)?.version??0}`} service={service} program={data.programs.find(p=>p.serviceId===service.id)} api={api} board={songsApi} act={act} onError={error} onDirty={markDirty} now={data.now}/>}
      <SongsSection client={songsApi}/>
     </div>}
     {safeTab==='manage'&&<>
      <ManageTools departments={data.manageDepartments} client={board} onSaved={()=>void load()}/>
      <ManageBoard key={data.now} data={data} act={act} loadCover={api.leaderCover} onPlan={()=>document.getElementById('wd-planner')?.scrollIntoView?.({behavior:'smooth',block:'start'})}
       picker={({service,dutyId,currentId,excludeId,onSave})=><CandidateForm key={`${service.id}:${dutyId}:${service.version}`} service={service} dutyId={dutyId} api={api} onError={error} currentId={currentId} excludeId={excludeId} onSave={onSave}/>}/>
      <section id="wd-planner" className="wd-planner-section" aria-label="Plan the month"><MonthlyPlanner key={data.now} data={data} api={api} act={act} onError={error} onDirty={markDirty}/></section>
     </>}
    </>}
   </fieldset>}
  </main>
 </div>;
}

/** The saved plan state of the selected service, as the Atlas "Preparation" tag. */
function PlanTag({program}:{program?:ProgramView}){
 return <span className="wd-plan-tag"><Tag tone={program?.status==='confirmed'||program?.status==='sung'?'success':undefined}>{!program?'No song plan yet':program.status==='confirmed'?'Plan confirmed':program.status==='sung'?'Plan sung':'Draft plan'}</Tag></span>;
}

/** Atlas worship-service: time strip and availability, then assignments by department. */
function ServiceDetail({service:s,data,act}:{service:ServiceView;data:Workspace;act:Act}){
 const date=vegasDate(s.startsAt),off=data.daysOff.includes(date);
 const groups=allDepartments().map(d=>[d,s.assignments.filter(a=>departmentOf(a.dutyId)===d)] as const).filter(([,list])=>list.length);
 const mine=s.assignments.filter(a=>a.isMine);
 return <>
  <Glass tight className="wd-service-card">
   <Strip lead={<Clock3 size={22}/>} end={<Tag tone={STATUS_TONE[s.status]}>{STATUS[s.status]}</Tag>}><span className="wd-nowrap">{serviceClock(s.startsAt)}</span> <small className="wd-until">until {serviceClock(s.endsAt)}</small></Strip>
   {mine.length>0&&<Row lead={<IconBox><ClipboardList size={22}/></IconBox>} title={mine.map(a=>title(a.dutyId)).join(' and ')} detail="Your duty for this service"/>}
   {!isClosed(s,data.now)&&<div className="ui-row wd-row-action"><IconBox><CalendarDays size={22}/></IconBox><div className="ui-row-body"><strong>{off?'Marked unavailable':'Available'} on {serviceDay(s.startsAt)}</strong><small>Applies to every service that Las Vegas day. Existing assignments are never removed by an availability change.</small></div><button type="button" className="ui-button ui-button-secondary" onClick={()=>void act({op:'availability',day:date,unavailable:!off,expectedVersion:data.availabilityVersion})}>{off?'Remove day off':'Mark day unavailable'}</button></div>}
  </Glass>
  {groups.length?groups.map(([department,list])=><section key={department} aria-label={department}>
   <SectionHeader title={department}/>
   <Glass tight><ul className="ui-list">{list.map(a=><li key={a.dutyId}><Row lead={<IconBox><UsersRound size={22}/></IconBox>} title={title(a.dutyId)} detail={a.name}
    end={a.isMine?<Tag>You</Tag>:!a.filled?<Tag tone="warning">Open</Tag>:undefined}/></li>)}</ul></Glass>
  </section>):<Glass className="wd-state"><EmptyState icon={<UsersRound/>} title="No duties listed">Assignments for this service will appear here.</EmptyState></Glass>}
  <p className="wd-footnote">Other-group names remain hidden unless you manage the relevant duty department.</p>
 </>;
}

function useCandidates(api:WorshipTransport,service:ServiceView,dutyId:Duty,onError:(e:unknown)=>void){
 const [options,setOptions]=useState<CandidateList|null>(null);
 useEffect(()=>{let cancelled=false;setOptions(null);api.candidates(service.id,dutyId).then(next=>{if(cancelled)return;if(next.version!==service.version){onError(new WorshipError('The service changed while loading members. Reload before saving.',409,'stale'));return;}setOptions(next);}).catch(e=>{if(!cancelled)onError(e);});return()=>{cancelled=true;};},[api,service.id,service.version,dutyId,onError]);return options;
}
function CandidateForm({service,dutyId,api,onError,currentId='',excludeId,onSave}:{service:ServiceView;dutyId:Duty;api:WorshipTransport;onError:(e:unknown)=>void;currentId?:string;excludeId?:string;onSave:(id:string)=>Promise<boolean>}){
 const options=useCandidates(api,service,dutyId,onError),[value,setValue]=useState(currentId);
 const chosen=options?.candidates.find(c=>c.id===value),valid=!value||!!chosen?.eligible,suggestion=firstSuggestion(options?.candidates,excludeId);
 return <div className="wd-form">
  <label className="ui-field">Member for {title(dutyId)}<select className="ui-input" aria-label={`Member for ${title(dutyId)}`} value={value} onChange={e=>setValue(e.target.value)} disabled={!options}><option value="">Leave open</option>{currentId&&!options?.candidates.some(c=>c.id===currentId)&&<option value={currentId} disabled>Current member · no longer eligible</option>}{options?.candidates.filter(c=>c.id!==excludeId).map(c=><option key={c.id} value={c.id} disabled={!c.eligible}>{c.name}{!c.eligible?` · ${c.reason}`:c.manualOnly?' · manual only':c.paired?' · prayer pairing':''}</option>)}</select></label>
  {!options&&<p className="ui-hint" role="status">Loading authorized members…</p>}
  {options?.hasMore&&<p className="ui-notice" data-tone="warning">This list is incomplete. Do not infer that an omitted member is ineligible.</p>}
  {chosen?.paired&&chosen.eligible&&<p className="ui-notice">Prayer and usher: an approved pairing.</p>}
  <div className="wd-actions"><button type="button" className="ui-button" disabled={!options||!valid} onClick={()=>void onSave(value)}>Save {title(dutyId)}</button>{dutyId!=='opening_prayer'&&<button type="button" className="ui-button ui-button-secondary" disabled={!suggestion} onClick={()=>setValue(suggestion?.id??'')}>Suggest eligible member</button>}</div>
  <p className="ui-hint">Suggestions are not saved until you confirm. Existing assignments are not moved automatically.</p>
 </div>;
}

/** Atlas worship-presider: a readiness list from the plan itself, then the song plan in glass cards. */
function ProgramEditor({service,program,api,board,act,onError,onDirty,now}:{service:ServiceView;program?:ProgramView;api:WorshipTransport;board?:BoardClient;act:Act;onError:(e:unknown)=>void;onDirty:(value:boolean)=>void;now:string}){
 const [catalog,setCatalog]=useState<SongList|null>(null),[items,setItems]=useState<ProgramItem[]>(program?.items??[]),[share,setShare]=useState(''),[slot,setSlot]=useState<ProgramItem['section']|''>('');
 const {book:full}=useSongBook(board);
 // The song book (age circles, history, lyrics) when this member may read it; otherwise the plan's own catalog.
 const book:SongBook|null=useMemo(()=>{
  if(!catalog)return null;
  const stats=new Map((full?.songs??[]).map(s=>[s.id,s]));
  // The plan's own catalog stops at 500 songs; the full book (when readable) adds every other active song.
  const listed=new Set(catalog.songs.map(s=>s.id));
  const songs=[...catalog.songs.map(s=>stats.get(s.id)??{id:s.id,key:s.code.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'song',code:s.code,title:s.title,seconds:s.seconds,category:null,active:true,times:0,last:null}),
   ...(full?.songs??[]).filter(s=>s.active&&!listed.has(s.id))];
  return{now,canEdit:full?.canEdit??false,lyrics:full?.lyrics??0,songs};
 },[catalog,full,now]);
 const today=vegasDate(now);
 useEffect(()=>{let cancelled=false;api.songs(service.id).then(result=>{if(!cancelled)setCatalog(result);}).catch(e=>{if(!cancelled)onError(e);});return()=>{cancelled=true;};},[api,service.id,onError]);
 const locked=isClosed(service,now)||program?.status==='sung',preparation=items.filter(i=>i.section==='preparation').sort((a,b)=>a.position-b.position);
 const normalize=(value:ProgramItem[])=>JSON.stringify([...value].sort((a,b)=>a.section.localeCompare(b.section)||a.position-b.position));
 const dirty=normalize(items)!==normalize(program?.items??[]);
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
 const statusLabel=dirty?'Unsaved draft':program?.status==='confirmed'?'Confirmed':program?.status==='sung'?'Sung':'Draft';
 const name=(id:string)=>songOf(id)?.title??catalog?.songs.find(s=>s.id===id)?.title??'Song not available in current catalog';
 const update=(section:ProgramItem['section'],position:number,songId:string)=>{setItems(old=>[...old.filter(i=>!(i.section===section&&i.position===position)),...(songId?[{section,position,songId}]:[])]);setShare('');};
 const setPreparation=(next:ProgramItem[])=>{setItems(old=>[...old.filter(i=>i.section!=='preparation'),...next.map((i,n)=>({...i,position:n+1}))]);setShare('');};
 const reorder=(index:number,by:number)=>{const ordered=[...preparation],to=index+by;if(to<0||to>=ordered.length)return;[ordered[index],ordered[to]]=[ordered[to],ordered[index]];setPreparation(ordered);};
 const songOf=(id:string)=>book?.songs.find(x=>x.id===id);
 const SLOT_NAMES={preparation:'Preparation',glory:'Glory',thanks:'Thanks',choir:'Choir'} as const;
 const choose=(section:Exclude<ProgramItem['section'],'preparation'>)=>{const value=items.find(i=>i.section===section)?.songId??'',song=songOf(value),active=slot===section;
  // Laid out like the Preparation songs (Anthony, 2026-12-19): the short label and the song on one line, then an X
  // that takes the song off and starts choosing the next one, so there is no Change button.
  return <div className="wds-slot" data-active={active||undefined}><span className="wds-slot-label">{SLOT_NAMES[section]}</span>
   {value?<span className="wds-slot-song">{song?<><span className="wds-num">{song.code}</span><span className="wds-title">{song.title}</span>{book&&<AgeDot song={song} today={today}/>}</>:<span className="wds-title">Song not available in current catalog</span>}</span>:<span className="wds-slot-song wds-slot-empty">Not chosen</span>}
   {value?<button type="button" className="wd-round wds-slot-clear" aria-label={`Remove the ${SLOT_NAMES[section]} song`} onClick={()=>{update(section,1,'');setSlot(section);}}><X size={16}/></button>
    :<button type="button" className="ui-button ui-button-quiet" aria-pressed={active} aria-label={`${active?'Choosing':'Pick'} the ${SLOT_NAMES[section]} song`} onClick={()=>setSlot(active?'':section)}>{active?'Choosing':'Pick'}</button>}
  </div>;};
 const pick=(id:string)=>{if(!slot)return;if(slot==='preparation'){if(preparation.length<20)setPreparation([...preparation,{section:'preparation',position:preparation.length+1,songId:id}]);}else{update(slot,1,id);setSlot('');}};
 const save=(status:'draft'|'confirmed')=>act({op:'program',serviceId:service.id,expectedVersion:service.version,expectedProgramVersion:program?.version??0,status,items});
 const seconds=items.reduce((n,i)=>n+(songOf(i.songId)?.seconds??catalog?.songs.find(s=>s.id===i.songId)?.seconds??0),0);
 const copy=async()=>{const lines=['Worship service plan',service.worship,label(service)+' · Las Vegas',`Status: ${statusLabel} · review selected songs before sharing`,...(['preparation','glory','thanks','choir'] as const).filter(section=>section!=='thanks'||hasThanks(service)).filter(section=>section!=='choir'||hasChoir(service.worship)).map(section=>`${section[0].toUpperCase()+section.slice(1)}: ${items.filter(i=>i.section===section).sort((a,b)=>a.position-b.position).map(i=>name(i.songId)).join('; ')||'Not selected'}`),'Copied for review only. Nothing was sent.'];const value=lines.join('\n');setShare(value);try{await navigator.clipboard.writeText(value);}catch{/* Read-only text below is the manual fallback. */}};
 const has=(section:ProgramItem['section'])=>items.some(i=>i.section===section);
 const checks:[string,boolean][]=[
  [preparation.length?`Preparation songs chosen (${preparation.length})`:'Preparation songs chosen',preparation.length>0],
  ['Glory song chosen',has('glory')],
  ...(hasThanks(service)?[['Thanks song chosen',has('thanks')] as [string,boolean]]:[]),
  ...(hasChoir(service.worship)?[['Choir song chosen',has('choir')] as [string,boolean]]:[]),
  ['Plan saved',!!program&&!dirty],
  ['Plan confirmed by the presider',!dirty&&(program?.status==='confirmed'||program?.status==='sung')],
 ];
 return <>
  <section aria-labelledby="wd-ready-title">
   <SectionHeader id="wd-ready-title" title="Before the service"/>
   <Glass tight><ul className="ui-list wd-checklist">{checks.map(([text,done])=><li key={text} data-done={done}><span className="wd-checkbox" aria-hidden="true">{done&&<Check size={16}/>}</span><span>{text}</span><span className="ui-visually-hidden">{done?', done':', not yet'}</span></li>)}</ul></Glass>
  </section>
  <section aria-labelledby="wd-plan-title">
   <SectionHeader id="wd-plan-title" title="Song plan" note={<span className="wd-status" data-dirty={dirty||undefined}>{statusLabel}</span>}/>
   {locked&&<p className="ui-notice" data-tone="warning">This plan is read-only. Historical records are not changed here.</p>}
   {!catalog?<Glass className="wd-songs wd-skeleton" role="status" aria-busy="true" aria-label="Loading authorized songs"><span className="wd-skeleton-line" data-w="title"/>{[0,1,2,3].map(n=><span key={n} className="wd-skeleton-row"><span className="wd-skeleton-dot"/><span className="wd-skeleton-line"/></span>)}</Glass>:<>
    {catalog.hasMore&&<p className="ui-notice" data-tone="warning">Only part of the catalog is shown. Missing songs are not automatically removed.</p>}
    <fieldset className="wd-controls" disabled={locked}>
     <Glass className="wd-songs">
      <div className="wd-songs-head"><h3>Preparation</h3><span>{Math.floor(seconds/60)}m {seconds%60}s selected.</span></div>
      {!preparation.length&&<p className="ui-hint">No preparation songs yet.</p>}
      <ol className="ui-list">{preparation.map((item,index)=>{const song=songOf(item.songId);return <li className="wd-preparation" key={item.position}><span className="wds-slot-song" aria-label={`Preparation song ${index+1}`}><span className="wds-num">{song?.code??''}</span><span className="wds-title">{song?.title??'Song not available in current catalog'}</span>{song&&<AgeDot song={song} today={today}/>}</span><div className="wd-reorder"><button type="button" className="wd-round" aria-label={`Move song ${index+1} up`} disabled={index===0} onClick={()=>reorder(index,-1)}><ArrowUp/></button><button type="button" className="wd-round" aria-label={`Move song ${index+1} down`} disabled={index===preparation.length-1} onClick={()=>reorder(index,1)}><ArrowDown/></button><button type="button" className="ui-button ui-button-quiet" aria-label={`Remove song ${index+1}`} onClick={()=>setPreparation(preparation.filter((_,n)=>n!==index))}>Remove</button></div></li>;})}</ol>
      <button type="button" className="ui-button ui-button-secondary ui-button-block" aria-pressed={slot==='preparation'} disabled={preparation.length>=20||!catalog.songs.length} onClick={()=>setSlot(slot==='preparation'?'':'preparation')}>{slot==='preparation'?'Done adding songs':'Add preparation songs'}</button>
     </Glass>
     <Glass className="wd-songs">{choose('glory')}{hasThanks(service)&&choose('thanks')}{hasChoir(service.worship)&&choose('choir')}</Glass>
     {slot&&book&&board&&<Glass className="wd-songs"><SongFinder book={book} client={board} today={today} label={`Find a ${SLOT_NAMES[slot]} song`} chosen={items.map(i=>i.songId)} onPick={s=>pick(s.id)}/></Glass>}
     <div className="wd-actions wd-plan-actions"><button type="button" className="ui-button" onClick={()=>void save('draft')}>Save plan</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>void save('confirmed')}>Confirm plan</button></div>
    </fieldset>
    <button type="button" className="ui-button ui-button-quiet wd-copy" onClick={()=>void copy()}>Copy song plan</button>
    {share&&<Glass className="wd-share"><label className="ui-field">Share preview<textarea className="ui-input" aria-label="Share preview" readOnly rows={9} value={share}/></label></Glass>}
   </>}
  </section>
 </>;
}
