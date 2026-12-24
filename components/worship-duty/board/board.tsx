'use client';
/**
 * Worship Duty, rebuilt inside lvz.app (one app plan, thread A1, Slice 1): My Duty, Schedule and Tasks.
 * Layout follows the duty app's approved compact design (worship-duty-app DESIGN-LOCK.md, Dec 17 2026)
 * inside the lvz.app frame: color only for meaning (feasts, waiting, open) plus the member's own pastel.
 * Every name and action comes from worship_board; the database checks every change again.
 */
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {addDays,addMonths,boardDutyFilled,dayLong,dayShort,departmentName,dutyName,slotName,isFeast,monthName,myDuties,pendingRequest,started,tasksFor,vegasClock,vegasDay,waitingSwap,weekdayShort,WorshipError} from '../../../lib/worship-duty/board-contract';
import {PendingMatch,PendingMatchNote} from '../pending-match';
import type {Board,BoardDuty,BoardService,BoardSwap,SwapOptions} from '../../../lib/worship-duty/board-contract';
import {guidanceDepartment,guidanceRole,isGuidanceDuty} from '../../../lib/worship-duty/domain';
import {REASONS} from '../../../lib/worship-duty/cover-contract';
import {ArrowDown,ArrowUp,ChevronLeft,ChevronRight,Check,Clock3,CalendarDays} from '../../home-icons';
import {EmptyState,Glass,Tag} from '../../ui-kit';
import {ASSISTANT_SAVED,WORSHIP_CHANGED} from '../../assistant/host';
import {Sheet} from './sheet';
import {SendFeedback} from './feedback';
import {AskedToCover} from './cover-asks';
import {createBoardClient} from './client';
import type {BoardClient,WriteGroup} from './client';
import './board.css';

export type BoardView='mine'|'schedule'|'tasks';
export const PASTELS=['peach','mint','lavender','sky','butter','rose','sage','lilac'] as const;
type Pastel=typeof PASTELS[number];
const PASTEL_KEY='lvz-wd-pastel',FILTER_KEY='lvz-wd-schedule-filter',CALENDAR_KEY='lvz-wd-schedule-calendar';
/** The same name always gives the same color until the member picks one (kept on this device, as in the duty app). */
export function pastelOf(name:string):Pastel{let h=0;for(const c of name.trim().toLowerCase())h=(h*31+c.codePointAt(0)!)>>>0;return PASTELS[h%PASTELS.length];}
const read=(key:string)=>{try{return localStorage.getItem(key);}catch{return null;}};
const write=(key:string,value:string)=>{try{localStorage.setItem(key,value);}catch{/* private mode */}};
const monthEnd=(m:string)=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7)),0)).toISOString().slice(0,10);
type Act=(group:WriteGroup,command:Record<string,unknown>,done?:string)=>Promise<boolean>;

