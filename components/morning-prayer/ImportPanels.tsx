'use client';
import {useRef,useState} from 'react';
import {ArrowUp,FileText} from '../home-icons';
import styles from './morning-prayer.module.css';
import {CardSummary} from './parts';
import {dayLabel,type WorkMissionRequests} from './shared';
import {IMPORT_PART,parsePwp,parseSchedule,parts} from '../../lib/morning-prayer/import';
import type {PwpWeek,ScheduleRow} from '../../lib/morning-prayer/import';

type PlanRow={date:string;status:'new'|'unchanged'|'update'|'conflict';kind:'gathering'|'app_day';hostName:string|null;
 match:'member'|'name'|'ambiguous'|'paused'|null;losesHost:boolean;eventLabel:string|null;movedTo:string|null;reviewKey:string};
/** sent: the exact rows this review covers; Save sends these, never a file chosen later. */
type Preview={rows:PlanRow[];missing:string[];version:number;sent:ScheduleRow[]};
type Saved={version:number;added?:number;updated?:number;unchanged?:number;kept?:string[];published?:number};
type Props={requests:WorkMissionRequests;busy:boolean;version:number;onReload:()=>Promise<boolean>;onNotice:(message:string)=>void};

const STATUS:Record<PlanRow['status'],string>={new:'New',unchanged:'Same',update:'Changes',conflict:'Kept: changed in the app'};
const hostWords=(r:PlanRow)=>r.kind==='app_day'?'Pray Daily app day':!r.hostName?'Open':
 r.match==='name'?r.hostName+' (name only)':r.match==='ambiguous'?r.hostName+' (two members share this name: name only)':r.hostName;
const readFile=(file:File)=>file.text();

/** Saves parts one after another, each on the version the last one returned. */
async function saveParts<T>(requests:WorkMissionRequests,version:number,chunks:T[][],action:(chunk:T[])=>Record<string,unknown>){
 const total:Required<Omit<Saved,'version'|'published'>>={added:0,updated:0,unchanged:0,kept:[]};
 for(const chunk of chunks){
  const saved=await requests.post<Saved>('/api/morning-prayer/import',{key:crypto.randomUUID(),expectedVersion:version,action:action(chunk)},'The import could not be saved.');
  version=saved.version;total.added+=saved.added||0;total.updated+=saved.updated||0;total.unchanged+=saved.unchanged||0;total.kept.push(...(saved.kept||[]));
 }
 return total;
}

/**
 * The year's schedule: choose the CSV, review what each date becomes, tick that it matches the
 * official schedule, then save. Dates changed in the app are kept; dates the file leaves out stay.
 */
export function ScheduleImport({requests,busy,onReload,onNotice}:Props){
 const [rows,setRows]=useState<ScheduleRow[]>([]),[problems,setProblems]=useState<string[]>([]);
 const [preview,setPreview]=useState<Preview|null>(null),[checked,setChecked]=useState(false),[working,setWorking]=useState(false);
 const pick=useRef(0); // each file choice starts a new review; an older answer is dropped
 async function choose(file:File|undefined){
  const mine=++pick.current;
  setPreview(null);setChecked(false);setRows([]);setProblems([]);
  if(!file)return;
  try{const parsed=parseSchedule(await readFile(file));if(mine!==pick.current)return;setRows(parsed.rows);setProblems(parsed.problems);
   if(!parsed.rows.length)setProblems(p=>[...p,'No dates were found in this file.']);}
  catch(e){if(mine===pick.current)setProblems([e instanceof Error?e.message:'This file cannot be read.']);}
 }
 async function review(){
  const mine=pick.current,sent=rows;
  setWorking(true);
  try{const p=await requests.post<Omit<Preview,'sent'>>('/api/morning-prayer/import/preview',{rows:sent},'The file could not be reviewed.');
   if(mine===pick.current)setPreview({...p,sent});}
  catch(e){if(mine===pick.current)onNotice(e instanceof Error?e.message:'The file could not be reviewed.');}
  finally{setWorking(false);}
 }
 async function save(){
  if(!preview)return;
  setWorking(true);
  try{
   const paired=preview.sent.map((row,i)=>({row,key:preview.rows[i].reviewKey}));
   const done=await saveParts(requests,preview.version,parts(paired,IMPORT_PART),chunk=>({type:'schedule_import',rows:chunk.map(p=>p.row),reviewed:chunk.map(p=>p.key),checked:true}));
   await onReload();setPreview(null);setChecked(false);setRows([]);
   onNotice('Schedule saved: '+done.added+' added, '+done.updated+' changed, '+done.unchanged+' already the same'+
    (done.kept.length?'; '+done.kept.length+' kept because they were changed in the app.':'.'));
  }catch(e){onNotice((e instanceof Error?e.message:'The import stopped.')+' Parts saved before the stop stay saved; review the file again to continue.');await onReload();setPreview(null);}
  finally{setWorking(false);}
 }
 const count=(status:PlanRow['status'])=>preview?.rows.filter(r=>r.status===status).length||0;
 const attention=preview?.rows.filter(r=>r.status!=='unchanged')||[];
 const lost=preview?.rows.filter(r=>r.losesHost&&r.status==='update').length||0;
 return <details className={styles.disclosure} data-testid="wm-schedule-import">
  <CardSummary icon={<ArrowUp size={22}/>} title="Import the year's schedule"/><div className={styles.disclosureBody}>
   <p className={styles.quiet}>Save the Schedule sheet as CSV (Date, Host, Event, Daily Reading, Chapter Link, Chapter Title). Nothing is saved until you review it. Dates are never deleted.</p>
   <label className="ui-field">Schedule file (CSV)<input className="ui-input" type="file" accept=".csv,text/csv" disabled={working} onChange={e=>void choose(e.target.files?.[0])}/></label>
   {problems.length>0&&<ul className={styles.importProblems} aria-label="Problems in the file">{problems.map((p,i)=><li key={i}>{p}</li>)}</ul>}
   {rows.length>0&&!preview&&<button type="button" className="ui-button" disabled={busy||working} onClick={()=>void review()}>Review {rows.length} dates</button>}
   {preview&&<>
    <dl className="ui-pairs" aria-label="Import review">
     <dt>New</dt><dd>{count('new')}</dd>
     <dt>Changes</dt><dd>{count('update')}</dd>
     <dt>Already the same</dt><dd>{count('unchanged')}</dd>
     <dt>Kept: changed in the app</dt><dd>{count('conflict')}</dd>
     <dt>In the app, not in the file</dt><dd>{preview.missing.length}</dd>
    </dl>
    {lost>0&&<p className="ui-notice" data-tone="warning">{lost} dates would lose their host.</p>}
    {preview.missing.length>0&&<p className={styles.quiet}>Kept as they are: {preview.missing.map(dayLabel).join(', ')}.</p>}
    {attention.length>0&&<ul className={'ui-list '+styles.importList} aria-label="Dates to check">{attention.map(r=><li key={r.date} className="ui-row">
     <span className="ui-row-body"><strong>{dayLabel(r.date)} {r.date.slice(0,4)}</strong><small>{hostWords(r)}{r.eventLabel?' · '+r.eventLabel:''}</small></span>
     <span className="ui-tag" data-tone={r.status==='conflict'||r.losesHost?'warning':undefined}>{r.movedTo?'Kept: moved to '+dayLabel(r.movedTo):STATUS[r.status]}</span>
    </li>)}</ul>}
    <label className={styles.check}><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I checked these dates and hosts against the official schedule.</label>
    <button type="button" className="ui-button ui-button-block" disabled={busy||working||!checked||attention.length===0} onClick={()=>void save()}>Save the schedule</button>
   </>}
  </div>
 </details>;
}

