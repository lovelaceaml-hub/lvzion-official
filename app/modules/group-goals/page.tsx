'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../../../components/app-frame';
import Progress from '../../../components/group-goals/progress';
import Goals from '../../../components/group-goals/goals';
import Talk from '../../../components/group-goals/talk';
import {NoticeContext,newRequestId,type Notice} from '../../../components/gospel-planning/shared';
import type {Send} from '../../../components/group-goals/shared';
import {Target} from '../../../components/home-icons';
import {EmptyState,PageHeading} from '../../../components/ui-kit';
import '../../../components/gospel-planning/gospel-planning.css';
import '../../../components/group-goals/group-goals.css';
import {dayLabel,type Op,type Workspace} from '../../../lib/group-goals/contract';
import {useSwipeTabs} from '../../../lib/use-swipe-tabs';

type Tab='progress'|'goals'|'talk';
const TABS:Tab[]=['progress','goals','talk'];
const tabLabel:Record<Tab,string>={progress:'Progress',goals:'Goals',talk:'Talk'};
const saved:Partial<Record<Op,string>>={'log.save':'Saved. Thank you for your hard work!','log.delete':'Entry removed.',
 'goal.save':'Goal saved.','goal.end':'Goal ended.','post.create':'Posted.','post.edit':'Message updated.','post.delete':'Message removed.'};
const REFRESH_MS=30000;

class RequestError extends Error{constructor(message:string,readonly status:number){super(message);}}

export default function GroupGoals(){
 const [data,setData]=useState<Workspace|null>(null),[error,setError]=useState<RequestError|null>(null);
 const [tab,setTab]=useState<Tab>('progress'),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 // '' means the member's own group; otherwise a group they lead by appointment.
 const [group,setGroup]=useState('');
 const sequence=useRef(0);

 const load=useCallback(async()=>{
  const id=++sequence.current;
  try{
   const response=await fetch('/api/group-goals'+(group?'?group='+encodeURIComponent(group):''),{cache:'no-store'});
   const result=await response.json().catch(()=>({error:'The server response could not be read. Please refresh.'}));
   if(id!==sequence.current)return;
   if(!response.ok){
    if(response.status===401||response.status===403)setData(null);
    setError(new RequestError(result.error??'Group Goals is unavailable.',response.status));return;
   }
   setData(result as Workspace);setError(null);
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
  if(!quiet){setBusy(true);setNotice(null);}
  try{
   const response=await fetch('/api/group-goals/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({op,requestId:newRequestId(),...input})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok){
    setNotice({tone:response.status===409?'warning':'danger',text:result.error??'This could not be saved.'});
    if([401,403,409].includes(response.status))await load();
    return false;
   }
   if(!quiet)setNotice({tone:'success',text:saved[op]??'Saved.'});
   await load();return true;
  }catch{setNotice({tone:'danger',text:'Could not reach the server. Refresh to check whether your change was saved.'});return false;}
  finally{if(!quiet)setBusy(false);}
 },[load]);

 const swipe=useSwipeTabs(TABS,tab,setTab);
 const controls=useMemo(()=>({title:'Group Goals',
  left:{label:'Progress',icon:'target' as const,onClick:()=>setTab('progress'),active:tab==='progress'},
  right:{label:'Talk',icon:'chat' as const,onClick:()=>setTab('talk'),active:tab==='talk'},
  more:[{label:'Goals',icon:'clipboard' as const,onClick:()=>setTab('goals'),active:tab==='goals'}]}),[tab]);

 if(!data)return <main className="ui-main ui-narrow gp-app gg-app">
  <FrameControls {...controls}/>
  <PageHeading eyebrow="Group Goals" title="Growing together" lede="Your group's goals, progress and encouragement."/>
  <div className="ui-glass gp-loading">
   <EmptyState icon={<Target/>} title={error?'Not available right now':'Opening your group'}
    action={<div className="gp-actions">
     {error&&error.status!==401&&error.status!==403&&<button type="button" className="ui-button" onClick={()=>{void load();}}>Try again</button>}
     {error?.status===401&&<a className="ui-button" href="/sign-in">Sign in</a>}
     <a className="ui-button ui-button-secondary" href="/members">Return to LV Zion Home</a>
    </div>}>
    <span role="status" className="gp-loading-status" data-tone={error?'warning':undefined}>{error?.message??'Opening your group goals…'}</span>
   </EmptyState>
  </div>
 </main>;

 const me=data.me;
 const where=me.groupId?[me.groupName,me.inGroup?(me.unitName??'No unit'):'Group you lead'].filter(Boolean).join(' · '):'Not placed in a group yet';
 const heading=tab==='progress'?{eyebrow:dayLabel(data.today),title:'Our progress'}:tab==='goals'?{eyebrow:'Group Goals',title:'Goals'}:{eyebrow:'Group Goals',title:'Talk together'};

 return <NoticeContext.Provider value={notice}>
  <main className="ui-main gp-app gg-app" data-gg-viewer={me.id}>
   <FrameControls {...controls}/>
   <PageHeading eyebrow={heading.eyebrow} title={heading.title} lede={where}/>
   <div className="ui-tabs gp-tabs" role="tablist" aria-label="Group Goals sections">
    {TABS.map(t=><button key={t} type="button" role="tab" id={'gg-tab-'+t} aria-controls="gg-panel" aria-selected={tab===t} className="ui-tab" onClick={()=>setTab(t)}>{tabLabel[t]}</button>)}
   </div>
   {data.groups.length>1&&<label className="ui-glass gp-group-choice"><span>Group</span><select className="ui-input" value={group||me.groupId||''} onChange={e=>{setGroup(e.target.value===me.ownGroupId?'':e.target.value);}}>
    {data.groups.map(g=><option key={g.id} value={g.id}>{g.name}{g.own?' (my group)':g.leader?' (I lead)':''}</option>)}</select></label>}
   {notice&&<p role="status" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>}
   {error&&<p role="alert" className="ui-notice" data-tone="warning">{error.message} The screen shows the last loaded version.</p>}
   <div id="gg-panel" role="tabpanel" aria-labelledby={'gg-tab-'+tab} {...swipe}>
    {!me.groupId?<div className="ui-glass gp-card"><EmptyState icon={<Target/>} title="Not in a group yet">Group Goals opens once a leader places you in a group.</EmptyState></div>
     :tab==='progress'?<Progress data={data} send={send} busy={busy}/>
     :tab==='goals'?<Goals data={data} send={send} busy={busy}/>
     :<Talk data={data} send={send} busy={busy}/>}
   </div>
  </main>
 </NoticeContext.Provider>;
}
