'use client';
import {Fragment,useCallback,useEffect,useRef,useState} from 'react';
import {FrameControls} from './app-frame';
import {PageHeading} from './ui-kit';
import Picker from './picker';
import {Grid2X2} from './home-icons';
import {ACTION_WORDS,STATUS_ORDER,STATUS_WORDS,parseSwitches,targetsFor,type SwitchModule,type SwitchTarget,type Switches} from '../lib/module-switches';
import './appearance.css';
import './notification-settings.css';
import './module-switches.css';

const controls={title:'App switches',left:{label:'Home',icon:'calendar' as const,href:'/members'},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};
const when=(iso:string)=>new Date(iso).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});

/** Settings > Open, pause or retire apps (owner only, plan hm-p03). Every change needs a reason and is logged. */
export default function ModuleSwitches(){
 const [data,setData]=useState<Switches|null>(null),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [editing,setEditing]=useState<string|null>(null),[target,setTarget]=useState<SwitchTarget>('approved'),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const editPanel=useRef<HTMLDivElement>(null),changeButtons=useRef(new Map<string,HTMLButtonElement>()),restoreChange=useRef<string|null>(null);
 useEffect(()=>{
  if(editing)editPanel.current?.focus();
  else if(restoreChange.current){changeButtons.current.get(restoreChange.current)?.focus();restoreChange.current=null;}
 },[editing]);
 const load=useCallback(async()=>{
  try{
   const response=await fetch('/api/module-switches',{cache:'no-store',credentials:'same-origin'}),raw=await response.json();
   if(!response.ok){setError(raw?.error??'The app list is unavailable right now.');return;}
   setData(parseSwitches(raw));setError('');
  }catch{setError('The app list is unavailable right now. Check your connection.');}
 },[]);
 useEffect(()=>{void load();},[load]);
 function start(m:SwitchModule){if(busy)return;setEditing(m.id);setTarget(targetsFor(m.status)[0]);setReason('');setStatus('');}
 async function save(m:SwitchModule){
  if(busy)return;
  const why=reason.replace(/\s+/g,' ').trim();
  if(why.length<5){setStatus('Give a reason of at least 5 characters.');return;}
  setBusy(true);setStatus('');
  try{
   const response=await fetch('/api/module-switches',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({requestId:crypto.randomUUID(),moduleId:m.id,status:target,expectedStatus:m.status,reason:why})});
   const raw=await response.json();
   if(!response.ok){setStatus(raw?.error??'That did not work. Nothing was changed.');if(response.status===409){restoreChange.current=m.id;setEditing(null);void load();}return;}
   setEditing(null);setStatus(m.name+' is now '+STATUS_WORDS[target].label.toLowerCase()+'.');void load();
  }catch{setStatus('The connection dropped. Reload to check whether it changed.');}
  finally{setBusy(false);}
 }
 const teachers=data?.modules.find(m=>m.key==='guidance-teachers');
 const groups=data?STATUS_ORDER.map(s=>({status:s,modules:data.modules.filter(m=>m.status===s&&m!==teachers)})).filter(g=>g.modules.length):[];
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main notify-main compact-settings switch-main">
  <FrameControls {...controls}/>
  <PageHeading title="Open, pause or retire apps" lede="Reopening restores member access. Public pages use separate settings. Each change logs your reason."/>
  {error&&<p className="settings-notice" role="alert"><Grid2X2 size={18} aria-hidden="true"/><span>{error}</span></p>}
  {!data&&!error&&<p className="ui-hint" role="status">Loading…</p>}
  {data&&!data.modules.length&&<p className="settings-notice"><Grid2X2 size={18} aria-hidden="true"/>No apps yet.</p>}
  {groups.map(g=><Fragment key={g.status}>
   <h2 className="settings-label">{STATUS_WORDS[g.status].label}</h2>
   <p className="settings-group-detail">{STATUS_WORDS[g.status].detail}</p>
   <ul className="settings-card switch-list">{g.modules.flatMap(m=>m.key==='worship-duty'&&teachers?[m,teachers]:[m]).map(m=><li key={m.id} className="switch-item">
    {m===teachers&&<small className="ui-hint">Worship Duty · {STATUS_WORDS[m.status].label}</small>}
    <div className="notify-row"><span className="settings-text"><strong>{m.name}</strong></span>
     {editing!==m.id&&<button type="button" className="ui-button ui-button-secondary" aria-label={'Change '+m.name}
      ref={node=>{if(node)changeButtons.current.set(m.id,node);else changeButtons.current.delete(m.id);}}
      disabled={busy} onClick={()=>start(m)}>Change</button>}</div>
    {editing===m.id&&<div className="switch-edit" ref={editPanel} tabIndex={-1} role="group" aria-label={'Change '+m.name}>
     <Picker label="Change to" value={target} disabled={busy} options={targetsFor(m.status).map(t=>({value:t,label:ACTION_WORDS[t]}))} onChange={v=>setTarget(v as SwitchTarget)}/>
     <p className="ui-hint">{STATUS_WORDS[target].detail}</p>
     <label className="switch-reason"><span>Reason</span><textarea rows={2} maxLength={300} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/></label>
     <div className="switch-actions">
      <button type="button" className="ui-button" aria-label={ACTION_WORDS[target]+' '+m.name} disabled={busy} onClick={()=>void save(m)}>{ACTION_WORDS[target]}</button>
      <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>{restoreChange.current=m.id;setEditing(null);setStatus('');}}>Cancel</button>
     </div>
     <p className="ui-hint notify-status" role="status">{status}</p>
    </div>}
   </li>)}</ul>
  </Fragment>)}
  {!editing&&<p className="ui-hint notify-status" role="status">{status}</p>}
  {data&&data.log.length>0&&<>
   <h2 className="settings-label">Recent changes</h2>
   <ul className="settings-card switch-list" aria-label="Recent changes">{data.log.map(e=><li key={e.id} className="notify-row"><span className="settings-text">
    <strong>{e.module}: {STATUS_WORDS[e.from].label} to {STATUS_WORDS[e.to].label}</strong><small>{e.reason} · {when(e.at)}</small></span></li>)}</ul>
  </>}
 </div></main>;
}