export default function WorshipBoard({view,client,onTasks}:{view:BoardView;client?:BoardClient;onTasks?:(count:number)=>void}){
 const api=useMemo(()=>client??createBoardClient(),[client]);
 const [today]=useState(()=>vegasDay(Date.now()));
 const [month,setMonth]=useState(today.slice(0,7));
 const [board,setBoard]=useState<Board|null>(null),[loading,setLoading]=useState(true),[pending,setPending]=useState(false);
 const [issue,setIssue]=useState<WorshipError|null>(null),[message,setMessage]=useState('');
 const [pastel,setPastel]=useState<Pastel|null>(null);
 // On a phone the Schedule shows one service per page; the calendar button brings the month back (kept on this device).
 const [calendar,setCalendar]=useState(false);
 useEffect(()=>{setCalendar(read(CALENDAR_KEY)==='on');},[]);
 const generation=useRef(0);
 const range=view==='tasks'?[today,addDays(today,90)]:[`${month}-01`,monthEnd(month)];
 const [from,to]=range;
 const load=useCallback(async()=>{
  const n=++generation.current;setLoading(true);
  try{const next=await api.board(from,to);if(n!==generation.current)return;setBoard(next);setIssue(null);}
  catch(e){if(n===generation.current)setIssue(e instanceof WorshipError?e:new WorshipError('Worship Duty is unavailable right now.',503,'unavailable'));}
  finally{if(n===generation.current)setLoading(false);}
 },[api,from,to]);
 useEffect(()=>{void load();},[load]);
 // Little's saves reload this view; this view's own saves tell Little and My Week.
 useEffect(()=>{const on=()=>void load();window.addEventListener(ASSISTANT_SAVED,on);return()=>window.removeEventListener(ASSISTANT_SAVED,on);},[load]);
 useEffect(()=>{const saved=read(PASTEL_KEY);setPastel(PASTELS.includes(saved as Pastel)?saved as Pastel:null);},[]);
 const tasks=board?tasksFor(board):null;
 useEffect(()=>{if(tasks)onTasks?.(tasks.count);},[tasks?.count,onTasks]);
 const act:Act=async(group,command,done='Saved.')=>{
  if(pending)return false;setPending(true);setMessage('');setIssue(null);
  try{await api.write(group,command);setMessage(done);await load();window.dispatchEvent(new Event(WORSHIP_CHANGED));return true;}
  catch(e){setIssue(e instanceof WorshipError?e:new WorshipError('Nothing was saved. Try again.',503,'unavailable'));return false;}
  finally{setPending(false);}
 };
 const color=pastel??(board?pastelOf(board.me.name):'sky');
 return <div className="wdb" data-pastel={color} aria-busy={loading||pending}>
  {message&&<p className="ui-notice" data-tone="success" role="status">{message}</p>}
  {issue&&<div className="ui-notice" data-tone={issue.status===409?'warning':'danger'} role="alert"><p>{issue.message}</p>{issue.status!==422&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>void load()}>Reload</button>}</div>}
  {!board&&loading&&<Glass className="wdb-empty"><EmptyState icon={<Clock3/>} title="Loading your duties" role="status"/></Glass>}
  {board&&<fieldset className="wdb-controls" disabled={pending}>
   {view!=='tasks'&&<MonthBar month={month} onMonth={setMonth} today={today} calendar={view==='schedule'?calendar:undefined} onCalendar={on=>{setCalendar(on);write(CALENDAR_KEY,on?'on':'off');}}/>}
   {view==='mine'&&<MyDuty board={board} month={month} today={today} act={act} api={api}/>}
   {view==='schedule'&&<Schedule board={board} month={month} today={today} act={act} calendar={calendar} onMonth={setMonth}/>}
   {view==='tasks'&&<AskedToCover client={api} catalog={board.catalog} onAnswered={()=>{void load();window.dispatchEvent(new Event(WORSHIP_CHANGED));}}/>}
   {view==='tasks'&&<Tasks board={board} act={act}/>}
   {view==='mine'&&<PastelRow value={color} onChange={p=>{setPastel(p);write(PASTEL_KEY,p);}}/>}
   {view==='mine'&&<SendFeedback client={api}/>}
  </fieldset>}
 </div>;
}

function MonthBar({month,onMonth,today,calendar,onCalendar}:{month:string;onMonth:(m:string)=>void;today:string;calendar?:boolean;onCalendar:(on:boolean)=>void}){
 return <div className="wdb-monthbar">
  <h2>{monthName(month)}</h2>
  {month!==today.slice(0,7)&&<button type="button" className="wdb-chip" onClick={()=>onMonth(today.slice(0,7))}>Today</button>}
  {calendar!==undefined&&<button type="button" className="wdb-round wdb-calendar-toggle" aria-label="Month calendar" aria-pressed={calendar} onClick={()=>onCalendar(!calendar)}><CalendarDays size={20}/></button>}
  <button type="button" className="wdb-round" aria-label="Previous month" onClick={()=>onMonth(addMonths(month,-1))}><ChevronLeft size={20}/></button>
  <button type="button" className="wdb-round" aria-label="Next month" onClick={()=>onMonth(addMonths(month,1))}><ChevronRight size={20}/></button>
 </div>;
}

