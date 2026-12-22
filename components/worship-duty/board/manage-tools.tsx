'use client';
import {departmentLabel} from '../../../lib/worship-duty/domain';
/**
 * Manage, Slice 2 (one app plan, thread A1): Fill, Checks and People for one department and month.
 * Fill runs here with the duty app's rules (lib/worship-duty/fill.ts) and proposes; nothing changes until
 * the leader saves, and the database checks every rule again (worship_batch and the assignment guard).
 */
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {FILL_MODES,UNFILLED_REASONS,type FillMode} from '../../../lib/worship-duty/fill';
import {checks,runFill,saveChunks,type FillResult,type PlanData} from '../../../lib/worship-duty/plan-contract';
import {addMonths,dayShort,dutyName,monthName,vegasClock,vegasDay,WorshipError,type Catalog} from '../../../lib/worship-duty/board-contract';
import {ChevronLeft,ChevronRight,Check,CalendarDays,UsersRound} from '../../home-icons';
import {EmptyState,Glass,Tag} from '../../ui-kit';
import Picker from '../../picker';
import {Sheet} from './sheet';
import {LeaderCover} from './cover-asks';
import {FeedbackInbox} from './feedback';
import {matchPaste,parseTable,sheetCells,PASTE_MAX,type PasteResult} from '../../../lib/worship-duty/sheet-paste';
import {createBoardClient,type BoardClient} from './client';
import './board.css';

type View='fill'|'checks'|'people'|'cover'|'feedback';
const monthEnd=(m:string)=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7)),0)).toISOString().slice(0,10);

export default function ManageTools({departments,client,onSaved}:{departments:string[];client?:BoardClient;onSaved?:()=>void}){
 const api=useMemo(()=>client??createBoardClient(),[client]);
 const [department,setDepartment]=useState(departments[0]??'');
 const [month,setMonth]=useState(()=>vegasDay(Date.now()).slice(0,7));
 const [view,setView]=useState<View>('fill');
 const [plan,setPlan]=useState<PlanData|null>(null),[catalog,setCatalog]=useState<Catalog|null>(null);
 const [issue,setIssue]=useState(''),[message,setMessage]=useState(''),[pending,setPending]=useState(false);
 const known=useRef<Catalog|null>(null);
 const load=useCallback(async()=>{
  if(!department)return;
  try{
   const [p,c]=await Promise.all([api.plan(department,`${month}-01`,monthEnd(month)),known.current?Promise.resolve(known.current):api.catalog()]);
   known.current=c;setPlan(p);setCatalog(c);setIssue('');
  }catch(e){setIssue(e instanceof WorshipError?e.message:'The plan could not be loaded.');}
 },[api,department,month]);
 useEffect(()=>{setPlan(null);void load();},[load]);
 const act=async(run:()=>Promise<unknown>,done:string)=>{
  if(pending)return false;setPending(true);setIssue('');setMessage('');
  try{await run();setMessage(done);await load();onSaved?.();return true;}
  catch(e){setIssue(e instanceof WorshipError?e.message:'Nothing was saved. Try again.');await load();return false;}
  finally{setPending(false);}
 };
 if(!departments.length)return null;
 return <section className="wdb wdb-manage" aria-label="Fill, checks and people" data-pastel="sky">
  <h2 className="ui-section-title">Fill, checks and people</h2>
  <div className="wdb-manage-bar">
   {departments.length>1&&<Picker label="Department" hideLabel value={department} options={departments.map(d=>({value:d,label:departmentLabel(d)}))} onChange={setDepartment}/>}
   {departments.length===1&&<strong className="wdb-manage-dept">{departmentLabel(department)}</strong>}
   <div className="wdb-monthbar wdb-monthbar-small">
    <h3>{monthName(month)}</h3>
    <button type="button" className="wdb-round" aria-label="Previous month" onClick={()=>setMonth(addMonths(month,-1))}><ChevronLeft size={20}/></button>
    <button type="button" className="wdb-round" aria-label="Next month" onClick={()=>setMonth(addMonths(month,1))}><ChevronRight size={20}/></button>
   </div>
  </div>
  <div className="ui-segmented wdb-segmented" role="tablist" aria-label="Manage tools">
   {([['fill','Fill'],['checks','Checks'],['cover','Cover'],['people','People'],...(plan?.owner?[['feedback','Feedback']] as const:[])] as const).map(([k,l])=><button key={k} type="button" role="tab" aria-selected={view===k} onClick={()=>setView(k)}>{l}</button>)}
  </div>
  {message&&<p className="ui-notice" data-tone="success" role="status">{message}</p>}
  {issue&&<p className="ui-notice" data-tone="danger" role="alert">{issue}</p>}
  {!plan||!catalog?<p className="wdb-note" role="status">{issue?'':'Loading the plan…'}</p>
  :<fieldset className="wdb-controls" disabled={pending}>
   {view==='fill'&&<FillView key={plan.department+plan.from} plan={plan} catalog={catalog} act={act} api={api}/>}
   {view==='fill'&&<PasteView key={'paste'+plan.department+plan.from} plan={plan} catalog={catalog} act={act} api={api}/>}
   {view==='checks'&&<ChecksView plan={plan} catalog={catalog}/>}
   {view==='cover'&&<LeaderCover key={department} client={api} catalog={catalog} department={department} isHeld={(serviceId,dutyId)=>plan.services.some(s=>s.id===serviceId&&s.heldDutyIds?.includes(dutyId))}/>}
   {view==='feedback'&&plan?.owner&&<FeedbackInbox client={api}/>}
   {view==='people'&&<PeopleView plan={plan} catalog={catalog} act={act} api={api}/>}
  </fieldset>}
 </section>;
}

