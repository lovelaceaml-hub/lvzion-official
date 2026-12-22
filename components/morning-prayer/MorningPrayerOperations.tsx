'use client';
import Picker from '../picker';
import {useEffect,useState} from 'react';
import {scheduleCandidates,vegasToday,vegasInstant} from '../../lib/morning-prayer/time';
import {CalendarDays,Clock3,Pencil,ShieldCheck} from '../home-icons';
import {IconBox,SearchField,initialsOf} from '../ui-kit';
import css from './morning-prayer.module.css';
import {CardSummary} from './parts';
import {dayLabel,lines,WorkMissionRequestError} from './shared';
import type {Capability,Kind,ManageArea,Material,Occurrence,WorkMissionRequests,Workspace} from './shared';

type Member={id:string;name:string;status:string;placement:string;enabled:boolean;capabilities:Capability[];hostEligible:boolean;moduleAccess:boolean};
type TeamLeader={id:string;name:string;appointed:boolean;canAppoint:boolean;signInReady:boolean;accountLinked:boolean};
type Roster={ownerId:string;version:number;members:Member[];teamLeaders?:TeamLeader[]};
const CAPS:Capability[]=['view_schedule','join_gathering','view_materials','volunteer_host','review_requests','manage_schedule','edit_materials','publish_materials'];
const CAP_LABELS:Record<Capability,string>={
 view_schedule:'View schedule',join_gathering:'Join meetings',view_materials:'Read materials',volunteer_host:'Volunteer to host',
 review_requests:'Review host requests',manage_schedule:'Manage schedule',edit_materials:'Edit materials',publish_materials:'Publish materials'
};
const CAP_DESCRIPTIONS:Record<Capability,string>={
 view_schedule:'View gathering times and personal requests',
 join_gathering:'Open verified Zoom access during meeting window',
 view_materials:'Read published PWP and daily readings',
 volunteer_host:'Request available hosting dates',
 review_requests:'Approve or decline hosting requests',
 manage_schedule:'Configure the schedule and assign hosts',
 edit_materials:'Prepare source-checked drafts',
 publish_materials:'Publish reviewed material versions'
};
const PRESETS:Record<string,Capability[]>={
 'Member':['view_schedule','join_gathering','view_materials'],
 'Host':['view_schedule','join_gathering','view_materials','volunteer_host'],
 'Coordinator':['view_schedule','join_gathering','view_materials','review_requests','manage_schedule'],
 'Reading editor':['view_schedule','view_materials','edit_materials'],
 'Publisher':['view_schedule','view_materials','publish_materials']
};
const WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
/** Saves one write, then refreshes. Resolves true only when the refreshed workspace confirms it. */
type Save=(path:string,payload:unknown,success:string)=>Promise<boolean>;
type Panel={visible:boolean;data:Workspace;busy:boolean;save:Save;future:Occurrence[];versioned:(action:Record<string,unknown>)=>unknown;onNotice:(message:string)=>void};

function useOwnerRoster(version:number,requests:WorkMissionRequests){
 const [roster,setRoster]=useState<Roster|null>(null),[denied,setDenied]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  void (async()=>{
   try{
    const value=await requests.get<Roster>('/api/morning-prayer/access',{signal:controller.signal},'Member permissions could not be loaded.');
    if(!controller.signal.aborted){setDenied(false);setError('');setRoster(value);}
   }catch(e){if(!controller.signal.aborted){setRoster(null);if(e instanceof WorkMissionRequestError&&e.status===403){setDenied(true);setError('');}else setError(e instanceof Error?e.message:'Permission service unavailable.');}}
  })();
  return()=>controller.abort();
 },[version,requests]);
 return {roster,denied,error};
}

/**
 * Owner and manager tools below the main Manage sections. Each panel stays mounted while hidden,
 * so its draft input survives switching between Manage sections.
 */
