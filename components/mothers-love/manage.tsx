'use client';
/** Manage for reviewers (every group leader, pastoral staff, manager grant, owner; ml-d09). December 2026 look. */
import {useCallback,useEffect,useMemo,useRef,useState,type MouseEvent} from 'react';
import {FrameControls} from '../app-frame';
import Picker from '../picker';
import {ClipboardList,Heart} from '../home-icons';
import {EmptyState,PageHeading,SearchField,Segmented,StatGrid,StatTile,Tag} from '../ui-kit';
import {EXPRESSIONS,MAX_MESSAGE,MAX_NAME} from '../../lib/mothers-love/catalog';
import {REASONS,REASON_LABELS,TV_SCENE_LABELS,type TvEntry,type TvMotion,type TvSettings,type AdminItem,type Detail,type Insights,type ListPage,type Overview,type Reason,type Report,type Settings} from '../../lib/mothers-love/contract';
import {countGraphemes} from '../../lib/public-kit/graphemes';
import {ExpressionChips,readJSON,RequestError,when} from './parts';
import {signInTo} from '../../lib/sign-in-return';
import {ML_CHANGED} from '../../lib/mothers-love/frame';

type Tab='review'|'all'|'insights'|'settings';
const STATUS_LABEL:Record<string,string>={held:'Waiting',published:'Published',hidden:'Hidden',invalid:'Invalid'};
const tone=(s:string)=>s==='held'?'warning' as const:s==='invalid'?'danger' as const:s==='published'?'success' as const:undefined;
const get=async<T,>(q:Record<string,string|number|undefined>)=>{
 const p=new URLSearchParams();for(const [k,v] of Object.entries(q))if(v!==undefined&&v!=='')p.set(k,String(v));
 const r=await fetch('/api/mothers-love/manage?'+p,{cache:'no-store'});
 if(r.status===401){window.location.assign(signInTo('mothers-love'));throw Error('Sign in to review recognitions.');}
 return await readJSON(r) as T;
};
const command=(input:Record<string,unknown>)=>fetch('/api/mothers-love/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),...input})}).then(readJSON)
 // A review changes the waiting count: the sheep reads it again.
 .then(r=>{window.dispatchEvent(new Event(ML_CHANGED));return r;});

function Row({item,open,onOpen}:{item:AdminItem;open:boolean;onOpen:(event:MouseEvent<HTMLButtonElement>)=>void}){
 return <li><button type="button" className="mlm-row" aria-current={open||undefined} onClick={onOpen}>
  <span className="mlm-row-top"><span className="mlm-num">#{item.number}</span><strong>To {item.recipient}</strong><Tag tone={tone(item.status)}>{STATUS_LABEL[item.status]}</Tag></span>
  <span className="mlm-row-msg">{item.message}</span>
  <span className="mlm-row-meta">{when(item.createdAt)} · from {item.submittedName}{item.fromMember?' (member)':''} · {item.hearts} ♥</span>
 </button></li>;
}

/** One recognition: everything a reviewer needs, the actions that fit its state, edit and owner-only delete. */
function DetailPane({id,onChanged,onClose}:{id:string;onChanged:()=>void;onClose:()=>void}){
 const [d,setD]=useState<Detail|null>(null),[canDelete,setCanDelete]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const back=useRef<HTMLButtonElement>(null);
 const pending=useRef<{payload:string;id:string}|null>(null);
 const [editVersion,setEditVersion]=useState<number|null>(null);
 useEffect(()=>{if(back.current?.getClientRects().length)back.current.focus();},[]);
 const [reason,setReason]=useState<Reason|''>(''),[editing,setEditing]=useState<{submittedName:string;recipient:string;message:string;expressionIds:number[]}|null>(null);
 // Only the answer for the recognition still selected may fill the pane (a slow earlier answer is dropped).
 const current=useRef(id);current.current=id;
 const load=useCallback(async()=>{
  try{const r=await get<{recognition:Detail;canDelete:boolean}>({view:'detail',id});if(current.current!==id)return;setD(r.recognition);setCanDelete(r.canDelete);}
  catch(e){if(current.current===id)setError(e instanceof Error?e.message:'This recognition could not be loaded.');}
 },[id]);
 useEffect(()=>{setD(null);setEditing(null);setReason('');setError('');void load();},[load]);
 async function act(op:string,extra:Record<string,unknown>={}){
  if(!d||busy||(op==='edit'&&editVersion!==d.version))return;
  setBusy(true);setError('');
  const input={op,id:d.id,expectedVersion:d.version,...(reason?{reason}:{}),...extra};
  const payload=JSON.stringify(input);
  const request=pending.current?.payload===payload?pending.current:{payload,id:crypto.randomUUID()};
  pending.current=request;
  try{
   await command({...input,requestId:request.id});
   pending.current=null;setEditing(null);setReason('');
   if(op==='delete'){onChanged();onClose();return;}
   await load();onChanged();
  }catch(e){
   setError(e instanceof Error?e.message:'That did not work.');
   if(e instanceof RequestError&&[404,409].includes(e.status)){await load();onChanged();}
  }
  finally{setBusy(false);}
 }
 const backButton=<button ref={back} type="button" className="ui-button ui-button-quiet mlm-back" onClick={onClose}>Back to the list</button>;
 if(!d)return <article className="mlm-detail">{backButton}{error?<><p className="ui-notice" data-tone="danger" role="alert">{error}</p><button type="button" className="ui-button ui-button-quiet" onClick={()=>{setError('');void load();}}>Try again</button></>:<p className="ui-hint" role="status">Loading recognition…</p>}</article>;
 const needsReason=(op:string)=>['hide','invalidate','restore','delete','edit'].includes(op);
 const btn=(op:string,label:string,quiet=true)=><button type="button" className={'ui-button'+(quiet?' ui-button-quiet':'')} disabled={busy||(needsReason(op)&&!reason)} onClick={()=>{
  if(op==='delete'&&!window.confirm('Delete this recognition for good? Its counts come off the totals. This cannot be undone.'))return;void act(op);}}>{label}</button>;
 const edited=editing&&{nameLeft:MAX_NAME-countGraphemes(editing.submittedName.trim()),toLeft:MAX_NAME-countGraphemes(editing.recipient.trim()),msgLeft:MAX_MESSAGE-countGraphemes(editing.message.trim())};
 return <article className="mlm-detail" aria-label={`Recognition number ${d.number}`}>
  {backButton}
  <header><span className="mlm-num">#{d.number}</span><Tag tone={tone(d.status)}>{STATUS_LABEL[d.status]}</Tag>{d.featured&&<Tag>Featured</Tag>}{d.reason&&<span className="ui-hint">Reason: {REASON_LABELS[d.reason as Reason]??d.reason}</span>}</header>
  {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
  {!editing?<>
   <h2 className="mlm-to">To {d.recipient}</h2>
   <p className="ml-message">{d.message}</p>
   <ExpressionChips ids={d.expressionIds}/>
   <dl className="mlm-facts">
    <dt>From</dt><dd>{d.submittedName}{d.fromMember?' (signed-in member)':''}{d.origin==='copied'?' (imported from the original campaign)':''}</dd>
    <dt>Sent</dt><dd>{when(d.createdAt)}</dd>
    {d.firstPublishedAt&&<><dt>First published</dt><dd>{when(d.firstPublishedAt)}</dd></>}
    <dt>Hearts</dt><dd>{d.hearts} ({d.heartsBySource.visitor} visitors, {d.heartsBySource.member} members{d.heartsBySource.legacy?`, ${d.heartsBySource.legacy} imported`:''})</dd>
   </dl>
   <h3 className="ui-section-title">Actions</h3>
   <Picker label="Reason" value={reason} placeholder="Choose a reason" options={REASONS.map(r=>({value:r,label:REASON_LABELS[r]}))} onChange={v=>setReason(v as Reason)}/>
   <p className="ui-hint">Choose a reason to hide, invalidate, restore, edit or delete. Hide keeps the totals. Invalidate removes this recognition from them.</p>
   <div className="mlm-actions">
    {d.status==='held'&&btn('publish','Publish',false)}
    {(d.status==='held'||d.status==='published')&&btn('hide','Hide')}
    {d.status!=='invalid'&&btn('invalidate','Invalidate')}
    {(d.status==='hidden'||d.status==='invalid')&&btn('restore','Restore')}
    {d.status==='published'&&(d.featured?btn('unfeature','Stop featuring'):btn('feature','Feature'))}
    <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>{setEditVersion(d.version);setEditing({submittedName:d.submittedName,recipient:d.recipient,message:d.message,expressionIds:d.expressionIds});}}>Edit</button>
   </div>
   {canDelete&&<div className="mlm-actions mlm-destructive">{btn('delete','Delete for good')}</div>}
  </>:<form className="ml-form" onSubmit={e=>{e.preventDefault();void act('edit',{fields:{submittedName:editing.submittedName,recipient:editing.recipient,message:editing.message,expressionIds:editing.expressionIds}});}}>
   <label className="ml-field"><span>From</span><input value={editing.submittedName} onChange={e=>setEditing({...editing,submittedName:e.target.value})}/>{edited!.nameLeft<0&&<small>{-edited!.nameLeft} too many</small>}</label>
   <label className="ml-field"><span>To</span><input value={editing.recipient} onChange={e=>setEditing({...editing,recipient:e.target.value})}/>{edited!.toLeft<0&&<small>{-edited!.toLeft} too many</small>}</label>
   <fieldset className="ml-field ml-pick"><legend>Expressions</legend>{EXPRESSIONS.map(e=><label key={e.id} style={{'--ml-tint':e.color} as React.CSSProperties}>
    <input type="checkbox" checked={editing.expressionIds.includes(e.id)} onChange={x=>setEditing({...editing,expressionIds:x.target.checked?[...editing.expressionIds,e.id]:editing.expressionIds.filter(i=>i!==e.id)})}/>
    <img src={`/mothers-love/icons/icon${e.id}.png`} alt="" width={22} height={22}/><span><strong>{e.name}</strong></span></label>)}</fieldset>
   <label className="ml-field"><span>Message</span><textarea rows={6} value={editing.message} onChange={e=>setEditing({...editing,message:e.target.value})}/><small>{edited!.msgLeft>=0?`${edited!.msgLeft} characters left`:`${-edited!.msgLeft} too many`}</small></label>
   <Picker label="Reason" value={reason} placeholder="Choose a reason" options={REASONS.map(r=>({value:r,label:REASON_LABELS[r]}))} onChange={v=>setReason(v as Reason)}/>
   {editVersion!==d.version&&<p className="ui-hint">This recognition changed while you were editing. Cancel and reopen Edit to use the latest version.</p>}
   <div className="mlm-actions"><button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>{setEditing(null);setError('');}}>Cancel</button>
    <button type="submit" className="ui-button" disabled={busy||editVersion!==d.version||!reason||!editing.submittedName.trim()||!editing.recipient.trim()||!editing.message.trim()||!editing.expressionIds.length||edited!.nameLeft<0||edited!.toLeft<0||edited!.msgLeft<0}>Save changes</button></div>
  </form>}
  <h3 className="ui-section-title">History</h3>
  {d.history.length?<ul className="mlm-history">{d.history.map((h,i)=><li key={i}><strong>{h.action}</strong>{h.reason?` (${REASON_LABELS[h.reason as Reason]??h.reason})`:''} · {h.by} · {when(h.at)}</li>)}</ul>:<p className="ui-hint">No reviewer actions yet.</p>}
 </article>;
}