/* My Duty ------------------------------------------------------------------------------------------ */
function MyDuty({board,month,today,act,api}:{board:Board;month:string;today:string;act:Act;api:BoardClient}){
 const mine=myDuties(board);
 const nextKey=mine.find(x=>!started(x.service,board.now))?.service.id;
 const [open,setOpen]=useState<string|null>(null);
 const [sheet,setSheet]=useState<{service:BoardService;duty:BoardDuty}|null>(null);
 const opened=open??(nextKey?nextKey+':'+mine.find(x=>x.service.id===nextKey)!.duty.dutyId:null);
 const dates=[...new Set(board.services.filter(s=>s.status!=='draft').map(s=>vegasDay(s.startsAt)))].filter(d=>d.startsWith(month)).sort();
 const waiting=[...board.requests.filter(r=>r.status==='pending'&&Date.parse(r.startsAt)>Date.parse(board.now)).map(r=>({key:'r'+r.id,label:'Waiting',duty:r.dutyId,when:r.startsAt,run:()=>act('duty',{op:'withdraw',requestId:r.id},'Request withdrawn.')})),
  ...board.swaps.filter(w=>w.fromMe&&(w.status==='pending'||w.status==='accepted')).map(w=>({key:'s'+w.id,label:w.status==='pending'?'Swap asked':'Swap agreed',duty:w.dutyId,when:w.startsAt,run:()=>act('board',{op:'swap_withdraw',swapId:w.id},'Swap withdrawn.')}))];
 return <section aria-label="My duties">
  {waiting.length>0&&<ul className="wdb-waiting" aria-label="Waiting for an answer">{waiting.map(w=><li key={w.key} className="wdb-pill-row">
   <Tag tone="warning">{w.label}</Tag><span><strong>{dutyName(board.catalog,w.duty)}</strong> · {dayShort(vegasDay(w.when))}</span>
   <button type="button" className="wdb-text-button" onClick={()=>void w.run()}>Withdraw</button></li>)}</ul>}
  {dates.length===0?<Glass className="wdb-empty"><EmptyState icon={<CalendarDays/>} title="No services this month"/></Glass>
  :<ol className="wdb-timeline">{dates.map(date=>{
   const services=board.services.filter(s=>vegasDay(s.startsAt)===date&&s.status!=='draft');
   const own=services.flatMap(s=>s.duties.filter(d=>d.isMine).map(d=>({service:s,duty:d})));
   const feast=services.some(s=>isFeast(s.worship));
   return <li key={date} className="wdb-day" data-mine={own.length>0||undefined} data-past={date<today||undefined} data-today={date===today||undefined}>
    <span className="wdb-date" data-feast={feast||undefined}><strong>{Number(date.slice(8))}</strong><small>{date===today?'Today':weekdayShort(date)}</small></span>
    {own.length===0?<p className="wdb-quiet">{services.map(s=>`${s.worship} ${s.period}`).join(' · ')}{feast&&<span className="wdb-feast-mark">Feast</span>}</p>
    :<div className="wdb-cards">{own.map(({service:s,duty:d})=>{
     const key=s.id+':'+d.dutyId,isOpen=opened===key,req=pendingRequest(board,s.id,d.dutyId),swap=waitingSwap(board,s.id,d.dutyId),past=started(s,board.now);
     const guidance=isGuidanceDuty(d.dutyId);
     const team=s.duties.filter(x=>x.department===d.department);
     return <article key={key} className="wdb-card" data-open={isOpen||undefined} data-cancelled={s.status==='cancelled'||undefined}>
      <button type="button" className="wdb-card-head" data-guidance={guidance||undefined} aria-expanded={isOpen} onClick={()=>setOpen(isOpen?'':key)}>
       <span className="wdb-time">{vegasClock(s.startsAt)}</span><strong>{guidance?<>Guidance Teacher <span className="wdb-sanctuary">{slotName(board.catalog,d.dutyId)}</span></>:dutyName(board.catalog,d.dutyId)}</strong>
       {s.status==='cancelled'?<Tag tone="danger">Cancelled</Tag>:req?<Tag tone="warning">Waiting</Tag>:swap?<Tag tone="warning">Swap</Tag>:d.conflict?<Tag tone="warning">Day off</Tag>:null}
       <ChevronRight size={18} className="wdb-chev"/>
      </button>
      {isOpen&&<div className="wdb-card-body">
       <p className="wdb-meta">{s.worship} · {s.period}{!guidance&&' · '+s.place}</p>
       <p className="wdb-team-title">{guidance?guidanceRole:departmentName(board.catalog,d.department)+' team'}</p>
       <ul className="wdb-team">{team.map(x=><li key={x.dutyId} data-mine={x.isMine||undefined}><span>{slotName(board.catalog,x.dutyId)}</span><strong>{x.isMine?'You':x.name??'Open'}</strong></li>)}</ul>
       {d.conflict&&<p className="wdb-note">You marked this day off. You are still on this duty until your leader changes it.</p>}
       {!past&&s.status==='published'&&<div className="wdb-actions">
        {req?<button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('duty',{op:'withdraw',requestId:req.id},'Request withdrawn.')}>Withdraw request</button>
         :<button type="button" className="ui-button ui-button-secondary" disabled={!!swap} onClick={()=>setSheet({service:s,duty:d})}>Can't make it</button>}
        {swap&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('board',{op:'swap_withdraw',swapId:swap.id},'Swap withdrawn.')}>Withdraw swap</button>}
       </div>}
      </div>}
     </article>;})}</div>}
   </li>;})}</ol>}
  <CantMakeIt key={sheet?sheet.service.id+sheet.duty.dutyId:'none'} board={board} target={sheet} onClose={()=>setSheet(null)} act={act} api={api}/>
 </section>;
}