type Act=(run:()=>Promise<unknown>,done:string)=>Promise<boolean>;

function FillView({plan,catalog,act,api}:{plan:PlanData;catalog:Catalog;act:Act;api:BoardClient}){
 const [mode,setMode]=useState<FillMode>('pattern');
 const [review,setReview]=useState<{plan:PlanData;result:FillResult}|null>(null);
 const result=review?.plan===plan?review.result:null;
 const [dropped,setDropped]=useState<Set<string>>(new Set());
 const names=new Map(plan.roster.map(m=>[m.memberId,m.name]));
 const service=(id:string)=>plan.services.find(s=>s.id===id)!;
 const kept=result?result.proposals.filter(p=>!dropped.has(p.serviceId+p.duty)):[];
 const ids=result?[...new Set([...result.proposals.map(p=>p.serviceId),...result.unfilled.map(u=>u.serviceId)])].sort((a,b)=>Date.parse(service(a).startsAt)-Date.parse(service(b).startsAt)):[];
 const save=async()=>{
  const chunks=saveChunks(plan,kept);
  // Success or not, the proposals end here: after a failed save the plan reloads, and old proposals checked
  // against the new versions could overwrite a change another leader just made. The leader runs Fill again.
  await act(async()=>{for(const changes of chunks)await api.write('batch',{op:'batch',changes});},`Saved ${kept.length} ${kept.length===1?'duty':'duties'}.`);
  setReview(null);setDropped(new Set());
 };
 return <div className="wdb-fill">
  <div className="wdb-chips" role="radiogroup" aria-label="How to fill">
   {FILL_MODES.map(([k,l])=><button key={k} type="button" role="radio" aria-checked={mode===k} className="wdb-chip" aria-pressed={mode===k} onClick={()=>{setMode(k);setReview(null);}}>{l}</button>)}
  </div>
  <p className="wdb-note">{FILL_MODES.find(m=>m[0]===mode)![2]}</p>
  {!result&&<button type="button" className="ui-button ui-button-block" onClick={()=>{setDropped(new Set());setReview({plan,result:runFill(plan,catalog,mode)});}}>Fill empty duties</button>}
  {result&&ids.length===0&&<Glass className="wdb-empty"><EmptyState icon={<Check/>} title="Nothing to fill">Every duty this month is filled.</EmptyState></Glass>}
  {result&&ids.length>0&&<>
   <ul className="wdb-fill-list" aria-label="Proposals">{ids.map(id=>{const s=service(id);return <li key={id}>
    <p className="wdb-team-title">{dayShort(s.date)} · {vegasClock(s.startsAt)} · {s.worship} {s.period}</p>
    <ul className="wdb-team">
     {result.proposals.filter(p=>p.serviceId===id).map(p=>{const off=dropped.has(p.serviceId+p.duty);return <li key={p.duty} data-dropped={off||undefined}>
      <span>{dutyName(catalog,p.duty)}</span><strong>{names.get(p.key)??p.name}</strong>
      <button type="button" className="wdb-text-button" onClick={()=>{const n=new Set(dropped);if(off)n.delete(p.serviceId+p.duty);else n.add(p.serviceId+p.duty);setDropped(n);}}>{off?'Keep':'Leave out'}</button>
     </li>;})}
     {result.unfilled.filter(u=>u.serviceId===id).map(u=><li key={u.duty} data-open="">
      <span>{dutyName(catalog,u.duty)}</span><strong title={UNFILLED_REASONS[u.reason][1]}>{UNFILLED_REASONS[u.reason][0]}</strong>
     </li>)}
    </ul>
   </li>;})}</ul>
   <div className="wdb-actions">
    <button type="button" className="ui-button" disabled={!kept.length} onClick={()=>void save()}>Save {kept.length} {kept.length===1?'duty':'duties'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>{setReview(null);setDropped(new Set());}}>Discard</button>
   </div>
   <p className="wdb-note">Members get their new duties once the service is published. Duties already saved never move.</p>
  </>}
 </div>;
}