function Bars({counts}:{counts:number[]}){
 const max=Math.max(1,...counts);
 return <ul className="mlm-bars">{EXPRESSIONS.map((e,i)=><li key={e.id}><span className="mlm-bar-name"><img src={`/mothers-love/icons/icon${e.id}.png`} alt="" width={18} height={18}/>{e.name}</span>
  <span className="mlm-bar"><i style={{width:`${(counts[i]??0)/max*100}%`,background:e.color}}/></span><span className="mlm-bar-n">{counts[i]??0}</span></li>)}</ul>;
}
function csv(r:Report){
 const head=['Day','Recognitions',...EXPRESSIONS.map(e=>e.name),'Expression total'];
 const rows=r.days.map(d=>[d.day,d.recognitions,...d.expressionCounts,d.expressionTotal]);
 rows.push(['Total',r.total.recognitions,...r.total.expressionCounts,r.total.expressionTotal]);
 return [head,...rows].map(x=>x.join(',')).join('\r\n')+'\r\n';
}
function InsightsView(){
 const [i,setI]=useState<Insights|null>(null),[error,setError]=useState(''),[span,setSpan]=useState<'week'|'month'|'all'>('week'),[from,setFrom]=useState(''),[to,setTo]=useState('');
 useEffect(()=>{get<Insights>({view:'insights'}).then(x=>{setI(x);setTo(x.today);setFrom(x.today.slice(0,8)+'01');}).catch(e=>setError(e instanceof Error?e.message:'Insights could not be loaded.'));},[]);
 async function download(){
  try{const r=await get<Report>({view:'report',from,to});const url=URL.createObjectURL(new Blob([csv(r)],{type:'text/csv'}));
   const a=document.createElement('a');a.href=url;a.download=`mothers-love-totals-${from}-to-${to}.csv`;a.click();URL.revokeObjectURL(url);}
  catch(e){setError(e instanceof Error?e.message:'The report could not be made.');}
 }
 if(!i)return error?<p className="ui-notice" data-tone="danger" role="alert">{error}</p>:<p className="ui-hint" role="status">Loading insights…</p>;
 const a=i[span];
 return <section aria-label="Insights">
  {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
  <Segmented label="Period" value={span} onChange={setSpan} options={[['week','This week'],['month','This month'],['all','All time']] as const}/>
  <StatGrid label="Totals"><StatTile label="Recognitions" value={a.recognitions}/><StatTile label="Expressions" value={a.expressionTotal}/><StatTile label="Hearts (published)" value={i.hearts}/></StatGrid>
  <p className="ui-hint">Weeks start on Sunday in Las Vegas. A recognition counts once published. Invalidating it removes it from the totals.</p>
  <h2 className="ui-section-title">By expression</h2><Bars counts={a.expressionCounts}/>
  <h2 className="ui-section-title">Last 12 weeks</h2>
  <ul className="mlm-weeks">{i.weeks.map(w=><li key={w.from}><span>Week of {w.from}</span><strong>{w.recognitions}</strong></li>)}</ul>
  <h2 className="ui-section-title">Download totals</h2>
  <p className="ui-hint">Daily totals by expression, without names or messages.</p>
  <div className="mlm-range"><label className="ui-field">First day<input className="ui-input" type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label>
   <label className="ui-field">Last day<input className="ui-input" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label></div>
  <button type="button" className="ui-button ui-button-quiet" disabled={!from||!to||from>to} onClick={()=>void download()}>Download totals</button>
 </section>;
}
function SettingsView({settings,canManage,onSaved}:{settings:Settings;canManage:boolean;onSaved:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(change:Record<string,unknown>){
  setBusy(true);setError('');
  try{await command({op:'settings',expectedVersion:settings.version,...change});onSaved();}
  catch(e){setError(e instanceof Error?e.message:'The setting could not be saved.');onSaved();}
  finally{setBusy(false);}
 }
 return <section aria-label="Settings">
  {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
  <h2 className="ui-section-title">Sending</h2>
  <p>{settings.collectionOpen?'Open: anyone can send a recognition.':'Closed: nobody can send right now.'}</p>
  {canManage?<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>void save({collectionOpen:!settings.collectionOpen})}>{settings.collectionOpen?'Close sending':'Open sending'}</button>
   :<p className="ui-hint">A manager or the owner opens and closes sending.</p>}
  <h2 className="ui-section-title">Showing</h2>
  <fieldset className="mlm-mode" disabled={busy}><Segmented label="Mode" value={settings.mode} onChange={v=>void save({mode:v})} options={[['normal','Normal'],['quiet','Quiet'],['neutral','Neutral']] as const}/></fieldset>
  {busy&&<p role="status" className="ui-hint">Saving settings…</p>}
  <p className="ui-hint">Quiet keeps the pages but clears names and messages from the TV. Neutral also empties the public feed and stops hearts.</p>
  <h2 className="ui-section-title">QR poster</h2>
  <p className="ui-hint">Print a QR code for the Send page.</p>
  <a className="ui-button ui-button-quiet" href="/mothers-love/poster" target="_blank" rel="noopener">Open the poster</a>
  <TvSettingsView version={settings.version} onSaved={onSaved}/>
 </section>;
}

/** TV settings (slice 4): which of the 11 screens show, in what order and for how long, motion and pauses. */
function TvSettingsView({version,onSaved}:{version:number;onSaved:()=>void}){
 const shown=useRef<TvEntry[]|null>(null);
 const [tv,setTv]=useState<TvSettings|null>(null),[canManage,setCanManage]=useState(false),[draft,setDraft]=useState<TvEntry[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const load=useCallback(async()=>{
  try{const r=await readJSON(await fetch('/api/mothers-love/tv/settings',{cache:'no-store'})) as {tv:TvSettings;canManage:boolean};
   // Unsaved screen changes stay when only the shared version moved (a mode or sending change elsewhere).
   const before=shown.current;setDraft(d=>before&&JSON.stringify(d)!==JSON.stringify(before)?d:r.tv.playlist);
   shown.current=r.tv.playlist;setTv(r.tv);setCanManage(r.canManage);}
  catch(e){setError(e instanceof Error?e.message:'The TV settings could not be loaded.');}
 },[]);
 // Both settings sections share one version: reload when the other section saves, and tell it when this one saves.
 useEffect(()=>{void load();},[load,version]);
 async function save(change:Record<string,unknown>){
  if(!tv)return;setBusy(true);setError('');setSaved(false);
  try{const r=await readJSON(await fetch('/api/mothers-love/tv/settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),expectedVersion:tv.version,...change})})) as {tv:TvSettings};
   shown.current=r.tv.playlist;setTv(r.tv);setDraft(r.tv.playlist);setSaved(true);onSaved();}
  catch(e){setError(e instanceof Error?e.message:'The TV settings could not be saved.');await load();}
  finally{setBusy(false);}
 }
 if(!tv)return error?<p className="ui-notice" data-tone="danger" role="alert">{error}</p>:<p className="ui-hint" role="status">Loading TV settings…</p>;
 const move=(i:number,d:number)=>{const n=[...draft];const j=i+d;if(j<0||j>=n.length)return;[n[i],n[j]]=[n[j],n[i]];setDraft(n);};
 const changed=JSON.stringify(draft)!==JSON.stringify(tv.playlist);
 return <section aria-label="TV">
  <h2 className="ui-section-title">TV</h2>
  {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
  {saved&&<p className="ui-notice" data-tone="success" role="status">TV settings saved.</p>}
  {!canManage&&<p className="ui-hint">A manager or the owner changes the TV.</p>}
  <Picker label="Motion" value={tv.motion} disabled={!canManage||busy} onChange={v=>void save({motion:v as TvMotion})}
   options={[{value:'calm',label:'Calm'},{value:'standard',label:'Standard'},{value:'lively',label:'Lively'},{value:'still',label:'Still'}]}/>
  <div className="mlm-actions">
   <button type="button" className="ui-button ui-button-quiet" disabled={!canManage||busy} aria-pressed={tv.pauseArrivals} onClick={()=>void save({pauseArrivals:!tv.pauseArrivals})}>{tv.pauseArrivals?'Show new arrivals again':'Pause new arrivals'}</button>
   <button type="button" className="ui-button ui-button-quiet" disabled={!canManage||busy} aria-pressed={tv.pauseRotation} onClick={()=>void save({pauseRotation:!tv.pauseRotation})}>{tv.pauseRotation?'Turn screens again':'Hold the current screen'}</button>
  </div>
  <ol className="mlm-screens">{draft.map((e,i)=><li key={e.id}>
   <label className="mlm-screen-on"><input type="checkbox" checked={e.enabled} disabled={!canManage||busy} onChange={x=>setDraft(draft.map(d=>d.id===e.id?{...d,enabled:x.target.checked}:d))}/>{TV_SCENE_LABELS[e.id]}</label>
   <label className="mlm-screen-secs"><span className="ui-visually-hidden">Seconds for {TV_SCENE_LABELS[e.id]}</span>
    <input className="ui-input" type="number" min={12} max={180} step={1} value={e.durationSeconds} disabled={!canManage||busy} onChange={x=>setDraft(draft.map(d=>d.id===e.id?{...d,durationSeconds:Number(x.target.value)}:d))}/><span aria-hidden="true">s</span></label>
   {canManage&&<span className="mlm-screen-move"><button type="button" className="ui-button ui-button-quiet" aria-label={`Move ${TV_SCENE_LABELS[e.id]} earlier`} disabled={busy||i===0} onClick={()=>move(i,-1)}>↑</button>
    <button type="button" className="ui-button ui-button-quiet" aria-label={`Move ${TV_SCENE_LABELS[e.id]} later`} disabled={busy||i===draft.length-1} onClick={()=>move(i,1)}>↓</button></span>}
  </li>)}</ol>
  {canManage&&<div className="mlm-actions"><button type="button" className="ui-button" disabled={busy||!changed||!draft.some(d=>d.enabled)||draft.some(d=>!Number.isInteger(d.durationSeconds)||d.durationSeconds<12||d.durationSeconds>180)} onClick={()=>void save({playlist:draft})}>Save screens</button>
   {changed&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>setDraft(tv.playlist)}>Undo changes</button>}</div>}
  <p className="ui-hint">Each screen shows for 12 to 180 seconds. Keep at least one on.</p>
 </section>;
}

export default function MothersLoveManage(){
 const [tab,setTab]=useState<Tab>('review'),[overview,setOverview]=useState<Overview|null>(null),[error,setError]=useState('');
 const [list,setList]=useState<ListPage|null>(null),[page,setPage]=useState(1),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[expression,setExpression]=useState(''),[sort,setSort]=useState<'oldest'|'newest'>('oldest');
 const [open,setOpen]=useState<string|null>(null);
 const openedFrom=useRef<HTMLButtonElement>(null);
 const listPane=useRef<HTMLElement>(null);
 function closeDetail(){
  setOpen(null);
  requestAnimationFrame(()=>{
   if(openedFrom.current?.isConnected)openedFrom.current.focus();
   else listPane.current?.focus();
  });
 }
 const loadOverview=useCallback(async()=>{try{setOverview(await get<Overview>({view:'overview'}));setError('');}catch(e){setError(e instanceof Error?e.message:'Manage could not be loaded.');}},[]);
 const loadList=useCallback(async()=>{try{setList(await get<ListPage>({view:'list',page,search:search.trim(),status,expression,sort}));}catch(e){setError(e instanceof Error?e.message:'The list could not be loaded.');}},[page,search,status,expression,sort]);
 useEffect(()=>{void loadOverview();},[loadOverview]);
 useEffect(()=>{if(tab!=='all')return;const t=window.setTimeout(()=>void loadList(),250);return()=>window.clearTimeout(t);},[tab,loadList]);
 const changed=()=>{void loadOverview();if(tab==='all')void loadList();};
 const controls=useMemo(()=>({left:{label:'Recognitions',icon:'heart' as const,href:'/modules/mothers-love'},right:{label:'Manage',icon:'clipboard' as const,active:true}}),[]);
 const pages=list?Math.max(1,Math.ceil(list.total/list.pageSize)):1;
 const rows=tab==='review'?overview?.held??[]:list?.items??[];
 return <div className="ui-page ml-member mlm-page">
  <FrameControls title="Mother's Love" module="mothers-love" {...controls}/>
  <main className="ui-main">
   <PageHeading eyebrow="Mother's Love" title="Manage"/>
   {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
   <Segmented className="mlm-tabs" label="Manage views" value={tab} onChange={v=>{setTab(v);setOpen(null);}} options={[['review',`Review${overview?.heldCount?` (${overview.heldCount})`:''}`],['all','All'],['insights','Insights'],['settings','Settings']] as const}/>
   {tab==='insights'&&<InsightsView/>}
   {tab==='settings'&&overview&&<SettingsView settings={overview.settings} canManage={overview.canManage} onSaved={()=>void loadOverview()}/>}
   {(tab==='review'||tab==='all')&&<div className="mlm-layout" data-pane={open?'open':'closed'}>
    <section ref={listPane} tabIndex={-1} className="mlm-list-pane" aria-label={tab==='review'?'Waiting for review':'All recognitions'}>
     {tab==='all'&&<div className="mlm-filters">
      <SearchField label="Search names and messages" placeholder="Search names and messages" value={search} maxLength={100} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
      <Picker label="Status" value={status} onChange={v=>{setStatus(v);setPage(1);}} options={[{value:'',label:'Any status'},...Object.entries(STATUS_LABEL).map(([value,label])=>({value,label}))]}/>
      <Picker label="Expression" value={expression} onChange={v=>{setExpression(v);setPage(1);}} options={[{value:'',label:'Any expression'},...EXPRESSIONS.map(e=>({value:String(e.id),label:e.name}))]}/>
      <Picker label="Order" value={sort} onChange={v=>{setSort(v as 'oldest'|'newest');setPage(1);}} options={[{value:'oldest',label:'Oldest first'},{value:'newest',label:'Newest first'}]}/>
     </div>}
     {tab==='review'&&overview&&!overview.held.length&&<EmptyState icon={<ClipboardList/>} title="Nothing waiting"/>}
     {tab==='all'&&list&&!list.items.length&&<EmptyState icon={<Heart/>} title="No recognitions match"/>}
     {rows.length>0&&<ul className="mlm-rows">{rows.map(r=><Row key={r.id} item={r} open={open===r.id} onOpen={event=>{openedFrom.current=event.currentTarget;setOpen(r.id);}}/>)}</ul>}
     {tab==='all'&&list&&list.total>list.pageSize&&<nav className="mlm-pages" aria-label="Pages"><button type="button" className="ui-button ui-button-quiet" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button>
      <span>Page {page} of {pages} · {list.total} in all</span><button type="button" className="ui-button ui-button-quiet" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next</button></nav>}
    </section>
    <section className="mlm-detail-pane" aria-label="Open recognition">
     {open?<DetailPane key={open} id={open} onChanged={changed} onClose={closeDetail}/>:<div className="mlm-pane-empty"><EmptyState icon={<Heart/>} title="Choose a recognition">Its details, actions and history open here.</EmptyState></div>}
    </section>
   </div>}
  </main>
 </div>;
}