/* I can't make it: ask the leader (with an optional reason, open for cover) or, when swaps are on, a teammate. */
function CantMakeIt({board,target,onClose,act,api}:{board:Board;target:{service:BoardService;duty:BoardDuty}|null;onClose:()=>void;act:Act;api:BoardClient}){
 const [mode,setMode]=useState<'leader'|'swap'>('leader'),[reason,setReason]=useState(''),[cover,setCover]=useState(true);
 const [options,setOptions]=useState<SwapOptions|null>(null),[loadError,setLoadError]=useState('');
 useEffect(()=>{if(mode!=='swap'||!target||options)return;let gone=false;api.swapOptions(target.service.id,target.duty.dutyId).then(o=>{if(!gone)setOptions(o);}).catch(e=>{if(!gone)setLoadError(e instanceof Error?e.message:'Teammates could not be loaded.');});return()=>{gone=true;};},[mode,target,options,api]);
 if(!target)return <Sheet open={false} title="I can't make it" onClose={onClose}>{null}</Sheet>;
 const {service:s,duty:d}=target,title=dutyName(board.catalog,d.dutyId);
 const ask=async()=>{if(await act('cover',{op:'ask',serviceId:s.id,dutyId:d.dutyId,expectedVersion:s.version,cover,...(reason?{reason}:{})},'Sent to your leader. You stay on this duty until they answer.'))onClose();};
 const swap=async(memberId:string,ret?:{serviceId:string;dutyId:string;version:number})=>{if(await act('board',{op:'swap_ask',serviceId:s.id,dutyId:d.dutyId,expectedVersion:d.version,memberId,returnServiceId:ret?.serviceId??null,returnDutyId:ret?.dutyId??null,returnVersion:ret?.version??null},'Swap asked. Your teammate answers, then a leader approves.'))onClose();};
 return <Sheet open title="I can't make it" onClose={onClose}>
  <p className="wdb-sheet-lede"><strong>{title}</strong> · {dayLong(vegasDay(s.startsAt))}, {vegasClock(s.startsAt)}</p>
  {board.settings.swaps&&<div className="ui-segmented wdb-segmented" role="tablist" aria-label="How to hand it over">
   <button type="button" role="tab" aria-selected={mode==='leader'} onClick={()=>setMode('leader')}>Ask my leader</button>
   <button type="button" role="tab" aria-selected={mode==='swap'} onClick={()=>setMode('swap')}>Swap with a teammate</button>
  </div>}
  {mode==='leader'?<>
   <p className="wdb-label">Reason (optional, only your leader sees it)</p>
   <div className="wdb-chips">{REASONS.map(([value,label])=><button type="button" key={value} className="wdb-chip" aria-pressed={reason===value} onClick={()=>setReason(reason===value?'':value)}>{label}</button>)}</div>
   <label className="wdb-check"><input type="checkbox" checked={cover} onChange={e=>setCover(e.target.checked)}/>Let trained teammates offer to cover</label>
   <p className="wdb-note">You stay on this duty until your leader answers.</p>
   <button type="button" className="ui-button ui-button-block" onClick={()=>void ask()}>Send to my leader</button>
  </>:<>
   {loadError&&<p className="ui-notice" data-tone="warning">{loadError}</p>}
   {!options&&!loadError&&<p className="wdb-note" role="status">Finding teammates who can take it…</p>}
   {options&&options.teammates.length===0&&<p className="wdb-note">No teammate can take this duty that day. Ask your leader instead.</p>}
   {options&&<ul className="wdb-swap-list">{options.teammates.map(t=><li key={t.memberId}>
    <strong>{t.name}</strong>
    <div className="wdb-chips">
     {t.oneWay&&<button type="button" className="wdb-chip" onClick={()=>void swap(t.memberId)}>Takes it</button>}
     {t.returns.map(r=><button type="button" key={r.serviceId+r.dutyId} className="wdb-chip" onClick={()=>void swap(t.memberId,r)}>I take {dutyName(board.catalog,r.dutyId)}, {dayShort(vegasDay(r.startsAt))}</button>)}
    </div>
   </li>)}</ul>}
  </>}
 </Sheet>;
}

