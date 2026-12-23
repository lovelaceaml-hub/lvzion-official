'use client';
/**
 * Our Group: one Group module since the group merge (one app plan, build thread B1, Anthony's decision of
 * 2026-12-17). Our Group's seven sections plus the leaders' Gospel parts that came from Groups & Gospel
 * Planning (Gospel Review, Gospel Plan, Request for Overseer, and the Gospel roles for managers). Preaching
 * sessions are the Preaching module. December 2026 look: no in-page tab row; the dock and the section
 * picker move between sections. Both halves of the group load side by side, and the leaders' part loads on
 * its own, so one failing never blanks the page. Refreshes when the member comes back to the page.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../../../components/app-frame';
import Picker from '../../../components/picker';
import Progress from '../../../components/group-goals/progress';
import Goals from '../../../components/group-goals/goals';
import Talk from '../../../components/group-goals/talk';
import Overview from '../../../components/group-goals/overview';
import Students from '../../../components/group-goals/students';
import Care from '../../../components/group-goals/care';
import Calendar from '../../../components/group-goals/calendar';
import GospelPlan,{type LeaderSend} from '../../../components/group-goals/gospel-plan';
import GospelRoles from '../../../components/group-goals/gospel-roles';
import {ConfirmProvider,Empty,NoticeContext,newRequestId,type Notice} from '../../../components/group-goals/kit';
import type {Send,Tab} from '../../../components/group-goals/shared';
import {Target} from '../../../components/home-icons';
import {EmptyState,PageHeading} from '../../../components/ui-kit';
import '../../../components/group-goals/group-goals.css';
import {EMPTY_HUB,dayLabel,isSavedReceipt,type AnyOp,type GroupResponse} from '../../../lib/group-goals/contract';
import {GROUP_SCOPED,isCommandReceipt,mondayOf,vegasDay,type Action,type Workspace as Leaders} from '../../../lib/gospel-planning/contract';
import {useSwipeTabs} from '../../../lib/use-swipe-tabs';
import {signInTo} from '../../../lib/sign-in-return';

/** Short words for the section row; the full name stays the accessible name. */
const tabShort:Partial<Record<Tab,string>>={care:'Care',plan:'Plan',roles:'Roles'};
const tabLabel:Record<Tab,string>={overview:'Overview',progress:'Progress',goals:'Goals',students:'Students',care:'Care and follow-ups',calendar:'Calendar',talk:'Talk',plan:'Gospel review and plan',roles:'Gospel roles'};
const headings:Record<Tab,string>={overview:'Our group',progress:'Our progress',goals:'Goals',students:'Bible study students',care:'Prayer, care and follow-ups',calendar:'Calendar',talk:'Talk together',plan:'Gospel review and plan',roles:'Gospel roles'};
const saved:Partial<Record<AnyOp,string>>={'student.save':'Student saved.','student.archive':'Removed from the list.','care.save':'Saved. Your group can now help.',
 'care.status':'Updated.','care.assign':'Assigned.','care.remove':'Removed.','service.create':'Service added.','service.cancel':'Service removed.',
 'attendance.mark':'Attendance saved.','event.save':'Event saved.','event.cancel':'Event cancelled.','log.save':'Saved. Thank you for your hard work!','log.delete':'Entry removed.',
 'goal.save':'Goal saved.','goal.end':'Goal ended.'};
const leaderSaved:Partial<Record<Action,string>>={'plan.save':'Draft saved. It is not shared until published.','plan.publish':'Plan published to your group.',
 'request.create':'Request sent to the overseer.','request.respond':'Response sent.','request.reply':'Reply sent.','request.withdraw':'Request withdrawn.',
 'capability.grant':'Role assigned.','capability.end':'Role ended.'};
const TABS:Tab[]=['overview','progress','goals','students','care','calendar','talk','plan','roles'];

class RequestError extends Error{constructor(message:string,readonly status:number){super(message);}}