/** Draft from a sheet: paste the cells, see exactly what changes for this department, then save like Fill. */
function PasteView({plan,catalog,act,api}:{plan:PlanData;catalog:Catalog;act:Act;api:BoardClient}){
 const [open,setOpen]=useState(false),[text,setText]=useState('');
 const [review,setReview]=useState<{plan:PlanData;result:PasteResult}|null>(null),[warnings,setWarnings]=useState<string[]>([]);
 const result=review?.plan===plan?review.result:null;
 const [dropped,setDropped]=useState<Set<string>>(new Set());
 const service=(id:string)=>plan.services.find(s=>s.id===id)!;
 const check=()=>{
  const {cells,warnings}=sheetCells(parseTable(text),vegasDay(Date.now()));
  setWarnings(warnings);setReview({plan,result:matchPaste(cells,plan,catalog)});setDropped(new Set());setOpen(false);
 };
 const kept=result?result.proposals.filter(p=>!dropped.has(p.serviceId+p.duty)):[];
 const ids=result?[...new Set(result.proposals.map(p=>p.serviceId))].sort((a,b)=>Date.parse(service(a).startsAt)-Date.parse(service(b).startsAt)):[];
 const save=async()=>{
  const chunks=saveChunks(plan,kept);
  // As in Fill: a failed save drops these proposals (the pasted text stays) so the leader checks again on the fresh plan.
  if(await act(async()=>{for(const changes of chunks)await api.write('batch',{op:'batch',changes});},`Saved ${kept.length} ${kept.length===1?'duty':'duties'} from the sheet.`))setText('');
  setReview(null);setDropped(new Set());
 };
 return <div className="wdb-paste">
  <h3 className="ui-section-title">From a sheet</h3>
  {!result&&<><p className="wdb-note">Copy the rows from the duty sheet or an xlsx file (with the header line) and paste them here. Only {departmentLabel(plan.department)} duties this month are used.</p>
   <button type="button" className="ui-button ui-button-secondary" onClick={()=>setOpen(true)}>Paste from a sheet</button></>}
  <Sheet open={open} title="Paste from a sheet" onClose={()=>setOpen(false)}>
   <p className="wdb-note">Columns: Date, Service, Worship, Duty, Member. Dates like Sat, Jan 02. Nothing is saved until you check the list and tap Save.</p>
   <label className="ui-field">Rows<textarea className="ui-input wdb-paste-box" rows={10} maxLength={PASTE_MAX} value={text} onChange={e=>setText(e.target.value)} spellCheck={false}/></label>
   <div className="wdb-actions"><button type="button" className="ui-button" disabled={!text.trim()} onClick={check}>Check</button></div>
  </Sheet>
  {result&&<>
   {warnings.map(w=><p key={w} className="wdb-note">{w}</p>)}
   <p className="wdb-note">{result.proposals.length} to change · {result.same} already as the sheet says{result.otherDepartments?` · ${result.otherDepartments} for other departments`:''}{result.problems.length?` · ${result.problems.length} to look at`:''}</p>
   {ids.length>0&&<ul className="wdb-fill-list" aria-label="From the sheet">{ids.map(id=>{const s=service(id);return <li key={id}>
    <p className="wdb-team-title">{dayShort(s.date)} · {vegasClock(s.startsAt)} · {s.worship} {s.period}</p>
    <ul className="wdb-team">{result.proposals.filter(p=>p.serviceId===id).map(p=>{const off=dropped.has(p.serviceId+p.duty);return <li key={p.duty} data-dropped={off||undefined}>
     <span>{dutyName(catalog,p.duty)}</span><strong>{p.name}{p.replaces&&<small> instead of {p.replaces}</small>}</strong>
     <button type="button" className="wdb-text-button" onClick={()=>{const n=new Set(dropped);if(off)n.delete(p.serviceId+p.duty);else n.add(p.serviceId+p.duty);setDropped(n);}}>{off?'Keep':'Leave out'}</button>
    </li>;})}</ul></li>;})}</ul>}
   {result.problems.length>0&&<div className="wdb-task-group"><h3 className="ui-section-title">To look at <Tag tone="warning">{result.problems.length}</Tag></h3>
    <ul className="wdb-task-list" aria-label="Rows not used">{result.problems.slice(0,80).map((p,i)=><li key={i}><div><strong>Row {p.row}: {p.text}</strong><small>{p.reason}</small></div></li>)}</ul></div>}
   <div className="wdb-actions">
    <button type="button" className="ui-button" disabled={!kept.length} onClick={()=>void save()}>Save {kept.length} {kept.length===1?'duty':'duties'}</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>{setReview(null);setOpen(true);}}>Change the rows</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>{setReview(null);setText('');}}>Discard</button>
   </div>
  </>}
 </div>;
}