/* Schedule ----------------------------------------------------------------------------------------- */
function Schedule({board,month,today,act,calendar,onMonth}:{board:Board;month:string;today:string;act:Act;calendar:boolean;onMonth:(m:string)=>void}){
 const split=useRef<HTMLDivElement>(null);
 const [current,setCurrent]=useState(''),[mineOnly,setMineOnly]=useState(false),[wide,setWide]=useState(false);
 useEffect(()=>{setMineOnly(read(FILTER_KEY)==='mine');},[]);
 const chooseFilter=(mine:boolean)=>{setMineOnly(mine);write(FILTER_KEY,mine?'mine':'all');};
 // Two panes fit from 600 px of page, whatever the device: Little beside the page or a fold changes it (board.css).
 useLayoutEffect(()=>{
  const el=split.current;if(!el)return;
  const measure=()=>setWide(el.clientWidth>=600);
  measure();const watch=new ResizeObserver(measure);watch.observe(el);
  return()=>watch.disconnect();
 },[]);
 const services=useMemo(()=>[...board.services].sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)),[board.services]);
 const on=(d:string)=>services.filter(s=>vegasDay(s.startsAt)===d);
 // Without a choice the schedule opens on the next service, or on the last one of a past month.
 const shown=services.find(s=>s.id===current)??services.find(s=>!started(s,board.now))??services[services.length-1];
 // Keep that choice, so a service that starts while it is being read does not turn its own page.
 const opened=shown?.id;
 useEffect(()=>{if(opened)setCurrent(opened);},[opened]);
 const active=shown?vegasDay(shown.startsAt):'';
 const first=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7))-1,1)).getUTCDay();
 const count=Number(monthEnd(month).slice(8));
 const mineDepartments=new Set(board.me.departments);
 const filter=(d:BoardDuty)=>!mineOnly||mineDepartments.has(d.department)||d.isMine;
 return <div className="wdb-split" ref={split}>
  {(wide||calendar)&&<div className="wdb-list-pane">
   <div className="wdb-grid" role="group" aria-label={`Services in ${monthName(month)}`}>
    {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(w=><abbr key={w} title={w}>{w}</abbr>)}
    {Array.from({length:first},(_,n)=><span key={'b'+n} aria-hidden="true"/>)}
    {Array.from({length:count},(_,n)=>{const d=`${month}-${String(n+1).padStart(2,'0')}`,list=on(d),mine=list.some(s=>s.duties.some(x=>x.isMine)),open=list.some(s=>!started(s,board.now)&&s.duties.some(x=>!boardDutyFilled(x)));
     return <button type="button" key={d} className="wdb-cell" disabled={!list.length} aria-pressed={d===active} data-today={d===today||undefined} data-mine={mine||undefined} data-open={open||undefined} data-feast={list.some(s=>isFeast(s.worship))||undefined}
      aria-label={`${dayLong(d)}${list.length?`, ${list.length} ${list.length===1?'service':'services'}`:''}${mine?', you serve':''}`} onClick={()=>setCurrent(list[0].id)}>{n+1}</button>;})}
   </div>
   <ul className="ui-legend wdb-legend"><li><i data-k="mine"/>You serve</li><li><i data-k="open"/>Open duty</li><li><i data-k="feast"/>Feast</li></ul>
   <div className="ui-segmented wdb-segmented" role="group" aria-label="Whose duties">
    <button type="button" aria-pressed={!mineOnly} onClick={()=>chooseFilter(false)}>Everyone</button>
    <button type="button" aria-pressed={mineOnly} onClick={()=>chooseFilter(true)}>My departments</button>
   </div>
  </div>}
  <div className="wdb-item-pane">
   {!shown?<Glass className="wdb-empty"><EmptyState icon={<CalendarDays/>} title="No services this month"/></Glass>
   :wide||!calendar?<ServicePager board={board} services={services} current={shown.id} onCurrent={setCurrent} filter={filter} act={act} month={month} onMonth={onMonth} onShowAll={mineOnly?()=>chooseFilter(false):undefined}/>
   :<DayPane board={board} date={active} services={on(active)} filter={filter} act={act}/>}
  </div>
 </div>;
}

