'use client';
/**
 * Worship Duty Manage, December 2026 redesign (PLAN.md Steps 7b and 7c; boards Duties, DutiesDesktop and
 * ManageHome). Department overview with floating tiles and a stretching pager, then one department's duties:
 * a dated step list on phones (rows open to their actions) and a quiet table with an "On this page" week list
 * on computers. Every action runs an existing Worship Duty command, which the database checks again.
 */
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {CATALOG,dutyLabel as title,hasDuty} from '../../lib/worship-duty/domain';
import type {Department,Duty} from '../../lib/worship-duty/domain';
import {isClosed} from '../../lib/worship-duty/api-contract';
import type {Command,RequestView,ServiceView,Workspace} from '../../lib/worship-duty/api-contract';
import {reasonLabel} from '../../lib/worship-duty/cover-contract';
import type {CoverOffer,LeaderCover} from '../../lib/worship-duty/cover-contract';
import {serviceClock,vegasDate} from '../../lib/worship-duty/service-time';
import {ChevronLeft,ChevronRight,DoorOpen,Heart,Info,MapPin,MessageCircle,Monitor,MoreHorizontal,Music,Search,UsersRound,X} from '../home-icons';
import Picker from '../picker';
import {openAssistant} from '../assistant/host';

type Act=(command:Command)=>Promise<boolean>;
type PickerSlot=(o:{service:ServiceView;dutyId:Duty;currentId?:string;excludeId?:string;onSave:(id:string)=>Promise<boolean>})=>ReactNode;
type Status='asked'|'empty'|'double'|'assigned';
type Row={key:string;service:ServiceView;dutyId:Duty;name:string;memberId:string|null;status:Status;request?:RequestView;closed:boolean};
const STATUS:Record<Status,string>={asked:'Asked off',empty:'Empty',double:'Marked off',assigned:'Assigned'};
const ICON:Record<string,typeof UsersRound>={Worship:Music,'Usher Sisters':UsersRound,'Usher Brothers':UsersRound,Lobby:DoorOpen,Translation:MessageCircle,Media:Monitor,'Parking Lot':MapPin,Offering:Heart};
const DAY=86400000;
/** Decorative tiles in the overview, one per kind of duty; the leading department's tile is outlined. */
const TILES=[UsersRound,Music,Monitor,DoorOpen,Heart,MessageCircle];
const short=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'America/Los_Angeles'});
const dayNum=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{day:'numeric',timeZone:'America/Los_Angeles'});
const weekDay=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{weekday:'short',timeZone:'America/Los_Angeles'}).toUpperCase();
const month=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{month:'long',timeZone:'America/Los_Angeles'});
/** Sunday-to-Saturday week of a Las Vegas date, as "Dec 6 – 12". */
function weekOf(iso:string){
 const d=new Date(vegasDate(iso)+'T12:00:00Z');const start=new Date(d.getTime()-d.getUTCDay()*DAY),end=new Date(start.getTime()+6*DAY);
 const f=(x:Date,m:boolean)=>x.toLocaleDateString('en-US',{...(m?{month:'short'}:{}),day:'numeric',timeZone:'UTC'});
 return {key:start.toISOString().slice(0,10),label:`${f(start,true)} – ${f(end,start.getUTCMonth()!==end.getUTCMonth())}`};
}

export function departmentRows(data:Workspace,department:Department):Row[]{
 const rows:Row[]=[];
 for(const s of [...data.services].filter(s=>s.status!=='cancelled'&&Date.parse(s.startsAt)>Date.parse(data.now)-DAY).sort((a,b)=>a.startsAt.localeCompare(b.startsAt))){
  for(const d of CATALOG.filter(d=>d.department===department&&hasDuty(s,d.id))){
   const a=s.assignments.find(x=>x.dutyId===d.id);
   const request=data.requests.find(r=>r.serviceId===s.id&&r.dutyId===d.id&&r.status==='pending');
   const status:Status=request?'asked':!a?.filled?'empty':a.availabilityConflict?'double':'assigned';
   rows.push({key:s.id+':'+d.id,service:s,dutyId:d.id,name:a?.filled?a.name:'',memberId:a?.memberId??null,status,request,closed:isClosed(s,data.now)});
  }
 }
 return rows;
}

const NO_COVER:LeaderCover={notes:[],offers:[]};
const offersFor=(cover:LeaderCover,row:Row):CoverOffer[]=>cover.offers.filter(o=>o.serviceId===row.service.id&&o.dutyId===row.dutyId);