function ChecksView({plan,catalog}:{plan:PlanData;catalog:Catalog}){
 const {list,load}=checks(plan,catalog);
 const groups=[['double','Double duties'],['empty','Empty duties'],['away','On duty while away'],['pending','Match pending']] as const;
 const who=(c:{name:string|null})=>c.name??'A member of another department';
 return <div className="wdb-checks">
  <p className="wdb-note">The next four weeks.</p>
  {list.length===0&&<Glass className="wdb-empty"><EmptyState icon={<Check/>} title="All clear">No double duties, empty duties or members away.</EmptyState></Glass>}
  {groups.map(([kind,title])=>{const rows=list.filter(c=>c.kind===kind);return rows.length>0&&<div key={kind} className="wdb-task-group">
   <h3 className="ui-section-title">{title} <Tag tone={kind==='pending'?undefined:kind==='empty'?'warning':'danger'}>{rows.length}</Tag></h3>
   {kind==='pending'&&<p className="wdb-note">These duties stay assigned while the member matches are verified.</p>}
   <ul className="wdb-task-list">{rows.map((c,i)=><li key={i}><div><strong>{c.duties.map(d=>dutyName(catalog,d)).join(' and ')}</strong>
    <small>{dayShort(c.date)} · {vegasClock(c.startsAt)} · {c.worship} {c.period}{c.memberId?' · '+who(c):''}</small></div></li>)}</ul>
  </div>;})}
  <h3 className="ui-section-title">Load</h3>
  {load.length===0?<Glass className="wdb-empty"><EmptyState icon={<UsersRound/>} title="No one on the list yet">Members join a department in Organization.</EmptyState></Glass>
  :<ul className="wdb-load" aria-label="Load per member">{load.map(m=><li key={m.memberId}><span>{m.name}</span><small>{m.past4} in 4 weeks · {m.upcoming} coming{m.last?` · last ${dayShort(m.last)}`:''}</small></li>)}</ul>}
 </div>;
}

