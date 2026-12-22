'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../app-frame';
import {Sun} from '../home-icons';
import {EmptyState} from '../ui-kit';
import {useSwipeTabs} from '../../lib/use-swipe-tabs';
import {vegasToday} from '../../lib/morning-prayer/time';
import styles from './morning-prayer.module.css';
import {workMissionRequests,WorkMissionRequestError} from './shared';
import {workMissionSignInTo} from '../../lib/sign-in-return';
import type {Capability,ManageArea,Occurrence,WorkMissionRequests,WorkMissionTeam,Workspace} from './shared';
import HomeTab from './HomeTab';
import ScheduleTab,{type ScheduleView} from './ScheduleTab';
import GatheringDetail from './GatheringDetail';
import MaterialsTab from './MaterialsTab';
import MeTab from './MeTab';
import ManageTab,{useGatheringForm,useMaterialForm} from './ManageTab';
type Tab='home'|'schedule'|'materials'|'me'|'manage';
const TAB_LABELS:Record<Tab,string>={home:'Home',schedule:'Schedule',materials:'Materials',me:'Me',manage:'Manage'};
const MANAGER_CAPS:Capability[]=['review_requests','manage_schedule','edit_materials','publish_materials'];
/** Posts one action. Single new dates go to the batch endpoint; setup actions to setup; everything else to command. */
export type Post=(action:Record<string,unknown>,setup?:boolean)=>Promise<boolean>;
export default function MorningPrayerLive({team=null}:{team?:WorkMissionTeam|null}){
 const lifetime=useRef<AbortController|null>(null);
 useLayoutEffect(()=>{
  const controller=new AbortController();
  lifetime.current=controller;
  return()=>controller.abort();
 },[]);
 const requests=useMemo(()=>workMissionRequests(team,()=>lifetime.current?.signal),[team]);
 const readSequence=useRef(0),readController=useRef<AbortController|null>(null);
 const [tab,setTabState]=useState<Tab>('home');
 const [month,setMonth]=useState(()=>vegasToday().slice(0,7)),[monthDraft,setMonthDraft]=useState(()=>vegasToday().slice(0,7));
 const [data,setData]=useState<Workspace|null>(null),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [signInRequired,setSignInRequired]=useState(false);
 const [busy,setBusy]=useState(false);
 // A gathering opens from the current tab. Schedule can keep its list beside the detail.
 const [detail,setDetail]=useState<string|null>(null);
 const detailReturn=useRef(false),contentRef=useRef<HTMLDivElement>(null),detailTrigger=useRef<HTMLElement|null>(null);
 useEffect(()=>{
  if(detail||!detailReturn.current)return;
  detailReturn.current=false;
  const trigger=detailTrigger.current;
  detailTrigger.current=null;
  if(trigger?.isConnected){
   trigger.focus();
   if(document.activeElement===trigger)return;
  }
  const heading=contentRef.current?.querySelector('h1');
  heading?.setAttribute('tabindex','-1');
  heading?.focus();
 },[detail]);
 const [scheduleView,setScheduleView]=useState<ScheduleView>('week'),[day,setDay]=useState(()=>vegasToday());
 const [manageTarget,setManageTarget]=useState<string|null>(null);
 const [manageArea,setManageArea]=useState<ManageArea>('schedule'),[ownerAccess,setOwnerAccess]=useState(false);
 const [hostSelection,setHostSelection]=useState(''),[readingSelection,setReadingSelection]=useState(''),[myWeek,setMyWeek]=useState(0);
 const gatheringForm=useGatheringForm(),materialForm=useMaterialForm();
 const cap=(key:Capability)=>!!data?.capabilities?.includes(key);
 useEffect(()=>{setMonthDraft(month);},[month]);
 const setTab=useCallback((next:Tab)=>{detailTrigger.current=null;setDetail(null);setManageTarget(null);setTabState(next);window.scrollTo?.({top:0});},[]);

 function openManage(target:'wm-add-gathering'|'wm-meeting-link'){
  if(!cap('manage_schedule'))return;
  setManageArea('schedule');setTab('manage');setManageTarget(target);
 }
 useLayoutEffect(()=>{
  if(tab!=='manage'||!data||!manageTarget)return;
  const disclosure=document.getElementById(manageTarget);
  if(!(disclosure instanceof HTMLDetailsElement)||!contentRef.current?.contains(disclosure))return;
  disclosure.open=true;
  disclosure.querySelector('summary')?.focus();
  setManageTarget(null);
 },[tab,data,manageTarget]);

 const loader=useCallback(async()=>{
  if(lifetime.current?.signal.aborted)return false;
  const sequence=++readSequence.current;
  readController.current?.abort();
  const controller=new AbortController();readController.current=controller;
  try{
   const first=month+'-01',last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).toISOString().slice(0,10);
   const result=await requests.get<Workspace>('/api/morning-prayer?from='+first+'&to='+last,{signal:controller.signal});
   if(sequence!==readSequence.current||controller.signal.aborted)return false;
   setData(result);setError('');setSignInRequired(false);return true;
  }catch(e){
   if(sequence!==readSequence.current||controller.signal.aborted)return false;
   setData(null);setError(e instanceof Error?e.message:'Morning Prayer unavailable.');
   setSignInRequired(e instanceof WorkMissionRequestError&&e.status===401);
   return false;
  }
 },[month,requests]);
 const latestLoader=useRef(loader);
 useLayoutEffect(()=>{latestLoader.current=loader;},[loader]);
 const reload=useCallback(()=>latestLoader.current(),[]);
 useEffect(()=>{
  setData(null);setError('');void loader();
  const refresh=()=>{if(!document.hidden)void loader();};
  const timer=window.setInterval(refresh,30000);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{
   readSequence.current++;readController.current?.abort();window.clearInterval(timer);
   window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);
  };
 },[loader]);

 const post:Post=async(action,setup=false)=>{
  if(!data||busy)return false;
  setBusy(true);setMessage('');
  try{
   const key=crypto.randomUUID(),expectedVersion=data.version;
   if(action.type==='create_occurrence'){
    const occurrence=Object.fromEntries(Object.entries(action).filter(([name])=>name!=='type'));
    await requests.post('/api/morning-prayer/batch',{key,expectedVersion,occurrences:[occurrence]});
   }else if(action.type==='date_details'||action.type==='pwp_dates')await requests.post('/api/morning-prayer/details',{key,expectedVersion,action});
   else await requests.post(setup?'/api/morning-prayer/setup':'/api/morning-prayer/command',{key,expectedVersion,action});
   const refreshed=await reload();
   setMessage(refreshed?'Saved.':'Change accepted. Refresh to confirm the result.');
   return refreshed;
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to save.');await reload();return false;}
  finally{setBusy(false);}
 };
 async function joinGathering(id:string){
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const value=await requests.post<{joinUrl:string}>('/api/morning-prayer/join',{occurrenceId:id});
   const url=new URL(value.joinUrl);
   if(url.protocol!=='https:'||!/(^|[.])zoom[.]us$/.test(url.hostname)||!/^[/]j[/][0-9]{8,12}$/.test(url.pathname))
    throw new Error('The verified Zoom meeting URL is unavailable.');
   if(!lifetime.current?.signal.aborted)window.location.assign(url.toString());
  }catch(e){setMessage(e instanceof Error?e.message:'Joining is currently unavailable.');setBusy(false);}
 }
 /** Opens the gathering detail screen; loads the occurrence's month so its reading and state are current. */
 function openGathering(o:Occurrence){
  const trigger=document.activeElement;
  detailTrigger.current=trigger instanceof HTMLElement&&trigger!==document.body?trigger:null;
  setMonth(o.date.slice(0,7));setDay(o.date);setDetail(o.id);window.scrollTo?.({top:0});
 }
 function chooseScheduleDay(date:string){if(date!==day)setDetail(null);setDay(date);}
 function chooseScheduleMonth(value:string){setDetail(null);setMonth(value);}
 function closeGathering(){detailReturn.current=true;setDetail(null);}
 /** Opens the schedule week that holds the date. */
 function openDay(date:string){setMonth(date.slice(0,7));setDay(date);setScheduleView('week');setTab('schedule');}

 const today=vegasToday();
 const rows=[...(data?.occurrences||[])].sort((a,b)=>a.date.localeCompare(b.date));
 const published=data?.materials||[];
 const joinable=(id:string)=>cap('join_gathering')&&!!data?.meetingStates?.some(s=>s.occurrenceId===id&&s.ready);
 const canManage=MANAGER_CAPS.some(cap);
 const tabs:Tab[]=['home','schedule',...(cap('view_materials')?['materials' as const]:[]),'me',...(canManage?['manage' as const]:[])];
 const swipe=useSwipeTabs(tabs,tab,setTab);
 const screen={requests,data:data!,rows,today,published,busy,cap,post,joinable,joinGathering};
 function showSavedDate(date:string){
  setMonth(date.slice(0,7));setDay(date);setManageTarget('wm-managed-'+date);
 }
 const known=data?[...rows,...(data.upcoming||[]),...(data.ownHosting||[])]:[];
 const detailOccurrence=detail?known.find(o=>o.id===detail):undefined;
 const detailView=detail?<GatheringDetail key={detail} {...screen} occurrence={detailOccurrence} backLabel={tab==='home'?'Overview':TAB_LABELS[tab]} onBack={closeGathering}/>:null;
 return <div className="ui-page">
  <FrameControls left={{label:'Schedule',icon:'calendar',onClick:()=>setTab('schedule'),active:tab==='schedule',disabled:!data}} right={{label:'Me',icon:'user',onClick:()=>setTab('me'),active:tab==='me',disabled:!data}}
   more={[{label:'Overview',icon:'home',onClick:()=>setTab('home')},...(cap('view_materials')?[{label:'Materials',icon:'clipboard' as const,onClick:()=>setTab('materials')}]:[]),...(canManage?[{label:'Manage',icon:'people' as const,onClick:()=>setTab('manage')}]:[])]}/>
  <main className={'ui-main '+styles.main+(tab==='schedule'&&detail?' '+styles.scheduleMain:'')}>
   {data&&<nav className={'ui-tabs '+styles.topTabs} aria-label="Morning Prayer sections">
    {tabs.map(x=><button key={x} type="button" className="ui-tab" aria-current={tab===x?'page':undefined} onClick={()=>setTab(x)}>{TAB_LABELS[x]}</button>)}
   </nav>}
   {message&&<p className="ui-notice" role="status">{message}</p>}
   {error&&<section className={styles.state}>
    <EmptyState icon={<Sun/>} title="Morning Prayer is unavailable" action={<div className={styles.actions}>
     {team&&signInRequired?<a className="ui-button" href={workMissionSignInTo(team,true)}>Sign in</a>:
      <button type="button" className="ui-button" onClick={()=>void loader()}>Try again</button>}
     <a className="ui-button ui-button-secondary" href="/members">Back to your apps</a>
    </div>}><span role="alert">{error}</span></EmptyState>
   </section>}
   {!error&&!data&&<div className={styles.state}><EmptyState icon={<Sun/>} title="Loading schedule…" role="status"/></div>}
   {data&&<div ref={contentRef} className={styles.content} data-testid="wm-content" {...swipe}>
    {tab==='schedule'?<div className={styles.scheduleWidth}>
     <div className={styles.schedulePanes} data-detail={detail?'open':undefined}>
      <div className={styles.scheduleList} data-testid="wm-schedule-list">
       <ScheduleTab {...screen} month={month} day={day} view={scheduleView} onView={setScheduleView} onDay={chooseScheduleDay} onOpen={openGathering}
        onMonth={chooseScheduleMonth} onMine={()=>setTab('me')} detailId={detail}/>
      </div>
      {detailView&&<section className={styles.scheduleDetail} aria-label="Selected gathering">{detailView}</section>}
     </div>
    </div>:detailView??<>
     {tab==='home'&&<HomeTab {...screen} paired={team!==null} month={month} myWeek={myWeek} onWeek={setMyWeek} onOpen={openGathering} onDay={openDay}
      onFullSchedule={()=>setTab('schedule')} onAddGathering={()=>openManage('wm-add-gathering')} onMeeting={()=>openManage('wm-meeting-link')} onMaterials={()=>setTab('materials')}/>}
     {tab==='materials'&&<MaterialsTab {...screen} onOpen={openGathering}/>}
     {tab==='me'&&<MeTab {...screen} onOpen={openGathering}/>}
     {tab==='manage'&&<ManageTab {...screen} canManage={canManage} area={manageArea} onArea={setManageArea}
      ownerAccess={ownerAccess} onOwnerAccess={setOwnerAccess} monthDraft={monthDraft} onMonthDraft={setMonthDraft} onMonth={setMonth} gathering={gatheringForm} material={materialForm}
      hostSelection={hostSelection} onHostSelection={setHostSelection} readingSelection={readingSelection} onReadingSelection={setReadingSelection}
      onReload={reload} onNotice={setMessage} onCreatedDate={showSavedDate}/>}
    </>}
   </div>}
  </main>
 </div>;
}
/** Props every tab receives from the shell. `data` is always loaded when a tab renders. */
export type Screen={
 requests:WorkMissionRequests;data:Workspace;rows:Occurrence[];today:string;published:NonNullable<Workspace['materials']>;busy:boolean;
 cap:(key:Capability)=>boolean;post:Post;joinable:(id:string)=>boolean;joinGathering:(id:string)=>Promise<void>;
};