export default function MorningPrayerOperations({requests,data,area,onOwnerAccess,onReload,onNotice}:{
 requests:WorkMissionRequests;data:Workspace;area?:ManageArea;onOwnerAccess?:(allowed:boolean)=>void;onReload:()=>Promise<boolean>;onNotice:(message:string)=>void;
}){
 const allowed=(cap:Capability)=>data.capabilities.includes(cap);
 const manage=allowed('manage_schedule');
 const {roster,denied,error:rosterError}=useOwnerRoster(data.version,requests);
 useEffect(()=>{onOwnerAccess?.(!!roster&&!denied);},[roster,denied,onOwnerAccess]);
 const [busy,setBusy]=useState(false);
 const save:Save=async(path,payload,success)=>{
  if(busy)return false;
  setBusy(true);
  try{
   await requests.post(path,payload,'Action could not be saved.');
   const refreshed=await onReload();
   onNotice(refreshed?success:'Change accepted. Refresh to confirm the result.');
   return refreshed;
  }catch(e){onNotice(e instanceof Error?e.message:'Unable to save your changes.');await onReload().catch(()=>{});return false;}
  finally{setBusy(false);}
 };
 const panel={data,busy,save,onNotice,
  future:data.occurrences.filter(x=>x.kind==='gathering'&&x.date>=vegasToday()),
  versioned:(action:Record<string,unknown>)=>({key:crypto.randomUUID(),expectedVersion:data.version,action})};
 return <div>
  <BulkSchedule {...panel} visible={area==='schedule'&&manage}/>
  <Reschedule {...panel} visible={area==='schedule'&&manage}/>
  <MeetingAccess {...panel} visible={area==='schedule'&&manage}/>
  <HostPause {...panel} visible={area==='schedule'&&manage}/>
  <RevisionEditor {...panel} visible={area==='materials'&&allowed('edit_materials')}/>
  <MemberAccess {...panel} visible={area==='people'&&!denied} roster={roster} rosterError={rosterError}/>
 </div>;
}

function BulkSchedule({visible,data,busy,save,onNotice}:Panel){
 const [from,setFrom]=useState(vegasToday()),[until,setUntil]=useState(vegasToday());
 const [weekdays,setWeekdays]=useState<number[]>([]),[kind,setKind]=useState<Kind>('gathering');
 const [start,setStart]=useState('07:00'),[end,setEnd]=useState('07:30');
 const [planned,setPlanned]=useState<ReturnType<typeof scheduleCandidates>>([]),[acknowledged,setAcknowledged]=useState(false);
 if(!visible)return null;
 /** Any input change discards the reviewed date list. */
 const change=<T,>(set:(value:T)=>void)=>(value:T)=>{set(value);setPlanned([]);};
 function previewDates(){
  setPlanned([]);setAcknowledged(false);
  try{const list=scheduleCandidates(from,until,weekdays,start,end,kind);setPlanned(list);onNotice('Review '+list.length+' exact dates before saving. All new dates remain unverified.');}
  catch(e){onNotice(e instanceof Error?e.message:'Choose a valid schedule.');}
 }
 return <details className={css.disclosure} data-testid="wm-bulk-schedule">
  <CardSummary icon={<CalendarDays size={22}/>} title="Add several dates"/><div className={css.disclosureBody}>
   <p className={css.quiet}>Choose a date range and weekdays, then review the dates.</p>
   <div className={css.two}>
    <label className="ui-field">First date<input className="ui-input" type="date" value={from} min={vegasToday()} onChange={e=>change(setFrom)(e.target.value)}/></label>
    <label className="ui-field">Last date<input className="ui-input" type="date" value={until} min={from} onChange={e=>change(setUntil)(e.target.value)}/></label>
   </div>
   <p className={css.quiet}>Select the weekdays that are really scheduled (up to 180 days ahead).</p>
   <fieldset className={css.fieldset}><legend>Gathering weekdays</legend><div className={css.checkList}>{WEEKDAYS.map((day,n)=>
    <label key={day} className={css.check}><input type="checkbox" checked={weekdays.includes(n)} onChange={e=>change(setWeekdays)(e.target.checked?[...weekdays,n]:weekdays.filter(x=>x!==n))}/><span>{day}</span></label>)}</div>
   </fieldset>
   <div className={css.two}>
    <label className="ui-field">Starts (Las Vegas)<input className="ui-input" type="time" value={start} onChange={e=>change(setStart)(e.target.value)}/></label>
    <label className="ui-field">Ends (Las Vegas)<input className="ui-input" type="time" value={end} onChange={e=>change(setEnd)(e.target.value)}/></label>
   </div>
   <Picker label="Type" value={kind} disabled={busy} onChange={value=>change(setKind)(value as Kind)}
    options={[{value:'gathering',label:'Zoom gathering'},{value:'app_day',label:'Pray Daily app day, no Zoom'},{value:'cancelled',label:'No gathering / cancelled'}]}/>
   <button className="ui-button ui-button-secondary" onClick={previewDates}>Preview selected dates</button>
   {planned.length>0&&<div className={css.preview} aria-live="polite">
    <strong>{planned.length} proposed dates</strong>
    <div className={css.dates}>{planned.map(x=><span key={x.date}>{dayLabel(x.date)}</span>)}</div>
    <p>New dates will be saved as <strong>Unverified</strong>. Existing dates are never overwritten; any conflict rejects the entire batch.</p>
    <label className={css.check}><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/>I verified this selected range against the official schedule.</label>
    <button className="ui-button" disabled={!acknowledged||busy} onClick={()=>void save('/api/morning-prayer/batch',{expectedVersion:data.version,key:crypto.randomUUID(),occurrences:planned},
     'Dates saved. Review each date before enabling participation.').then(saved=>{if(saved){setPlanned([]);setAcknowledged(false);}})}>Save {planned.length} dates</button>
   </div>}
  </div>
 </details>;
}