/**
 * One service per page (Anthony, 2026-12-24): a swipe up or down moves a whole page to the next service, and the dots on
 * the right show how many there are. A roster taller than the screen scrolls inside its page before the next one comes.
 */
function ServicePager({board,services,current,onCurrent,filter,act,month,onMonth,onShowAll}:{board:Board;services:BoardService[];current:string;onCurrent:(id:string)=>void;filter:(d:BoardDuty)=>boolean;act:Act;month:string;onMonth:(m:string)=>void;onShowAll?:()=>void}){
 const scroller=useRef<HTMLDivElement>(null);
 const place=useRef({id:'',size:'',into:0}),wanted=useRef(current);wanted.current=current;
 const sizeOf=(el:HTMLElement)=>el.clientWidth+'x'+el.clientHeight;
 const show=useCallback((id:string,into=0)=>{
  const el=scroller.current,page=el?.querySelector<HTMLElement>(`[data-service="${id}"]`);if(!el||!page)return;
  const at=Math.max(0,Math.min(into,page.offsetHeight-el.clientHeight));
  el.scrollTo({top:page.offsetTop+at,behavior:'instant'});place.current={id,size:sizeOf(el),into:at};
 },[]);
 // The pages fill what is left between the month bar and the bottom bar, and keep the same service and line when that changes.
 useLayoutEffect(()=>{
  const el=scroller.current;if(!el)return;
  const fit=()=>{
   const frame=el.closest('.app-frame'),below=frame?parseFloat(getComputedStyle(frame).paddingBottom)||0:0;
   const room=Math.floor(window.innerHeight-(el.getBoundingClientRect().top+window.scrollY)-below),height=Math.max(180,room)+'px';
   if(el.style.height!==height)el.style.height=height;
   // On the shortest screens the pages reach below the window, so a swipe at their end moves the window too.
   el.style.overscrollBehavior=room<180?'auto':'';
   if(sizeOf(el)!==place.current.size)show(wanted.current,place.current.id===wanted.current?place.current.into:0);
  };
  fit();const watch=new ResizeObserver(fit);watch.observe(document.body);watch.observe(el);window.addEventListener('resize',fit);
  return()=>{watch.disconnect();window.removeEventListener('resize',fit);};
 },[show]);
 const ids=services.map(s=>s.id).join();
 useLayoutEffect(()=>{if(place.current.id!==current)show(current);},[current,ids,show]);
 const scrolled=()=>{
  const el=scroller.current;if(!el||sizeOf(el)!==place.current.size)return;
  const middle=el.scrollTop+el.clientHeight/2;
  let id='';for(const page of el.querySelectorAll<HTMLElement>('[data-service]')){if(page.offsetTop>middle)break;id=page.dataset.service!;place.current.into=Math.max(0,el.scrollTop-page.offsetTop);}
  if(id&&id!==place.current.id){place.current.id=id;onCurrent(id);}
 };
 const days=services.map(s=>vegasDay(s.startsAt)),next=addMonths(month,1),at=services.findIndex(s=>s.id===current);
 return <div className="wdb-pager">
  <div className="wdb-turn">
   <p><strong>{dayLong(days[at])}</strong><span aria-live="polite">{at+1} of {services.length}</span></p>
   <button type="button" className="wdb-round" aria-label="Previous service" disabled={at<=0} onClick={()=>onCurrent(services[at-1].id)}><ArrowUp size={18}/></button>
   <button type="button" className="wdb-round" aria-label="Next service" disabled={at===services.length-1} onClick={()=>onCurrent(services[at+1].id)}><ArrowDown size={18}/></button>
  </div>
  <div className="wdb-pages" ref={scroller} onScroll={scrolled} tabIndex={0} role="region" aria-label="Services, one per page">
   {services.map((s,n)=>{
    const visible=s.duties.filter(filter),mixed=visible.some(d=>!d.matchPending&&boardDutyFilled(d));
    return <section key={s.id} className="wdb-page" data-service={s.id} aria-label={`${s.worship}, ${s.period}, ${dayLong(days[n])}`}>
     {visible.some(d=>d.matchPending&&maySeePending(board,d))&&<PendingMatchNote mixed={mixed}/>}
     <ServiceRoster board={board} service={s} filter={filter} act={act} mixed={mixed} full/>
     {onShowAll&&<button type="button" className="wdb-text-button" onClick={onShowAll}>Show every department</button>}
     <AwayButton board={board} date={days[n]} act={act}/>
     {n===services.length-1&&<button type="button" className="ui-button ui-button-secondary ui-button-block wdb-next-month" onClick={()=>onMonth(next)}>{monthName(next)}<ChevronRight size={18}/></button>}
    </section>;})}
  </div>
  {/* Dots in the member's own color are the services they serve at. */}
  {services.length>1&&<ol className="wdb-dots" aria-hidden="true">{services.map((s,n)=><li key={s.id} data-current={s.id===current||undefined} data-mine={s.duties.some(d=>d.isMine)||undefined} data-newday={n>0&&days[n]!==days[n-1]||undefined}/>)}</ol>}
 </div>;
}