function PeopleView({plan,catalog,act,api}:{plan:PlanData;catalog:Catalog;act:Act;api:BoardClient}){
 const [open,setOpen]=useState<string|null>(null);
 const member=plan.roster.find(m=>m.memberId===open);
 const send=(command:Record<string,unknown>,done:string)=>act(()=>api.write('manage',{...command,expectedVersion:plan.version}),done);
 return <div className="wdb-people">
  <h3 className="ui-section-title">Defaults</h3>
  <p className="wdb-note">A duty with a default goes to that person whenever Fill runs and they are free, and to no one else.</p>
  <ul className="wdb-defaults">{plan.duties.filter(d=>d.active).map(d=>{const takers=plan.roster.filter(m=>m.active&&m.duties.includes(d.id));return <li key={d.id}>
   <Picker label={dutyName(catalog,d.id)} value={plan.defaults[d.id]??''} placeholder="No default"
    options={[{value:'',label:'No default'},...takers.map(m=>({value:m.memberId,label:m.name}))]}
    onChange={v=>void send({op:'default',dutyId:d.id,memberId:v||null},v?'Default saved.':'Default cleared.')}/>
  </li>;})}</ul>
  <h3 className="ui-section-title">Who takes which duty</h3>
  {plan.roster.length===0?<Glass className="wdb-empty"><EmptyState icon={<UsersRound/>} title="No one on the list yet">Members join a department in Organization.</EmptyState></Glass>
  :<ul className="wdb-task-list" aria-label="Department members">{plan.roster.map(m=><li key={m.memberId}>
   <div><strong>{m.name}</strong><small>{m.duties.length?m.duties.map(d=>dutyName(catalog,d)).join(', '):'No duties yet'}</small></div>
   <div className="wdb-row-actions">{m.manualOnly&&<Tag>Manual only</Tag>}{!m.active&&<Tag tone="warning">Not active</Tag>}
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>setOpen(m.memberId)}>Edit</button></div>
  </li>)}</ul>}
  <Sheet open={!!member} title={member?.name??'Member'} onClose={()=>setOpen(null)}>
   {member&&<>
    <p className="wdb-label">Duties they take</p>
    {plan.duties.filter(d=>d.active).map(d=><label key={d.id} className="wdb-check"><input type="checkbox" checked={member.duties.includes(d.id)}
     onChange={e=>void send({op:'qualify',memberId:member.memberId,dutyId:d.id,enabled:e.target.checked},'Saved.')}/>{dutyName(catalog,d.id)}</label>)}
    <p className="wdb-label">Fill</p>
    <label className="wdb-check"><input type="checkbox" checked={member.manualOnly} onChange={e=>void send({op:'manual',memberId:member.memberId,department:plan.department,enabled:e.target.checked},'Saved.')}/>Manual only: Fill never proposes them</label>
    {member.weeklyAway.length>0&&<p className="wdb-note">Away every week: {member.weeklyAway.join(', ')}.</p>}
    <p className="wdb-note"><CalendarDays size={14}/> Days away are set by the member on their Schedule.</p>
   </>}
  </Sheet>
 </div>;
}