function Reschedule({visible,busy,save,future,versioned,onNotice}:Panel){
 const [moveId,setMoveId]=useState(''),[moveDate,setMoveDate]=useState(vegasToday());
 const [moveStart,setMoveStart]=useState('07:00'),[moveEnd,setMoveEnd]=useState('07:30'),[confirmed,setConfirmed]=useState(false);
 if(!visible)return null;
 /** Any input change requires the coordinator confirmation again. */
 const change=(set:(value:string)=>void)=>(value:string)=>{set(value);setConfirmed(false);};
 function saveMove(){
  try{
   const startsAt=vegasInstant(moveDate,moveStart),endsAt=vegasInstant(moveDate,moveEnd);
   if(Date.parse(endsAt)<=Date.parse(startsAt))throw new Error('The end time must follow the start time.');
   void save('/api/morning-prayer/command',versioned({type:'schedule',mode:'move',occurrenceId:moveId,startsAt,endsAt}),
    'Gathering rescheduled. Verify its date/time again, then re-confirm the host and Zoom link.').then(saved=>{if(saved)setConfirmed(false);});
  }catch(e){onNotice(e instanceof Error?e.message:'Choose a valid time.');}
 }
 return <details className={css.disclosure} data-testid="wm-reschedule">
  <CardSummary icon={<Clock3 size={22}/>} title="Change a gathering time"/><div className={css.disclosureBody}>
   <p className={css.quiet}>Confirm the new time afterward. The host and meeting link will need to be checked again.</p>
   <Picker label="Scheduled occurrence" value={moveId} disabled={busy} onChange={change(setMoveId)}
    options={[{value:'',label:'Select a future occurrence'},...future.map(o=>({value:o.id,label:dayLabel(o.date)+' · '+o.host}))]}/>
   <div className={css.two}>
    <label className="ui-field">New Las Vegas date<input className="ui-input" type="date" min={vegasToday()} value={moveDate} onChange={e=>change(setMoveDate)(e.target.value)}/></label>
    <label className="ui-field">New start<input className="ui-input" type="time" value={moveStart} onChange={e=>change(setMoveStart)(e.target.value)}/></label>
   </div>
   <label className="ui-field">New end<input className="ui-input" type="time" value={moveEnd} onChange={e=>change(setMoveEnd)(e.target.value)}/></label>
   <label className={css.check}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirmed the new time with the gathering coordinator.</label>
   <button className="ui-button" disabled={!moveId||!confirmed||busy} onClick={saveMove}>Save rescheduled date</button>
  </div>
 </details>;
}