const maySeePending=(board:Board,d:BoardDuty)=>board.me.owner||board.me.manages.includes(d.department);

function DayPane({board,date,services,filter,act}:{board:Board;date:string;services:BoardService[];filter:(d:BoardDuty)=>boolean;act:Act}){
 const visible=services.flatMap(s=>s.duties.filter(filter));
 const mixed=visible.some(d=>!d.matchPending&&boardDutyFilled(d));
 return <section className="wdb-dayp" aria-label={dayLong(date)}>
  <h2 className="wdb-day-title">{dayLong(date)}</h2>
  {visible.some(d=>d.matchPending&&maySeePending(board,d))&&<PendingMatchNote mixed={mixed}/>}
  {services.map(s=><ServiceRoster key={s.id} board={board} service={s} filter={filter} act={act} mixed={mixed}/>)}
  <AwayButton board={board} date={date} act={act}/>
 </section>;
}

/** One service: its time, place and every department with its people. full: its own page, so the end time shows too. */
function ServiceRoster({board,service:s,filter,act,mixed,full=false}:{board:Board;service:BoardService;filter:(d:BoardDuty)=>boolean;act:Act;mixed:boolean;full?:boolean}){
 const shown=s.duties.filter(filter),groups=[...new Set(shown.map(d=>d.department))];
 return <article className="wdb-service">
  <header className="wdb-service-head"><div><h3>{s.worship}</h3><small>{s.period} · {s.place}</small></div><span className="wdb-time-chip">{vegasClock(s.startsAt)}{full&&` to ${vegasClock(s.endsAt)}`}</span>
   {s.status!=='published'&&<Tag tone={s.status==='cancelled'?'danger':'warning'}>{s.status==='cancelled'?'Cancelled':'Draft'}</Tag>}</header>
  {s.note&&<p className="wdb-note">{s.note}</p>}
  {groups.length===0&&<p className="wdb-note">No duties to show.</p>}
  {groups.map(g=><div key={g} className="wdb-dept">
   <p className="wdb-team-title">{departmentName(board.catalog,g)}</p>
   {g===guidanceDepartment&&<p className="wdb-note">{guidanceRole}</p>}
   <ul className="wdb-team">{shown.filter(d=>d.department===g).map(d=><li key={d.dutyId} data-mine={d.isMine||undefined} data-open={!boardDutyFilled(d)||undefined}>
    <span>{slotName(board.catalog,d.dutyId)}</span>
    <strong>{d.isMine?'You':d.name??(boardDutyFilled(d)?'Assigned member':'Open')}{d.matchPending&&maySeePending(board,d)&&<PendingMatch mixed={mixed}/>}</strong>
    {d.canCover&&!d.matchPending&&!started(s,board.now)&&(d.offered
     ?<button type="button" className="wdb-text-button" onClick={()=>void act('cover',{op:'take_back',serviceId:s.id,dutyId:d.dutyId},'Offer taken back.')}>Take back</button>
     :<button type="button" className="wdb-text-button" onClick={()=>void act('cover',{op:'offer',serviceId:s.id,dutyId:d.dutyId},'Offer sent. The leader decides.')}>I can cover</button>)}
   </li>)}</ul>
  </div>)}
 </article>;
}

function AwayButton({board,date,act}:{board:Board;date:string;act:Act}){
 if(date<vegasDay(board.now))return null;
 const off=board.daysOff.includes(date);
 return <button type="button" className="ui-button ui-button-secondary ui-button-block" onClick={()=>void act('duty',{op:'availability',day:date,unavailable:!off,expectedVersion:board.availabilityVersion},off?'Day off removed.':'Marked as a day off. Your duties stay until your leader changes them.')}>{off?`Remove day off on ${dayShort(date)}`:`I'm away on ${dayShort(date)}`}</button>;
}