export default function OurGroup(){
 const [group,setGroup]=useState('');
 const [tab,setTab]=useState<Tab>('overview');
 // The old Gospel Planning address redirects here with ?section=plan (or roles).
 useEffect(()=>{const s=new URLSearchParams(window.location.search).get('section');if(s&&(TABS as string[]).includes(s))setTab(s as Tab);},[]);
 return <ConfirmProvider><GroupWorkspace key={group} group={group} setGroup={setGroup} tab={tab} setTab={setTab}/></ConfirmProvider>;
}

function GroupWorkspace({group,setGroup,tab,setTab}:{group:string;setGroup:(id:string)=>void;tab:Tab;setTab:(tab:Tab)=>void}){
 const [data,setData]=useState<GroupResponse|null>(null),[error,setError]=useState<RequestError|null>(null);
 const [leaders,setLeaders]=useState<Leaders|null>(null),[leadersError,setLeadersError]=useState<string|null>(null);
 const [week,setWeek]=useState('');
 const [activeSaves,setActiveSaves]=useState(0),[notice,setNotice]=useState<Notice>(null);
 const busy=activeSaves>0;
 const sequence=useRef(0),leaderSequence=useRef(0);
 const pending=useRef(new Map<string,{requestId:string;sending:boolean}>());

 const load=useCallback(async()=>{
  const id=++sequence.current;
  try{
   const response=await fetch('/api/group-goals'+(group?'?group='+encodeURIComponent(group):''),{cache:'no-store'});
   const result=await response.json().catch(()=>null);
   if(id!==sequence.current)return;
   if(!response.ok){
    if(response.status===401||response.status===403)setData(null);
    setError(new RequestError(result?.error??'Our Group is unavailable.',response.status));return;
   }
   if(!result?.me||!Array.isArray(result.groups)){setError(new RequestError('The server response could not be read. Please refresh.',response.status));return;}
   setData(result as GroupResponse);setError(null);
  }catch{if(id===sequence.current)setError(new RequestError('Could not reach the server. Check your connection and try again.',0));}
 },[group]);
 const loadLeaders=useCallback(async(target:string)=>{
  if(!target)return;
  const id=++leaderSequence.current;
  try{
   const response=await fetch('/api/gospel-planning?week='+encodeURIComponent(target)+(group?'&group='+encodeURIComponent(group):''),{cache:'no-store'});
   const result=await response.json().catch(()=>null);
   if(id!==leaderSequence.current)return;
   if(!response.ok||!result?.me){setLeaders(null);setLeadersError(result?.error??'The Gospel plan did not load. Refresh to try again.');return;}
   setLeaders(result as Leaders);setLeadersError(null);
  }catch{if(id===leaderSequence.current)setLeadersError('Could not reach the server for the Gospel plan. Check your connection.');}
 },[group]);
 useEffect(()=>{setWeek(mondayOf(vegasDay()));},[]);
 // Refresh when the member comes back to the page (og-f28), not on a timer.
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 useEffect(()=>{
  if(!week)return;
  void loadLeaders(week);
  const refresh=()=>{if(document.visibilityState==='visible')void loadLeaders(week);};
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[week,loadLeaders]);
 useEffect(()=>{if(!notice||notice.tone!=='success')return;const t=setTimeout(()=>setNotice(null),5000);return()=>clearTimeout(t);},[notice]);

 const send:Send=useCallback(async(op,input,quiet)=>{
  if(!data)return false;
  const fingerprint=JSON.stringify([data.me.id,data.me.groupId,data.me.unitId,op,input]);
  const attempt=pending.current.get(fingerprint)??{requestId:newRequestId(),sending:false};
  if(attempt.sending)return false;
  attempt.sending=true;
  pending.current.set(fingerprint,attempt);
  if(!quiet){setActiveSaves(count=>count+1);setNotice(null);}
  try{
   const response=await fetch('/api/group-goals/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op,requestId:attempt.requestId,...input})});
   const result=await response.json().catch(()=>null);
   if(!response.ok){
    if(response.status>=400&&response.status<500)pending.current.delete(fingerprint);
    if(response.status===401||response.status===403){sequence.current++;setData(null);}
    setNotice({tone:response.status===409?'warning':'danger',text:result?.error??'This could not be saved.'});
    if([401,403,409].includes(response.status))await load();
    return false;
   }
   if(!isSavedReceipt(result))throw new Error('Missing command receipt');
   if(!quiet)setNotice({tone:'success',text:saved[op]??'Saved.'});
   await load();
   pending.current.delete(fingerprint);
   return true;
  }catch{setNotice({tone:'danger',text:'The save could not be confirmed. Retry the unchanged form or refresh to check.'});return false;}
  finally{attempt.sending=false;if(!quiet)setActiveSaves(count=>count-1);}
 },[data,load]);

 const leaderPending=useRef<{fingerprint:string;requestId:string}|null>(null),leaderSubmitting=useRef(false);
 const sendLeader:LeaderSend=useCallback(async(action,payload)=>{
  if(!leaders||leaderSubmitting.current)return false;
  const fields=group&&GROUP_SCOPED.includes(action)?{...payload,groupId:group}:payload;
  const fingerprint=JSON.stringify([leaders.me.id,leaders.me.groupId,week,action,fields]);
  if(leaderPending.current?.fingerprint!==fingerprint)leaderPending.current={fingerprint,requestId:newRequestId()};
  leaderSubmitting.current=true;setActiveSaves(c=>c+1);setNotice(null);
  try{
   const response=await fetch('/api/gospel-planning/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,requestId:leaderPending.current.requestId,payload:fields})});
   const result=await response.json().catch(()=>null);
   if(!response.ok){
    if(response.status>=400&&response.status<500)leaderPending.current=null;
    setNotice({tone:response.status===409?'warning':'danger',text:result?.error??'This could not be saved.'});
    if([401,403,409].includes(response.status))await loadLeaders(week);
    return false;
   }
   if(!isCommandReceipt(result))throw new Error('Missing command receipt');
   leaderPending.current=null;setNotice({tone:'success',text:leaderSaved[action]??'Saved.'});await loadLeaders(week);return true;
  }catch{setNotice({tone:'danger',text:'The save could not be confirmed. Retry the unchanged form or refresh to check.'});return false;}
  finally{leaderSubmitting.current=false;setActiveSaves(c=>c-1);}
 },[leaders,group,week,loadLeaders]);

 const tabs=useMemo<Tab[]>(()=>TABS.filter(t=>t!=='roles'||leaders?.me.manager),[leaders?.me.manager]);
 const current=tabs.includes(tab)?tab:'overview';
 const swipe=useSwipeTabs(tabs,current,setTab);
 // Keep the chosen section in view inside its row.
 const sections=useRef<HTMLDivElement>(null);
 useEffect(()=>{sections.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'center'});},[current]);
 const controls=useMemo(()=>({title:'Our Group',
  left:{label:'Overview',icon:'target' as const,onClick:()=>setTab('overview'),active:current==='overview'},
  right:{label:'Talk',icon:'chat' as const,onClick:()=>setTab('talk'),active:current==='talk'},
  more:([['progress','clock'],['goals','clipboard'],['students','people'],['care','heart'],['calendar','calendar'],['plan','clipboard'],...(leaders?.me.manager?[['roles','more']]:[])] as [Tab,'clock'|'clipboard'|'people'|'heart'|'calendar'|'more'][])
   .map(([t,icon])=>({label:tabLabel[t],icon,onClick:()=>setTab(t),active:current===t}))}),[current,setTab,leaders?.me.manager]);

 if(!data)return <main className="ui-main ui-narrow gg-app">
  <FrameControls {...controls}/>
  <PageHeading eyebrow="Our Group" title="Growing together" lede="Your group's goals, students, care, calendar, plan and encouragement."/>
  <EmptyState icon={<Target/>} title={error?'Not available right now':'Opening your group'} role={error?'alert':'status'}
   action={<div className="gg-actions">
    {error&&error.status!==401&&error.status!==403&&<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>}
    {error?.status===401&&<a className="ui-button" href={signInTo('group-goals')}>Sign in</a>}
    {error&&group&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>setGroup('')}>Return to my group</button>}
    <a className="ui-button ui-button-secondary" href="/members">Return to LV Zion Home</a>
   </div>}>
   <span className="gg-loading-status" data-tone={error?'warning':undefined}>{error?.message??'Opening your group…'}</span>
  </EmptyState>
 </main>;

 const me=data.me;
 const where=me.groupId?[me.groupName,me.inGroup?(me.unitName??'No unit'):'Group you lead'].filter(Boolean).join(' · '):'Not placed in a group yet';
 const heading={eyebrow:current==='overview'?dayLabel(data.today):undefined,title:headings[current]};
 const full={...data,hub:data.hub??EMPTY_HUB};
 const needsHub=current==='students'||current==='care'||current==='calendar';
 const onWeek=(next:string)=>{if(next===week)return;leaderSequence.current++;setLeaders(null);setWeek(next);};

 return <NoticeContext.Provider value={notice}>
  <main className="ui-main gg-app" data-gg-viewer={me.id}>
   <FrameControls {...controls}/>
   <PageHeading eyebrow={heading.eyebrow} title={heading.title} lede={where}/>
   <div className="gg-switchers">
    <div className="ui-segmented gg-sections" role="group" aria-label="Section" ref={sections}>
     {tabs.map(t=><button type="button" key={t} aria-pressed={current===t} aria-label={tabLabel[t]} onClick={()=>setTab(t)}>{tabShort[t]??tabLabel[t]}</button>)}
    </div>
    {data.groups.length>1&&<Picker label="Group" hideLabel value={group||me.groupId||''} disabled={busy}
     options={data.groups.map(g=>({value:g.id,label:g.name+(g.own?' (my group)':g.leader?' (I lead)':'')}))}
     onChange={v=>setGroup(v===me.ownGroupId?'':v)}/>}
   </div>
   {notice&&<p role="status" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>}
   {error&&<p role="alert" className="ui-notice" data-tone="warning">{error.message} The screen shows the last loaded version.</p>}
   {data.hubError&&(needsHub||current==='overview')&&<p role="alert" className="ui-notice" data-tone="warning">{data.hubError}</p>}
   <div id="gg-panel" key={[me.id,me.groupId,me.unitId].join('/')} role="region" aria-label={tabLabel[current]} {...swipe}>
    {!me.groupId&&current!=='roles'?<Empty title="Not in a group yet.">Our Group opens once a leader places you in a group.</Empty>
     :current==='overview'?<Overview data={full} send={send} busy={busy} go={setTab}/>
     :current==='progress'?<Progress data={full} send={send} busy={busy}/>
     :current==='goals'?<Goals data={full} send={send} busy={busy}/>
     :needsHub&&!data.hub?<Empty title="This part did not load.">Refresh to try again.</Empty>
     :current==='students'?<Students data={full} send={send} busy={busy}/>
     :current==='care'?<Care data={full} send={send} busy={busy} prayersEnabled={data.prayersEnabled===true&&!error}/>
     :current==='calendar'?<Calendar data={full} send={send} busy={busy}/>
     :current==='talk'?<Talk data={full} send={send} busy={busy}/>
     :current==='plan'?<GospelPlan data={leaders} error={leadersError} week={week} onWeek={onWeek} send={sendLeader} busy={busy}/>
     :<GospelRoles data={leaders} error={leadersError} send={sendLeader} busy={busy}/>}
   </div>
  </main>
 </NoticeContext.Provider>;
}