function MeetingAccess({visible,data,busy,save,future,versioned}:Panel){
 const [windowMinutes,setWindowMinutes]=useState(String(data.joinWindowMinutes??30));
 const [seriesUrl,setSeriesUrl]=useState(''),[seriesVerified,setSeriesVerified]=useState(false);
 const [occurrence,setOccurrence]=useState(''),[url,setUrl]=useState(''),[sourceVerified,setSourceVerified]=useState(false);
 useEffect(()=>{setWindowMinutes(String(data.joinWindowMinutes??30));},[data.joinWindowMinutes]);
 if(!visible)return null;
 const minutes=Number(windowMinutes),validWindow=Number.isInteger(minutes)&&minutes>=0&&minutes<=30;
 const windowSet=data.joinWindowMinutes!==null&&data.joinWindowMinutes!==undefined;
 const series=data.seriesMeeting;
 const state=data.meetingStates?.find(x=>x.occurrenceId===occurrence);
 const canSave=!busy&&!!occurrence&&sourceVerified&&!!url&&windowSet&&!!future.find(o=>o.id===occurrence)?.verified;
 const dateLine=!occurrence?'':state?.source==='stopped'?'Joining is stopped for this date.':state?.source==='date'?(state.configured?'This date uses its own link.':'This date has its own link, which needs saving again after the date changed.')
  :series?.set?'This date uses the recurring link.':'No recurring link is set, so this date cannot be joined yet.';
 return <details className={css.disclosure} data-testid="wm-meeting-access">
  <CardSummary icon={<ShieldCheck size={22}/>} title="Meeting link"/><div className={css.disclosureBody}>
   <p className={css.quiet}>Members see Join only on confirmed gatherings, from the joining window until the end time. The link is never shown on the page.</p>
   <label className="ui-field">Join window (0 to 30 minutes before start)<input className="ui-input" type="number" min="0" max="30" step="1" value={windowMinutes} onChange={e=>setWindowMinutes(e.target.value)}/></label>
   <button className="ui-button ui-button-secondary" disabled={busy||!validWindow} onClick={()=>void save('/api/morning-prayer/meeting',versioned({type:'set_window',windowMinutes:minutes}),'Joining window saved.')}>Save joining window</button>
   {!windowSet&&<p className={css.quiet}>Save a joining window first. Nobody can join until one is set.</p>}

   <h3 className={css.subhead}>Recurring Zoom link</h3>
   <p className={css.quiet} data-testid="wm-series-state">{series?.set?'Set. Every confirmed gathering uses it unless a date has its own link.':'Not set.'}</p>
   <label className="ui-field">Recurring Zoom join link<input className="ui-input" type="password" value={seriesUrl} autoComplete="off" spellCheck={false} placeholder="https://us02web.zoom.us/j/..." onChange={e=>{setSeriesUrl(e.target.value);setSeriesVerified(false);}}/></label>
   <label className={css.check}><input type="checkbox" checked={seriesVerified} onChange={e=>setSeriesVerified(e.target.checked)}/>I checked this is the gathering's current Zoom link.</label>
   <div className={css.actions}>
    <button className="ui-button" disabled={busy||!seriesUrl||!seriesVerified} onClick={()=>void save('/api/morning-prayer/meeting',versioned({type:'set_series_meeting',url:seriesUrl.trim()}),'Recurring link saved.')
     .then(saved=>{if(saved){setSeriesUrl('');setSeriesVerified(false);}})}>Save recurring link</button>
    <button className="ui-button ui-button-secondary" disabled={busy||!series?.set} onClick={()=>{
     if(window.confirm('Stop the recurring link? Dates without their own link can no longer be joined.'))void save('/api/morning-prayer/meeting',versioned({type:'stop_series_meeting'}),'Recurring link stopped.');
    }}>Stop recurring link</button>
   </div>

   <h3 className={css.subhead}>One date</h3>
   <Picker label="Upcoming gathering" value={occurrence} placeholder="Select a gathering" onChange={value=>{setOccurrence(value);setUrl('');setSourceVerified(false);}}
    options={future.map(o=>({value:o.id,label:dayLabel(o.date)+' · '+(o.verified?'Confirmed date':'Date to confirm')}))}/>
   {occurrence&&<p className={css.quiet} data-testid="wm-date-meeting-state">{dateLine}</p>}
   {occurrence&&<>
    <label className="ui-field">A different Zoom link for this date<input className="ui-input" type="password" value={url} autoComplete="off" spellCheck={false} placeholder="https://us02web.zoom.us/j/..." onChange={e=>{setUrl(e.target.value);setSourceVerified(false);}}/></label>
    <label className={css.check}><input type="checkbox" checked={sourceVerified} onChange={e=>setSourceVerified(e.target.checked)}/>I checked this link for this date.</label>
    <div className={css.actions}>
     <button className="ui-button" disabled={!canSave} onClick={()=>void save('/api/morning-prayer/meeting',versioned({type:'configure_meeting',occurrenceId:occurrence,url:url.trim()}),'Link saved for this date.')
      .then(saved=>{if(saved){setUrl('');setSourceVerified(false);}})}>Save link for this date</button>
     {state?.source!=='series'&&<button className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void save('/api/morning-prayer/meeting',versioned({type:'restore_meeting',occurrenceId:occurrence}),'This date uses the recurring link again.')}>Use the recurring link</button>}
     {state?.source!=='stopped'&&<button className="ui-button ui-button-secondary" disabled={busy} onClick={()=>{
      if(window.confirm('Stop joining for this date?'))void save('/api/morning-prayer/meeting',versioned({type:'revoke_meeting',occurrenceId:occurrence}),'Joining stopped for this date.');
     }}>Stop joining this date</button>}
    </div>
   </>}
  </div>
 </details>;
}