/* Tasks -------------------------------------------------------------------------------------------- */
function Tasks({board,act}:{board:Board;act:Act}){
 const t=tasksFor(board);
 const swapLine=(w:BoardSwap)=>`${dutyName(board.catalog,w.dutyId)}, ${dayShort(vegasDay(w.startsAt))}`+(w.returnDutyId&&w.returnStartsAt?` for ${dutyName(board.catalog,w.returnDutyId)}, ${dayShort(vegasDay(w.returnStartsAt))}`:'');
 const empty=!t.answer.length&&!t.approve.length&&!t.cover.length&&!t.mine.length&&!t.swaps.length;
 return <section aria-label="Tasks" className="wdb-tasks">
  {empty&&<Glass className="wdb-empty"><EmptyState icon={<Check/>} title="Nothing waiting"/></Glass>}
  {t.answer.length>0&&<TaskGroup title="Asked of you">{t.answer.map(w=><li key={w.id}><div><strong>{w.fromName} asks you to swap</strong><small>{swapLine(w)}</small></div>
   <div className="wdb-row-actions"><button type="button" className="ui-button" onClick={()=>void act('board',{op:'swap_answer',swapId:w.id,answer:'accept'},'You said yes. A leader approves next.')}>Yes</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('board',{op:'swap_answer',swapId:w.id,answer:'decline'},'You said no.')}>No</button></div></li>)}</TaskGroup>}
  {t.approve.length>0&&<TaskGroup title="Swaps to approve">{t.approve.map(w=><li key={w.id}><div><strong>{w.fromName} and {w.toName}</strong><small>{swapLine(w)}</small></div>
   <div className="wdb-row-actions"><button type="button" className="ui-button" onClick={()=>void act('board',{op:'swap_decide',swapId:w.id,answer:'approve'},'Swap approved. Both duties changed.')}>Approve</button><button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('board',{op:'swap_decide',swapId:w.id,answer:'decline'},'Swap declined.')}>Decline</button></div></li>)}</TaskGroup>}
  {t.cover.length>0&&<TaskGroup title="You can cover">{t.cover.map(({service:s,duty:d})=><li key={s.id+d.dutyId}><div><strong>{dutyName(board.catalog,d.dutyId)}</strong><small>{dayShort(vegasDay(s.startsAt))}, {vegasClock(s.startsAt)} · {s.worship}</small></div>
   <div className="wdb-row-actions">{d.offered?<button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('cover',{op:'take_back',serviceId:s.id,dutyId:d.dutyId},'Offer taken back.')}>Take back</button>
    :<button type="button" className="ui-button" onClick={()=>void act('cover',{op:'offer',serviceId:s.id,dutyId:d.dutyId},'Offer sent. The leader decides.')}>I can cover</button>}</div></li>)}</TaskGroup>}
  {(t.mine.length>0||t.swaps.length>0)&&<TaskGroup title="Waiting for an answer">
   {t.mine.map(r=><li key={r.id}><div><strong>{dutyName(board.catalog,r.dutyId)}</strong><small>{dayShort(vegasDay(r.startsAt))} · asked {r.coverOpen?'off, open for cover':'off'}</small></div>
    <div className="wdb-row-actions"><button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('duty',{op:'withdraw',requestId:r.id},'Request withdrawn.')}>Withdraw</button></div></li>)}
   {t.swaps.map(w=><li key={w.id}><div><strong>Swap with {w.toName}</strong><small>{swapLine(w)} · {w.status==='pending'?'waiting for them':'waiting for a leader'}</small></div>
    <div className="wdb-row-actions"><button type="button" className="ui-button ui-button-secondary" onClick={()=>void act('board',{op:'swap_withdraw',swapId:w.id},'Swap withdrawn.')}>Withdraw</button></div></li>)}
  </TaskGroup>}
 </section>;
}
function TaskGroup({title,children}:{title:string;children:ReactNode}){
 return <div className="wdb-task-group"><h2 className="ui-section-title">{title}</h2><ul className="wdb-task-list">{children}</ul></div>;
}

function PastelRow({value,onChange}:{value:string;onChange:(p:Pastel)=>void}){
 return <div className="wdb-pastels" role="radiogroup" aria-label="Your color">
  <span>Your color</span>
  {PASTELS.map(p=><button type="button" key={p} role="radio" aria-checked={value===p} aria-label={p} data-swatch={p} style={{'--wdb-swatch':`var(--wdb-${p})`} as CSSProperties} onClick={()=>onChange(p)}/>)}
 </div>;
}