/** The actions under an opened row. */
function Actions({row,act,picker,cover}:{row:Row;act:Act;picker:PickerSlot;cover:LeaderCover}){
 const [mode,setMode]=useState<''|'pick'|'remove'>('');
 const {service,dutyId,request}=row;
 const resolve=(decision:'open'|'decline'|'close'|'replace',memberId?:string)=>act({op:'resolve',requestId:request!.id,decision,expectedVersion:service.version,...(memberId?{memberId}:{})});
 const assign=(memberId:string|null)=>act({op:'assign',serviceId:service.id,dutyId,memberId,expectedVersion:service.version});
 const reason=cover.notes.find(n=>n.requestId===request?.id)?.reason;
 const offers=row.status==='empty'||(row.status==='asked'&&!request?.stale)?offersFor(cover,row):[];
 if(row.closed)return <div className="wd-board-actions"><p className="wd-board-note">This service is closed to ordinary edits.</p></div>;
 return <div className="wd-board-actions">
  {row.status==='asked'&&<p className="wd-board-note">{request?.stale?'This request no longer matches the assignment.':`${row.name||'The member'} asked off${reason?` (${reasonLabel(reason)})`:''}. They stay on this duty until you answer.`}</p>}
  {row.status==='double'&&<p className="wd-board-note">{row.name} marked this day as one they can’t serve.</p>}
  {row.status==='empty'&&<p className="wd-board-note">No one is on this duty yet.</p>}
  {offers.map(o=><div key={o.memberId} className="wd-board-buttons" role="group" aria-label={`${o.name} offered to cover ${title(dutyId)}`}>
   <span className="wd-board-note">{o.name} offered to cover.</span>
   <button type="button" className="ui-button" onClick={()=>void (row.status==='asked'?resolve('replace',o.memberId):assign(o.memberId))}>Choose {o.name}</button>
  </div>)}
  {mode==='remove'?<div className="wd-board-buttons" role="group" aria-label={`Remove ${row.name} from ${title(dutyId)}`}>
   <span className="wd-board-note">Remove {row.name} from {title(dutyId)}?</span>
   <button type="button" className="ui-button" onClick={()=>void assign(null)}>Yes, remove</button>
   <button type="button" className="ui-button ui-button-secondary" onClick={()=>setMode('')}>No</button>
  </div>:<div className="wd-board-buttons">
   {row.status==='asked'&&(request?.stale?<button type="button" className="ui-button ui-button-secondary" onClick={()=>void resolve('close')}>Close stale request</button>:<>
    <button type="button" className="ui-button" onClick={()=>setMode(m=>m==='pick'?'':'pick')}>Approve and replace</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>void resolve('open')}>Approve and leave open</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>void resolve('decline')}>Decline</button>
   </>)}
   {row.status==='empty'&&<>
    <button type="button" className="ui-button" onClick={()=>setMode(m=>m==='pick'?'':'pick')}>Assign</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>openAssistant(undefined,`Who can serve ${title(dutyId)} on ${short(service.startsAt)}, ${service.period}?`)}>Ask Little</button>
   </>}
   {(row.status==='assigned'||row.status==='double')&&<>
    <button type="button" className="ui-button" onClick={()=>setMode(m=>m==='pick'?'':'pick')}>Swap</button>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>setMode('remove')}>Remove</button>
   </>}
  </div>}
  {mode==='pick'&&picker({service,dutyId,
   currentId:row.status==='asked'?undefined:row.memberId??undefined,
   excludeId:row.status==='asked'?row.memberId??undefined:undefined,
   onSave:async id=>row.status==='asked'?(id?resolve('replace',id):resolve('open')):assign(id||null)})}
 </div>;
}

function Who({row}:{row:Row}){
 if(row.status==='empty')return <span className="wd-board-empty">Empty</span>;
 return <span className="wd-board-who">{(row.status==='asked'||row.status==='double')&&<i className="wd-dot" data-tone="warning" aria-hidden="true"/>}{row.name}</span>;
}