/** Pause one person's hosting, or resume it. Paused people cannot ask to host or be assigned. */
function HostPause({visible,data,busy,save,versioned}:Panel){
 const [chosen,setChosen]=useState('');
 if(!visible)return null;
 const paused=data.pausedHosts||[];
 return <details className={css.disclosure} data-testid="wm-host-pause">
  <CardSummary icon={<ShieldCheck size={22}/>} title="Who can host"/><div className={css.disclosureBody}>
   <p className={css.quiet}>Every active member placed in a group may ask to host, and each request still needs approval. Pause someone to stop their requests and assignments.</p>
   <Picker label="Member" value={chosen} placeholder="Choose a member" onChange={setChosen} options={data.eligibleHosts.map(h=>({value:h.id,label:h.name}))}/>
   <button className="ui-button ui-button-secondary" disabled={busy||!chosen} onClick={()=>void save('/api/morning-prayer/hosting',versioned({type:'pause_host',memberId:chosen}),'Hosting paused for this member.').then(ok=>{if(ok)setChosen('');})}>Pause hosting</button>
   {paused.length>0&&<ul className="ui-list" aria-label="Paused hosts">{paused.map(h=><li key={h.id} className="ui-row">
    <span className="ui-row-body"><strong>{h.name}</strong><small>Hosting paused</small></span>
    <button className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void save('/api/morning-prayer/hosting',versioned({type:'resume_host',memberId:h.id}),'Hosting resumed.')}>Resume</button>
   </li>)}</ul>}
  </div>
 </details>;
}

function RevisionEditor({visible,data,busy,save,versioned}:Panel){
 const [key,setKey]=useState(''),[title,setTitle]=useState(''),[summary,setSummary]=useState('');
 const [items,setItems]=useState(''),[source,setSource]=useState(''),[checked,setChecked]=useState(false);
 const catalog=data.materialCatalog||data.materials||[];
 if(!visible)return null;
 const current=catalog.find(x=>x.key===key);
 /** Any wording change clears the source attestation. */
 const change=(set:(value:string)=>void)=>(value:string)=>{set(value);setChecked(false);};
 function load(m:Material){
  setKey(m.key);setTitle(m.body.title);setSummary(m.body.summary);
  setItems(m.body.items.join('\n'));setSource(m.body.sourceLabel);setChecked(false);
 }
 return <details className={css.disclosure} data-testid="wm-revision-editor">
  <CardSummary icon={<Pencil size={22}/>} title="Edit a reading or PWP"/><div className={css.disclosureBody}>
   <p className={css.quiet}>Save a new draft. The current published version stays in place until the replacement is reviewed.</p>
   <Picker label="Material to revise" value={key} disabled={busy} onChange={value=>{const material=catalog.find(x=>x.key===value);if(material)load(material);else setKey('');}}
    options={[{value:'',label:'Choose a draft, reading or PWP'},...catalog.map(m=>({value:m.key,label:m.body.title}))]}/>
   {current&&<>
    <label className="ui-field">Title<input className="ui-input" value={title} maxLength={100} onChange={e=>change(setTitle)(e.target.value)}/></label>
    <label className="ui-field">Source-supported summary<textarea className="ui-input" value={summary} maxLength={400} rows={3} onChange={e=>change(setSummary)(e.target.value)}/></label>
    <label className="ui-field">Points (one per line)<textarea className="ui-input" rows={4} value={items} onChange={e=>change(setItems)(e.target.value)}/></label>
    <label className="ui-field">Source reference<input className="ui-input" value={source} maxLength={100} onChange={e=>change(setSource)(e.target.value)}/></label>
    <label className={css.check}><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>I checked this revision against the approved source.</label>
    <button className="ui-button" disabled={busy} onClick={()=>void save('/api/morning-prayer/command',
     versioned({type:'material_draft',key:current.key,sourceChecked:checked,body:{title,summary,items:lines(items),sourceLabel:source}}),
     'A reviewable material correction was created; the old version remains published.')}>Create reviewable correction</button>
   </>}
  </div>
 </details>;
}