/** PWP weeks from the PWP sheet: saved as checked drafts with their days, then published in one step. */
export function PwpImport({requests,busy,version,onReload,onNotice,canEdit,canPublish}:Props&{canEdit:boolean;canPublish:boolean}){
 const [weeks,setWeeks]=useState<PwpWeek[]>([]),[problems,setProblems]=useState<string[]>([]),[checked,setChecked]=useState(false),[working,setWorking]=useState(false);
 const pick=useRef(0); // only the latest file choice may fill the list
 async function choose(file:File|undefined){
  const mine=++pick.current;
  setWeeks([]);setProblems([]);setChecked(false);
  if(!file)return;
  try{const parsed=parsePwp(await readFile(file));if(mine!==pick.current)return;setWeeks(parsed.rows);setProblems(parsed.problems);setChecked(false);}
  catch(e){if(mine===pick.current)setProblems([e instanceof Error?e.message:'This file cannot be read.']);}
 }
 async function save(){
  setWorking(true);
  try{
   const done=await saveParts(requests,version,parts(weeks,60),chunk=>({type:'pwp_import',weeks:chunk,checked:true}));
   await onReload();setWeeks([]);setChecked(false);
   onNotice('PWP weeks saved as drafts: '+done.added+' new, '+done.updated+' changed, '+done.unchanged+' already the same.');
  }catch(e){onNotice(e instanceof Error?e.message:'The PWP import stopped.');await onReload();}
  finally{setWorking(false);}
 }
 async function publish(){
  setWorking(true);
  try{const done=await requests.post<Saved>('/api/morning-prayer/import',{key:crypto.randomUUID(),expectedVersion:version,action:{type:'publish_checked'}},'Publishing failed.');
   await onReload();onNotice(done.published?'Published '+done.published+' drafts.':'Nothing was waiting to be published.');}
  catch(e){onNotice(e instanceof Error?e.message:'Publishing failed.');}
  finally{setWorking(false);}
 }
 return <details className={styles.disclosure} data-testid="wm-pwp-import">
  <CardSummary icon={<FileText size={22}/>} title="Import PWP weeks"/><div className={styles.disclosureBody}>
   {canEdit&&<>
    <p className={styles.quiet}>Save the PWP sheet as CSV (Month, Week, Date, Weekly PWP #1 and #2, Monthly PWP #1 to #3). Weeks are saved as drafts.</p>
    <label className="ui-field">PWP file (CSV)<input className="ui-input" type="file" accept=".csv,text/csv" disabled={working} onChange={e=>void choose(e.target.files?.[0])}/></label>
    {problems.length>0&&<ul className={styles.importProblems} aria-label="Problems in the PWP file">{problems.map((p,i)=><li key={i}>{p}</li>)}</ul>}
    {weeks.length>0&&<>
     <ul className={'ui-list '+styles.importList} aria-label="PWP weeks to save">{weeks.map(w=><li key={w.key} className="ui-row">
      <span className="ui-row-body"><strong>{w.body.title}</strong><small>{dayLabel(w.startsOn)} to {dayLabel(w.endsOn)} · {w.body.items[0]}</small></span>
     </li>)}</ul>
     <label className={styles.check}><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I checked these weeks against the PWP card.</label>
     <button type="button" className="ui-button ui-button-block" disabled={busy||working||!checked} onClick={()=>void save()}>Save {weeks.length} weeks as drafts</button>
    </>}
   </>}
   {canPublish&&<button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy||working} onClick={()=>void publish()}>Publish all checked drafts</button>}
  </div>
 </details>;
}
