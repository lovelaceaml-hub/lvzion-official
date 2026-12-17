'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../../../components/app-frame';
import Progress from '../../../components/group-goals/progress';
import Goals from '../../../components/group-goals/goals';
import Talk from '../../../components/group-goals/talk';
import Overview from '../../../components/group-goals/overview';
import Students from '../../../components/group-goals/students';
import Care from '../../../components/group-goals/care';
import Calendar from '../../../components/group-goals/calendar';
import {NoticeContext,newRequestId,type Notice} from '../../../components/gospel-planning/shared';
import type {Send,Tab} from '../../../components/group-goals/shared';
import {Target} from '../../../components/home-icons';
import {EmptyState,PageHeading} from '../../../components/ui-kit';
import '../../../components/gospel-planning/gospel-planning.css';
import '../../../components/group-goals/group-goals.css';
import {dayLabel,isSavedReceipt,type AnyOp,type FullWorkspace} from '../../../lib/group-goals/contract';
import {useSwipeTabs} from '../../../lib/use-swipe-tabs';
import {signInTo} from '../../../lib/sign-in-return';

const TABS:Tab[]=['overview','progress','goals','students','care','calendar','talk'];
const tabLabel:Record<Tab,string>={overview:'Overview',progress:'Progress',goals:'Goals',students:'Students',care:'Care',calendar:'Calendar',talk:'Talk'};
const headings:Record<Tab,string>={overview:'Our group',progress:'Our progress',goals:'Goals',students:'Bible study students',care:'Prayer and care',calendar:'Calendar',talk:'Talk together'};
const saved:Partial<Record<AnyOp,string>>={'student.save':'Student saved.','student.archive':'Removed from the list.','care.save':'Saved. Your group can now help.',
 'care.status':'Updated.','care.assign':'Assigned.','care.remove':'Removed.','service.create':'Service added.','service.cancel':'Service removed.',
 'attendance.mark':'Attendance saved.','event.save':'Event saved.','event.cancel':'Event cancelled.','log.save':'Saved. Thank you for your hard work!','log.delete':'Entry removed.',
 'goal.save':'Goal saved.','goal.end':'Goal ended.','post.create':'Posted.','post.edit':'Message updated.','post.delete':'Message removed.'};
const REFRESH_MS=30000;

class RequestError extends Error{constructor(message:string,readonly status:number){super(message);}}

export default function GroupGoals(){
 const [group,setGroup]=useState('');
 const [tab,setTab]=useState<Tab>('overview');
 return <GroupWorkspace key={group} group={group} setGroup={setGroup} tab={tab} setTab={setTab}/>;
}

function GroupWorkspace({group,setGroup,tab,setTab}:{
 group:string;setGroup:(id:string)=>void;tab:Tab;setTab:(tab:Tab)=>void;
}){
 const [data,setData]=useState<FullWorkspace|null>(null),[error,setError]=useState<RequestError|null>(null);
 const [activeSaves,setActiveSaves]=useState(0),[notice,setNotice]=useState<Notice>(null);
 const busy=activeSaves>0;
 const sequence=useRef(0);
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
   if(!result?.me||!Array.isArray(result.groups)){
    setError(new RequestError('The server response could not be read. Please refresh.',response.status));return;
   }
   setData(result as FullWorkspace);setError(null);
  }catch{if(id===sequence.current)setError(new RequestError('Could not reach the server. Check your connection and try again.',0));}
 },[group]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(document.visibilityState==='visible')void load();};
  const timer=window.setInterval(refresh,REFRESH_MS);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);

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

 const swipe=useSwipeTabs(TABS,tab,setTab);
 const controls=useMemo(()=>({title:'Our Group',
  left:{label:'Overview',icon:'target' as const,onClick:()=>setTab('overview'),active:tab==='overview'},
  right:{label:'Talk',icon:'chat' as const,onClick:()=>setTab('talk'),active:tab==='talk'},
  more:([['progress','clock'],['goals','clipboard'],['students','people'],['care','heart'],['calendar','calendar']] as const).map(([t,icon])=>({label:tabLabel[t],icon,onClick:()=>setTab(t),active:tab===t}))}),[tab]);

 if(!data)return <main className="ui-main ui-narrow gp-app gg-app">
  <FrameControls {...controls}/>
  <PageHeading eyebrow="Our Group" title="Growing together" lede="Your group's goals, students, care, calendar and encouragement."/>
  <div className="ui-glass gp-loading">
   <EmptyState icon={<Target/>} title={error?'Not available right now':'Opening your group'}
    action={<div className="gp-actions">
     {error&&error.status!==401&&error.status!==403&&<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>}
     {error?.status===401&&<a className="ui-button" href={signInTo('group-goals')}>Sign in</a>}
     {error&&group&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>setGroup('')}>Return to my group</button>}
     <a className="ui-button ui-button-secondary" href="/members">Return to LV Zion Home</a>
    </div>}>
    <span role="status" className="gp-loading-status" data-tone={error?'warning':undefined}>{error?.message??'Opening your group…'}</span>
   </EmptyState>
  </div>
 </main>;

 const me=data.me;
 const where=me.groupId?[me.groupName,me.inGroup?(me.unitName??'No unit'):'Group you lead'].filter(Boolean).join(' · '):'Not placed in a group yet';
 const heading={eyebrow:tab==='overview'?dayLabel(data.today):'Our Group',title:headings[tab]};

 return <NoticeContext.Provider value={notice}>
  <main className="ui-main gp-app gg-app" data-gg-viewer={me.id}>
   <FrameControls {...controls}/>
   <PageHeading eyebrow={heading.eyebrow} title={heading.title} lede={where}/>
   <div className="ui-tabs gp-tabs gg-tabs" role="tablist" aria-label="Our Group sections">
    {TABS.map(t=><button key={t} type="button" role="tab" id={'gg-tab-'+t} aria-controls="gg-panel" aria-selected={tab===t} className="ui-tab" onClick={()=>setTab(t)}>{tabLabel[t]}</button>)}
   </div>
   {data.groups.length>1&&<label className="ui-glass gp-group-choice"><span>Group</span><select className="ui-input" value={group||me.groupId||''} onChange={e=>{setGroup(e.target.value===me.ownGroupId?'':e.target.value);}}>
    {data.groups.map(g=><option key={g.id} value={g.id}>{g.name}{g.own?' (my group)':g.leader?' (I lead)':''}</option>)}</select></label>}
   {notice&&<p role="status" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>}
   {error&&<p role="alert" className="ui-notice" data-tone="warning">{error.message} The screen shows the last loaded version.</p>}
   <div id="gg-panel" key={[me.id,me.groupId,me.unitId].join('/')} role="tabpanel" aria-labelledby={'gg-tab-'+tab} {...swipe}>
    {!me.groupId?<div className="ui-glass gp-card"><EmptyState icon={<Target/>} title="Not in a group yet">Our Group opens once a leader places you in a group.</EmptyState></div>
     :tab==='overview'?<Overview data={data} send={send} busy={busy} go={setTab}/>
     :tab==='progress'?<Progress data={data} send={send} busy={busy}/>
     :tab==='goals'?<Goals data={data} send={send} busy={busy}/>
     :tab==='students'?<Students data={data} send={send} busy={busy}/>
     :tab==='care'?<Care data={data} send={send} busy={busy}/>
     :tab==='calendar'?<Calendar data={data} send={send} busy={busy}/>
     :<Talk data={data} send={send} busy={busy}/>}
   </div>
  </main>
 </NoticeContext.Provider>;
}