function TeamLeaderAccess({members,ownerId,search,busy,access}:{
 members:TeamLeader[];ownerId:string;search:string;busy:boolean;access:(action:Record<string,unknown>,success:string)=>void;
}){
 const [candidate,setCandidate]=useState('');
 const available=members.filter(member=>member.canAppoint&&!member.appointed&&
  (member.id===candidate||member.name.toLocaleLowerCase().includes(search)));
 const selected=available.find(member=>member.id===candidate);
 const status=(member:TeamLeader)=>member.id===ownerId?'Owner · Access to both teams':
  !member.canAppoint?'Active group placement required':
  member.signInReady?'Sign-in ready':member.accountLinked?'Sign-in unavailable':'Waiting for linked sign-in';
 return <section aria-labelledby="wm-team-leaders" className={css.compactSection}>
  <h3 className="ui-section-title" id="wm-team-leaders">Team leaders</h3>
  <p className={css.quiet}>This team’s leaders manage its schedule, Zoom, host requests, and materials. Access starts after sign-in is linked to the same member record.</p>
  {members.some(member=>member.appointed)&&<ul className="ui-list">
   {members.filter(member=>member.appointed).map(member=><li key={member.id} className={'ui-row '+css.rowWrap}>
    <span className="ui-row-body"><strong>{member.name}</strong><small>{status(member)}</small></span>
    <button className="ui-text-action" type="button" disabled={busy} aria-label={'Remove team appointment for '+member.name} onClick={()=>{
     if(window.confirm('Remove the team leader appointment for '+member.name+'?'))
      access({type:'team_leader_remove',memberId:member.id},'Team appointment removed.');
    }}>Remove</button>
   </li>)}
  </ul>}
  <Picker label="Appoint team leader" value={selected?.id??''} disabled={busy} placeholder="Choose a member"
   onChange={setCandidate} options={available.map(member=>({value:member.id,label:member.name+' · '+status(member)}))}/>
  <button className="ui-button" type="button" disabled={busy||!selected} onClick={()=>{
   if(selected)access({type:'team_leader_appoint',memberId:selected.id},'Team leader appointed.');
  }}>Appoint leader</button>
 </section>;
}