export default function ManageBoard({data,act,picker,onPlan,loadCover}:{data:Workspace;act:Act;picker:PickerSlot;onPlan:()=>void;loadCover?:()=>Promise<LeaderCover>}){
 // Reasons and offers to cover are extra help for the leader; the board works without them.
 const [cover,setCover]=useState<LeaderCover>(NO_COVER);
 useEffect(()=>{let live=true;loadCover?.().then(next=>{if(live)setCover(next);}).catch(()=>{});return()=>{live=false;};},[loadCover]);
 const departments=data.manageDepartments;
 const summaries=useMemo(()=>departments.map(d=>{const rows=departmentRows(data,d);return{department:d,rows,empty:rows.filter(r=>r.status==='empty'&&!r.closed).length,asked:rows.filter(r=>r.status==='asked').length,double:rows.filter(r=>r.status==='double').length,services:new Set(rows.map(r=>r.service.id)).size};}),[data,departments]);
 // The department that needs attention first leads the overview.
 const ranked=[...summaries].sort((a,b)=>(b.empty+b.asked*2+b.double)-(a.empty+a.asked*2+a.double));
 const [page,setPage]=useState(0),[chosen,setChosen]=useState<Department>(ranked[0]?.department??departments[0]);
 const [view,setView]=useState<'duties'|'requests'>('duties');
 const [query,setQuery]=useState(''),[emptyOnly,setEmptyOnly]=useState(false),[askedOnly,setAskedOnly]=useState(false),[serviceFilter,setServiceFilter]=useState(''),[memberFilter,setMemberFilter]=useState('');
 const [open,setOpen]=useState(''),[all,setAll]=useState(false);
 const current=summaries.find(s=>s.department===chosen)??summaries[0];
 if(!current)return null;
 const lead=ranked[Math.min(page,ranked.length-1)];
 const term=query.trim().toLowerCase();
 const rows=current.rows.filter(r=>(!emptyOnly||r.status==='empty')&&(!askedOnly||r.status==='asked'||r.status==='double')&&(!serviceFilter||r.service.id===serviceFilter)&&(!memberFilter||r.name===memberFilter)
  &&(!term||[title(r.dutyId),r.name,short(r.service.startsAt),r.service.period,r.service.worship].some(x=>x.toLowerCase().includes(term))));
 const services=[...new Map(rows.map(r=>[r.service.id,r.service])).values()];
 const shownServices=all?services:services.slice(0,3);
 const tableRows=all?rows:rows.slice(0,10);
 const weeks=[...new Map(services.map(s=>{const w=weekOf(s.startsAt);return[w.key,w];})).values()];
 // The first table row of each week carries the anchor the week list links to.
 const anchors=new Set<string>();const anchorFor=(r:Row)=>{const k=weekOf(r.service.startsAt).key;if(anchors.has(k))return undefined;anchors.add(k);return `wd-week-${k}`;};
 const filled=current.rows.filter(r=>r.status!=='empty').length;
 const firstAsked=current.rows.find(r=>r.status==='asked');
 const firstOffer=current.rows.find(r=>r.status==='empty'&&!r.closed&&offersFor(cover,r).length);
 const serviceOptions=[...new Map(current.rows.map(r=>[r.service.id,r.service])).values()].map(s=>({value:s.id,label:`${short(s.startsAt)} · ${s.period}`}));
 const memberOptions=[...new Set(current.rows.map(r=>r.name).filter(Boolean))].sort().map(n=>({value:n,label:n}));
 const sentence=(s:typeof current)=>{const parts=[s.empty?`${s.empty} empty ${s.empty===1?'duty':'duties'}`:'',s.asked?`${s.asked} change ${s.asked===1?'request':'requests'}`:'',s.double?`${s.double} marked off`:''].filter(Boolean);return parts.length?parts.length===1?parts[0]+'.':parts.slice(0,-1).join(', ')+' and '+parts.at(-1)+'.':'Everything is filled.';};
 const pick=(d:Department)=>{setChosen(d);setView('duties');setOpen('');setAll(false);setServiceFilter('');setMemberFilter('');document.getElementById('wd-board')?.scrollIntoView?.({behavior:'smooth',block:'start'});};
 const anyFilter=emptyOnly||askedOnly||!!serviceFilter||!!memberFilter||!!term;

 return <div className="wd-manage">
  <section className="wd-home" aria-label="Your departments">
   <div className="wd-home-hero">
    <div className="wd-home-tiles" aria-hidden="true">{TILES.map((Icon,i)=><span key={i} className="wd-home-tile" data-i={i} data-active={Icon===(ICON[lead.department]??UsersRound)||undefined}><Icon size={22}/></span>)}</div>
    <div className="wd-home-copy">
     <p className="ui-eyebrow">{lead.empty||lead.asked||lead.double?'Needs you this week':'All set'}</p>
     <h2>{lead.department}</h2>
     <p>{sentence(lead)}</p>
     <div className="wd-home-buttons">
      <button type="button" className="ui-button" onClick={onPlan}>Fill gaps</button>
      <button type="button" className="ui-button ui-button-secondary" onClick={()=>pick(lead.department)}>Details</button>
     </div>
     {ranked.length>1&&<div className="wd-pager">
      <button type="button" className="wd-pager-arrow" aria-label="Previous department" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={16}/></button>
      <span className="wd-pager-dots" aria-label={`Department ${page+1} of ${ranked.length}`} role="img">{ranked.map((r,i)=><i key={r.department} data-active={i===page||undefined}/>)}</span>
      <button type="button" className="wd-pager-arrow" aria-label="Next department" disabled={page>=ranked.length-1} onClick={()=>setPage(p=>Math.min(ranked.length-1,p+1))}><ChevronRight size={16}/></button>
     </div>}
    </div>
   </div>
   {departments.length>1&&<>
    <h3 className="wd-board-label">Departments</h3>
    <ul className="wd-dept-list">{ranked.map(s=>{const Icon=ICON[s.department]??UsersRound;return <li key={s.department}><button type="button" aria-current={s.department===current.department?'true':undefined} onClick={()=>pick(s.department)}>
     <span className="ui-icon-box" aria-hidden="true"><Icon size={18}/></span>
     <span className="wd-dept-text"><strong>{s.department}</strong><small>{s.services} {s.services===1?'service':'services'} coming up</small></span>
     {s.empty>0&&<span className="wd-pill" data-tone="danger">{s.empty} empty</span>}
     {s.asked>0&&<span className="wd-pill" data-tone="warning">{s.asked} asked off</span>}
     {s.double>0&&<span className="wd-pill" data-tone="warning">{s.double} marked off</span>}
     <ChevronRight size={18}/>
    </button></li>;})}</ul>
   </>}
  </section>

  <section className="wd-board" id="wd-board" aria-labelledby="wd-board-title">
   <header className="wd-board-head">
    <div><h2 id="wd-board-title">{current.department}</h2><p>{services[0]?month(services[0].startsAt):'Coming up'} · {current.services} {current.services===1?'service':'services'} · {current.empty} empty {current.empty===1?'duty':'duties'}</p></div>
    <button type="button" className="ui-button" onClick={onPlan}>Fill empty duties</button>
   </header>
   <nav className="wd-underline" aria-label={`${current.department} sections`}>
    <button type="button" aria-current={view==='duties'?'page':undefined} onClick={()=>setView('duties')}>Duties</button>
    <button type="button" aria-current={view==='requests'?'page':undefined} onClick={()=>setView('requests')}>Requests{current.asked>0&&<span className="ui-count">{current.asked}</span>}</button>
   </nav>
   {view==='requests'?<div className="wd-board-requests">{current.rows.filter(r=>r.status==='asked').length===0?<p className="ui-empty-state">No change requests are waiting.</p>
    :<ul className="wd-step-box">{current.rows.filter(r=>r.status==='asked').map(r=><li key={r.key} className="wd-step-row" data-open="true"><div className="wd-step-line"><span>{title(r.dutyId)} · {short(r.service.startsAt)}, {r.service.period}</span><Who row={r}/></div><Actions row={r} act={act} picker={picker} cover={cover}/></li>)}</ul>}</div>
   :<>
    <dl className="wd-stats" aria-label="This department at a glance">
     <div><dt>Filled</dt><dd>{filled} of {current.rows.length}</dd></div>
     <div><dt>Change requests</dt><dd>{current.asked?`${current.asked} waiting`:'None'}</dd></div>
     <div><dt>Double duties</dt><dd>{current.double||'None'}</dd></div>
    </dl>
    <div className="wd-filters">
     <label className="ui-search"><Search size={18}/><span className="ui-visually-hidden">Search duties or names</span><input type="search" placeholder="Search duties or names…" value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off"/></label>
     <div className="wd-chips" role="group" aria-label="Filters">
      <button type="button" className="wd-chip" aria-pressed={emptyOnly} onClick={()=>setEmptyOnly(v=>!v)}>{emptyOnly?<X size={14}/>:'+'} Empty only</button>
      <button type="button" className="wd-chip" aria-pressed={askedOnly} onClick={()=>setAskedOnly(v=>!v)}>{askedOnly?<X size={14}/>:'+'} Asked off</button>
      <span className="wd-chip-picker" data-set={serviceFilter?true:undefined}><Picker label="Service" hideLabel value={serviceFilter} placeholder="+ Service" options={[{value:'*',label:'Any service'},...serviceOptions]} onChange={v=>setServiceFilter(v==='*'?'':v)}/></span>
      <span className="wd-chip-picker" data-set={memberFilter?true:undefined}><Picker label="Member" hideLabel value={memberFilter} placeholder="+ Member" options={[{value:'*',label:'Anyone'},...memberOptions]} onChange={v=>setMemberFilter(v==='*'?'':v)}/></span>
      {anyFilter&&<button type="button" className="wd-chip wd-chip-clear" onClick={()=>{setQuery('');setEmptyOnly(false);setAskedOnly(false);setServiceFilter('');setMemberFilter('');}}>Clear</button>}
     </div>
    </div>
    {firstAsked&&!askedOnly&&<p className="wd-callout"><Info size={18}/><span>{firstAsked.name||'A member'} asked off {title(firstAsked.dutyId)} on {short(firstAsked.service.startsAt)}. Open the duty to answer.</span></p>}
    {firstOffer&&<p className="wd-callout"><Info size={18}/><span>{offersFor(cover,firstOffer)[0].name} offered to cover {title(firstOffer.dutyId)} on {short(firstOffer.service.startsAt)}. Open the duty to answer.</span></p>}
    {rows.length===0?<p className="ui-empty-state">{anyFilter?'No duties match these filters.':'No services are coming up for this department.'}</p>:<div className="wd-board-grid">
     {/* Phone: dated step list with bordered rows that open to their actions. */}
     <ol className="wd-steps" aria-label={`${current.department} duties by service`}>
      {shownServices.map(s=><li key={s.id} className="wd-step">
       <span className="wd-step-date" aria-hidden="true"><b>{dayNum(s.startsAt)}</b><small>{weekDay(s.startsAt)}</small></span>
       <div className="wd-step-body">
        <h3 className="wd-step-title"><span>{s.period}</span><span className="wd-step-time">{short(s.startsAt)} · {serviceClock(s.startsAt)}</span></h3>
        <ul className="wd-step-box">{rows.filter(r=>r.service.id===s.id).map(r=>{const isOpen=open===r.key;return <li key={r.key} className="wd-step-row" data-open={isOpen||undefined}>
         <button type="button" className="wd-step-line" aria-expanded={isOpen} aria-label={`${title(r.dutyId)}, ${short(s.startsAt)} ${s.period}: ${r.status==='empty'?'Empty':r.name+(r.status==='asked'?', asked off':r.status==='double'?', marked off':'')}`} onClick={()=>setOpen(isOpen?'':r.key)}>
          <ChevronRight size={16} className="wd-step-chevron"/><span>{title(r.dutyId)}</span><Who row={r}/>
         </button>
         {isOpen&&<Actions row={r} act={act} picker={picker} cover={cover}/>}
        </li>;})}</ul>
       </div>
      </li>)}
     </ol>
     {/* Computer: a quiet table and an "On this page" week list. */}
     <div className="wd-table-wrap" data-faded={!all&&rows.length>tableRows.length||undefined}>
      <table className="wd-table">
       <thead><tr><th scope="col">Service</th><th scope="col">Duty</th><th scope="col">Member</th><th scope="col">Status</th><th scope="col"><span className="ui-visually-hidden">Actions</span></th></tr></thead>
       <tbody>{tableRows.map(r=>{const isOpen=open===r.key;return [<tr key={r.key} id={anchorFor(r)} data-open={isOpen||undefined}>
        <td>{short(r.service.startsAt)} · {r.service.period}</td><td>{title(r.dutyId)}</td><td>{r.name||<span className="wd-muted">No one yet</span>}</td>
        <td><span className="wd-status"><i className="wd-dot" data-tone={r.status==='asked'||r.status==='double'?'warning':r.status==='empty'?'muted':'ok'} aria-hidden="true"/>{STATUS[r.status]}</span></td>
        <td><button type="button" className="wd-more" aria-expanded={isOpen} aria-label={`Actions for ${title(r.dutyId)}, ${short(r.service.startsAt)} ${r.service.period}`} onClick={()=>setOpen(isOpen?'':r.key)}><MoreHorizontal size={18}/></button></td>
       </tr>,isOpen&&<tr key={r.key+':actions'} className="wd-table-actions"><td colSpan={5}><Actions row={r} act={act} picker={picker} cover={cover}/></td></tr>];})}</tbody>
      </table>
     </div>
     {weeks.length>1&&<nav className="wd-onpage" aria-label="On this page"><p>On this page</p><ul>{weeks.map((w,i)=><li key={w.key}><a href={`#wd-week-${w.key}`} aria-current={i===0?'true':undefined}>{w.label}</a></li>)}</ul></nav>}
    </div>}
    {services.length>3&&<p className="wd-board-foot"><span>1–{all?services.length:3} of {services.length} services</span><button type="button" className="ui-text-action" onClick={()=>setAll(v=>!v)}>{all?'Show fewer':'Show all'}</button></p>}
   </>}
  </section>
 </div>;
}