function MemberAccess({visible,busy,save,versioned,roster,rosterError}:Panel&{roster:Roster|null;rosterError:string}){
 const [chosen,setChosen]=useState(''),[grantCaps,setGrantCaps]=useState<Capability[]>([]),[search,setSearch]=useState('');
 useEffect(()=>{if(!roster)return;const pick=roster.members.find(x=>x.id===chosen&&x.id!==roster.ownerId);if(pick)setGrantCaps(pick.capabilities);},[roster,chosen]);
 if(!visible)return null;
 const accessLevel=grantCaps.length?(Object.keys(PRESETS).find(level=>PRESETS[level].length===grantCaps.length&&PRESETS[level].every(cap=>grantCaps.includes(cap)))||'Custom'):'';
 const selected=roster?.members.find(x=>x.id===chosen);
 const others=(roster?.members||[]).filter(x=>x.id!==roster?.ownerId);
 const query=search.toLocaleLowerCase();
 const listed=others.filter(m=>m.id===chosen||m.name.toLocaleLowerCase().includes(query)||m.placement.toLocaleLowerCase().includes(query));
 const roleLabel=(m:Member)=>m.status==='active'?(m.moduleAccess?'Has module access':'Not assigned'):'Not eligible for new access';
 const access=(action:Record<string,unknown>,success:string)=>void save('/api/morning-prayer/access',versioned(action),success);
 return <section data-testid="wm-member-access" aria-labelledby="wm-people-title">
  <div className="ui-section-head"><h2 id="wm-people-title">People</h2></div>
  <div className={css.compactList}>
  <p className={css.quiet}>Choose who can use Morning Prayer and who can host.</p>
  {rosterError&&<p role="status">{rosterError}</p>}
  {!roster&&!rosterError&&<p>Checking whether your account can manage member access…</p>}
  {roster&&<>
   <SearchField className={css.search} label="Find a member" value={search} placeholder="Find a member by name or group" onChange={e=>setSearch(e.target.value)}/>
   {roster.teamLeaders&&<TeamLeaderAccess members={roster.teamLeaders} ownerId={roster.ownerId} search={query} busy={busy} access={access}/>}
   <Picker label="Member" value={chosen} disabled={busy} onChange={value=>{setChosen(value);setGrantCaps(roster.members.find(x=>x.id===value)?.capabilities||[]);}}
    options={[{value:'',label:'Choose an eligible member'},...listed.map(m=>({value:m.id,label:m.name+' · '+(m.status==='active'?m.placement:'Not active')}))]}/>
   {others.length===0&&<p className={css.quiet}>No members to manage yet. Members appear after their enrollment is confirmed.</p>}
   {selected&&<div className={css.person}>
    <div className={css.personHead}><IconBox round>{initialsOf(selected.name)}</IconBox><span className="ui-row-body"><strong>{selected.name}</strong><small>{selected.placement} · {roleLabel(selected)}</small></span></div>
    <Picker label="Access level" value={accessLevel} disabled={busy} onChange={value=>setGrantCaps(PRESETS[value]||[])}
     options={[{value:'',label:'Choose an access level'},{value:'Custom',label:'Custom access',disabled:true},...Object.keys(PRESETS).map(name=>({value:name,label:name}))]}/>
    <details className={css.review}><summary>Customize access</summary><fieldset className={css.fieldset}><legend>Individual capabilities</legend>{CAPS.map(c=>
     <label key={c} className={css.check+' '+css.permission}><input type="checkbox" checked={grantCaps.includes(c)} onChange={e=>setGrantCaps(v=>e.target.checked?[...v,c]:v.filter(x=>x!==c))}/>
      <span><strong>{CAP_LABELS[c]}</strong><small>{CAP_DESCRIPTIONS[c]}</small></span></label>)}
    </fieldset></details>
    <button className="ui-button ui-button-block" disabled={busy||selected.status!=='active'||!selected.enabled||!grantCaps.includes('view_schedule')}
     onClick={()=>access({type:'grant',memberId:selected.id,capabilities:grantCaps},'Saved explicit member permissions.')}>Save access</button>
    <div className={css.actions}>
     <button className="ui-button ui-button-secondary" disabled={busy||!selected.capabilities.includes('volunteer_host')||selected.hostEligible}
      onClick={()=>access({type:'eligibility',memberId:selected.id,enabled:true},'Host eligibility enabled.')}>Allow hosting</button>
     <button className="ui-button ui-button-secondary" disabled={busy||!selected.hostEligible}
      onClick={()=>access({type:'eligibility',memberId:selected.id,enabled:false},'Host eligibility ended.')}>Pause hosting</button>
     <button className="ui-button ui-button-danger" disabled={busy||!selected.moduleAccess} onClick={()=>{
      if(window.confirm('Revoke all Morning Prayer permissions for '+selected.name+'? Existing assignment history remains.'))access({type:'revoke',memberId:selected.id},'Morning Prayer access revoked.');
     }}>Revoke access</button>
    </div>
    <p className={css.quiet}>Removing access keeps past records. Review any future hosting assignments separately.</p>
   </div>}
  </>}
  </div>
 </section>;
}
