'use client';
/**
 * My Week (design accepted December 2026). One screen body shared by the Home Week view and the My Week tab
 * of the member workspace: what is next or needs cover, the seven days, the chosen day, open duties this
 * member is trained for, their own follow-ups and a calendar file. Data and saves: lib/my-week/use-my-week.ts.
 */
import {useEffect,useRef,useState} from 'react';
import {addCalendarDays,formatDay} from '../lib/member-experience';
import {dueTag} from '../lib/contacts/presentation';
import type {WeekFollowUp} from '../lib/contacts/server-contract';
import {handOff} from '../lib/contacts/hand-off';
import {REASONS,reasonLabel} from '../lib/worship-duty/cover-contract';
import type {Reason} from '../lib/worship-duty/cover-contract';
import {calendarFile,clock,hasStarted,nextItem,plural,span,urgentOpen} from '../lib/my-week/week';
import type {Kind,OpenItem,WeekItem} from '../lib/my-week/week';
import type {MyWeekState} from '../lib/my-week/use-my-week';
import {BookOpen,CalendarDays,Check,ChevronLeft,ChevronRight,ClipboardList,DoorOpen,Phone,Sun,UsersRound,X} from './home-icons';
import {SectionHeader,Segmented,Tag,TextAction} from './ui-kit';
import './my-week.css';

const ICON:Record<Kind,typeof Sun>={duty:ClipboardList,room:DoorOpen,prayer:Sun,other:CalendarDays};
const SHOWN=5;
const weekday=(day:string)=>formatDay(day,{weekday:'long'});
/** "December 14 to 20", or "December 28 to January 3". */
export function weekRange(days:readonly string[]){
 const [from,to]=[days[0],days[6]];
 return formatDay(from,{month:'long',day:'numeric'})+' to '+formatDay(to,from.slice(0,7)===to.slice(0,7)?{day:'numeric'}:{month:'long',day:'numeric'});
}
const why=(o:OpenItem)=>o.askedOff?'Someone can’t make it.':'Nobody assigned yet.';
const dueDay=(due:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',weekday:'long'}).format(new Date(due));

type AgendaMode='agenda'|'calendar';
export default function MyWeek({week:w,agendaMode,activitiesPending=false,activitiesFailed=false}:{week:MyWeekState;agendaMode?:AgendaMode;activitiesPending?:boolean;activitiesFailed?:boolean}){
 const [mode,setMode]=useState<AgendaMode>(agendaMode??'agenda');
 const unified=agendaMode!==undefined;
 function changeMode(next:AgendaMode){
  setMode(next);
  const url=new URL(window.location.href);
  if(url.pathname!=='/members')return;
  if(next==='calendar')url.searchParams.set('mode','calendar');else url.searchParams.delete('mode');
  // A task link opens the agenda. Clear its fragment when the member switches views.
  if(url.hash.startsWith('#week-'))url.hash='';
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
 }
 const [asking,setAsking]=useState<WeekItem|null>(null),[reason,setReason]=useState<Reason|null>(null);
 const [confirming,setConfirming]=useState(''),[all,setAll]=useState(false),[hidden,setHidden]=useState<object|null>(null);
 const sheet=useRef<HTMLDialogElement>(null),root=useRef<HTMLDivElement>(null);
 const focusedLink=useRef('');
 useEffect(()=>{
  if(!unified||!w.settled||!w.isThisWeek)return;
  const hash=window.location.hash;
  if(!hash.startsWith('#week-')||hash===focusedLink.current)return;
  const row=Array.from(root.current?.querySelectorAll<HTMLElement>('[data-row]')??[])
   .find(el=>'#week-'+encodeURIComponent(el.dataset.row??'')===hash);
  if(row){
   focusedLink.current=hash;
   row.focus({preventScroll:true});
   row.scrollIntoView({block:'nearest'});
  }else if(!all&&w.open?.some(item=>'#week-'+encodeURIComponent(item.key)===hash)){
   setAll(true);
  }
 },[all,unified,w.isThisWeek,w.open,w.settled]);
 // The personal calendar link (Settings > Calendar link) leads once it is switched on; the file stays as a fallback.
 const [subscribe,setSubscribe]=useState(false);
 useEffect(()=>{
  if(w.demo)return;
  let live=true;
  fetch('/api/calendar-link',{cache:'no-store',credentials:'same-origin'}).then(r=>{if(live)setSubscribe(r.ok);}).catch(()=>{});
  return()=>{live=false;};
 },[w.demo]);
 useEffect(()=>{if(asking&&!sheet.current?.open)sheet.current?.showModal();},[asking]);
 // A saved message clears itself; a problem stays until it is closed.
 useEffect(()=>{if(!w.message||w.message.problem)return;const shown=w.message,timer=setTimeout(()=>setHidden(shown),5000);return()=>clearTimeout(timer);},[w.message]);
 const message=w.message&&w.message!==hidden?w.message:null;
 /** The pressed button usually disappears after a save, so keyboard and screen reader users land on its row. */
 async function run(key:string,work:Promise<boolean>){
  const saved=await work;
  requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>('[data-row="'+key+'"]')?.focus({preventScroll:true}));
  return saved;
 }
 function cancelFollowUp(id:string){
  setConfirming('');
  requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>('[data-row="'+id+'"] [data-follow-up]')?.focus({preventScroll:true}));
 }
 function ask(item:WeekItem){setReason(null);setAsking(item);}
 function send(){const item=asking;if(!item)return;sheet.current?.close();void run(item.key,w.askOff(item,reason,reason?reasonLabel(reason):''));}
 function addToCalendar(){
  const url=URL.createObjectURL(new Blob([calendarFile(w.items)],{type:'text/calendar;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='my-week-'+w.days[0]+'.ics';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }

 const urgent=w.isThisWeek&&w.open?urgentOpen(w.open,w.today):undefined;
 const next=w.isThisWeek&&!urgent?nextItem(w.items,w.today,w.now):undefined;
 const displayingDay=!unified||mode==='calendar';
 const today=w.items.filter(i=>i.day===w.day);
 const listed=(w.open??[]).filter(o=>unified||o!==urgent),shown=all?listed:listed.slice(0,SHOWN);
 const waiting=listed.filter(o=>!o.offered).length;
 const left=(w.people??[]).filter(f=>!w.done.includes(f.id)).length;
 const label=w.isThisWeek?'This week':weekRange(w.days);

 function itemRow(i:WeekItem){
  const isNext=!unified&&i.key===next?.key;
  const detail=i.meta?.startsWith(i.source+' · ')?i.meta.slice(i.source.length+3):i.meta;
  const Icon=ICON[i.kind],started=hasStarted(i,w.today,w.now),asked=i.duty?.asked,host=i.prayer;
  return <li key={i.key} className="mw-item" data-row={i.key} tabIndex={-1}>
   <Icon className="mw-row-icon" size={18} aria-hidden="true"/>
   <div className="mw-item-body">
    {isNext&&<small className="mw-upcoming">Next · {i.day===w.today?'Today':i.day===addCalendarDays(w.today,1)?'Tomorrow':weekday(i.day)}</small>}
    <small>{span(i)} · {i.source}</small>
    <strong>{i.href&&!w.demo&&i.kind!=='room'?<a href={i.href}>{i.title}</a>:i.title}</strong>
    {detail&&<p>{detail}</p>}
    {asked&&<Tag tone="warning">{asked.coverOpen?'Asked off':'Change requested'}{asked.reason?' ('+reasonLabel(asked.reason)+')':''}. {asked.coverOpen?'Your leader will find cover':'Waiting for your leader'}</Tag>}
    {host?.requestId&&<Tag tone="warning">Change requested. Waiting for a coordinator</Tag>}
    {host?.confirmed&&!host.requestId&&<Tag tone="success">Confirmed</Tag>}
    {!started&&(asked||host||i.duty)&&<div className="mw-actions">
     {(asked||host?.requestId)&&<button type="button" className="ui-button ui-button-secondary" disabled={w.busy} onClick={()=>void run(i.key,w.undoAskOff(i))}>Undo, I can make it</button>}
     {host&&!host.confirmed&&!host.requestId&&<button type="button" className="ui-button" disabled={w.busy} onClick={()=>void run(i.key,w.confirmHost(i))}>Confirm I’m hosting</button>}
     {((i.duty&&!asked)||(host&&!host.requestId))&&<button type="button" className="ui-button ui-button-secondary" disabled={w.busy} aria-label={'I can’t make it to '+i.title} onClick={()=>ask(i)}>I can’t make it</button>}
    </div>}
    {i.kind==='room'&&i.href&&!w.demo&&<div className="mw-actions"><a className="ui-button ui-button-secondary" href={i.href} aria-label={'Open Study Rooms for '+i.title}>Open Study Rooms</a></div>}
   </div>
  </li>;
 }
 const coverButton=(o:OpenItem)=>o.offered
  ?<button type="button" className="ui-button ui-button-secondary" disabled={w.busy} onClick={()=>void run(o.key,w.takeBack(o))}>Take back my offer</button>
  :<button type="button" className="ui-button" disabled={w.busy} aria-label={'I can cover '+o.title+' on '+weekday(o.day)} onClick={()=>void run(o.key,w.offer(o))}>I can cover</button>;
 function personRow(f:WeekFollowUp){
  const done=w.done.includes(f.id),tag=dueTag(f.due),first=f.name.split(' ')[0];
  return <li key={f.id} className="mw-person" data-row={f.id} data-done={done||undefined} tabIndex={-1}>
   <UsersRound className="mw-row-icon" size={18} aria-hidden="true"/>
   <div className="mw-item-body"><strong><a href="/modules/contacts" onClick={()=>handOff({id:f.contactId})}>{f.name}</a></strong><p>{f.action}</p>
    {done?<Tag tone="success">Followed up</Tag>:<Tag tone={tag==='Overdue'?'danger':tag==='Today'?'warning':undefined}>{tag??'By '+dueDay(f.due)}</Tag>}</div>
   {!done&&(confirming===f.id?<div className="mw-confirm" role="group" aria-label={'Mark '+f.name+' as followed up?'} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();cancelFollowUp(f.id);}}}>
     <button type="button" className="ui-button" autoFocus disabled={w.busy} onClick={()=>{void run(f.id,w.followedUp(f)).then(()=>setConfirming(''));}}>Yes, done</button>
     <button type="button" className="ui-button ui-button-secondary" onClick={()=>cancelFollowUp(f.id)}>Not yet</button>
    </div>:<div className="mw-person-actions">
     {f.phone&&<a className="mw-round" href={'tel:'+f.phone.replace(/[^\d+]/g,'')} aria-label={'Call '+first}><Phone size={19}/></a>}
     {f.kind==='study'
      ?<a className="mw-round" href="/modules/contacts" aria-label={'Log the study with '+f.name} onClick={()=>handOff({id:f.contactId,log:'study'})}><BookOpen size={19}/></a>
      :<button type="button" className="mw-round" data-follow-up disabled={w.busy} aria-label={'Mark '+f.name+' as followed up'} onClick={()=>setConfirming(f.id)}><Check size={19}/></button>}
    </div>)}
  </li>;
 }

 return <div className="my-week" ref={root}>
  {unified&&<Segmented className="mw-view-mode" label="My Week view" value={mode} onChange={changeMode} options={[['agenda','Agenda'],['calendar','Calendar']]}/>}
  <div className="mw-grid">
   <div className="mw-main">
    {w.failures.length>0&&<div className="ui-notice mw-problem" data-tone="warning" role="alert"><p>{w.failures.join(' and ')} could not load.</p><button type="button" className="ui-button ui-button-secondary" disabled={w.busy} onClick={()=>void w.reload()}>Try again</button></div>}
    {!unified&&urgent&&<section className="mw-lead" aria-labelledby="mw-urgent" data-row={urgent.key} tabIndex={-1}>
     <div className="mw-lead-top"><small>{urgent.start>='17:00'?'Needs cover tonight':'Needs cover today'}</small><Tag tone="danger">{clock(urgent.start)}</Tag></div>
     <h2 id="mw-urgent">{urgent.title}</h2><p>{urgent.meta}. {why(urgent)}</p>
     <div className="mw-actions">{coverButton(urgent)}<a className="ui-button ui-button-secondary" href={urgent.href} aria-label={'See details for '+urgent.title}>Details</a></div>
    </section>}
    {!unified&&next&&next.day!==w.day&&<section className="mw-lead mw-next" aria-labelledby="mw-next">
     <div className="mw-lead-top"><small>Next · {next.day===w.today?'Today':next.day===addCalendarDays(w.today,1)?'Tomorrow':weekday(next.day)} · {span(next)}</small></div>
     <h2 id="mw-next">{next.title}</h2>{next.meta&&<p>{next.meta}</p>}
    </section>}
    <SectionHeader title={label} id="lvz-period-title" action={<div className="mw-week-nav">
     {!w.isThisWeek&&<TextAction onClick={w.showToday} label="Back to this week">Today</TextAction>}
     <button type="button" className="mw-round" aria-label="Previous week" disabled={w.busy} onClick={()=>w.moveWeek(-1)}><ChevronLeft size={20}/></button>
     <button type="button" className="mw-round" aria-label="Next week" disabled={w.busy} onClick={()=>w.moveWeek(1)}><ChevronRight size={20}/></button>
    </div>}/>
    {displayingDay&&<><div className="mw-days" role="group" aria-label="Days this week" data-no-swipe>
     {[w.days.slice(0,4),w.days.slice(4)].map(days=><div key={days[0]}>{days.map(d=>{
     const count=w.items.filter(i=>i.day===d).length,needs=(w.open??[]).some(o=>o.day===d&&!o.offered);
     return <button type="button" key={d} className="ui-day" aria-pressed={d===w.day} aria-current={d===w.today?'date':undefined} onClick={()=>w.setDay(d)}
      aria-label={'Select '+formatDay(d,{weekday:'long',month:'long',day:'numeric'})+', '+(count?plural(count,'activity','activities'):'nothing for you')+(needs?', a duty needs cover':'')}>
      <span>{formatDay(d,{weekday:'short'})}</span><strong>{Number(d.slice(-2))}</strong>
      <small aria-hidden="true">{Array.from({length:Math.min(count,3)},(_,n)=><i key={n}/>)}{needs&&<i data-tone="cover"/>}</small>
     </button>;})}</div>)}</div>
    <SectionHeader title={(w.day===w.today?'Today, ':'')+weekday(w.day)+' '+Number(w.day.slice(-2))} id="mw-day" note={today.length?plural(today.length,'item','items'):undefined}/>
    {today.length?<ul className="mw-list" aria-labelledby="mw-day">{today.map(itemRow)}</ul>
     :w.loading||activitiesPending?<p className="mw-empty" role="status">Loading week…</p>
     :w.failures.length||activitiesFailed?null
     :w.items.length?<p className="mw-empty">Nothing scheduled on {weekday(w.day)}.</p>
     :<p className="mw-empty">Nothing scheduled this week.</p>}</>}
    {!displayingDay&&(w.loading||activitiesPending?<p className="mw-empty" role="status">Loading week…</p>
     :w.items.length?w.days.map(day=>{
      const items=w.items.filter(i=>i.day===day);
      return items.length>0&&<section key={day} aria-labelledby={'agenda-'+day}>
       <SectionHeader title={formatDay(day,{weekday:'long',month:'short',day:'numeric'})} id={'agenda-'+day}/>
       <ul className="mw-list" aria-labelledby={'agenda-'+day}>{items.map(itemRow)}</ul>
      </section>;
     }):!w.failures.length&&!activitiesFailed&&<p className="mw-empty">Nothing scheduled this week.</p>)}

   </div>
   <aside className="mw-side" aria-label="More this week">
    {w.open&&!w.isPast&&<section aria-labelledby="mw-open"><SectionHeader title="Duties to cover" id="mw-open" note={waiting?String(waiting):undefined}/>
     {shown.length?<ul className="mw-list">{shown.map(o=><li key={o.key} className="mw-item" data-row={o.key} tabIndex={-1}>
      <ClipboardList className="mw-row-icon" size={18} aria-hidden="true"/>
      <div className="mw-item-body"><small>{weekday(o.day)}, {clock(o.start)}</small><strong><a href={o.href}>{o.title}</a></strong><p>{o.meta}. {why(o)}</p>
       {o.offered&&<Tag tone="success">You offered. Waiting for the leader</Tag>}
       <div className="mw-actions">{coverButton(o)}</div></div>
     </li>)}</ul>:<p className="mw-empty">{urgent&&!unified?'No other open duties.':'No open duties for you.'}</p>}
     {listed.length>SHOWN&&<TextAction onClick={()=>setAll(v=>!v)}>{all?'Show fewer':'Show all '+listed.length}</TextAction>}
    </section>}
    {w.people&&!w.isPast&&<section aria-labelledby="mw-people"><SectionHeader title="Follow-ups" id="mw-people" note={w.people.length?left+' left':undefined}/>
     {w.people.length?<ul className="mw-list">{w.people.map(personRow)}</ul>:<p className="mw-empty">No follow-ups this week.</p>}
    </section>}
    {!w.demo&&(subscribe||w.items.length>0)&&<section aria-labelledby="mw-calendar"><SectionHeader title="Calendar" id="mw-calendar"/>
     {subscribe&&<div className="mw-calendar"><p>Private calendar · Auto-updates · 1-hour reminder</p>
      <a className="ui-button" href="/settings/calendar">Subscribe</a></div>}
     {w.items.length>0&&<div className="mw-calendar"><p>One week only. Download again if plans change.</p>
      <button type="button" className={'ui-button'+(subscribe?' ui-button-secondary':'')} onClick={addToCalendar}>{subscribe?'Download this week':'Add to my calendar'}</button></div>}
    </section>}
    {w.demo&&<p className="mw-empty">Fictional preview. Sign in to see your schedule.</p>}
   </aside>
  </div>
  <div className="mw-toast" role="status" aria-live="polite" data-tone={message?.problem?'problem':undefined} data-show={message?true:undefined}>
   {message&&<><span>{message.text}</span>{message.problem&&<button type="button" aria-label="Close message" onClick={()=>setHidden(w.message)}><X size={18}/></button>}</>}
  </div>
  <dialog ref={sheet} className="ui-sheet mw-sheet" aria-labelledby="mw-ask" onClose={()=>setAsking(null)} onClick={e=>{if(e.target===e.currentTarget)sheet.current?.close();}} data-no-swipe>
   {asking&&<div className="ui-sheet-body">
    <h2 id="mw-ask">Can’t make it?</h2>
    <p>{asking.title}{asking.prayer?.team?' · '+asking.meta:''}, {weekday(asking.day)} at {clock(asking.start)}. {asking.prayer?'A coordinator gets your note and finds another host. You stay the host until they answer.'
     :w.canOffer?'Your leader gets your note and can find cover. Trained teammates see that this duty needs someone, but only the leaders of this duty see your reason. You stay on the duty until your leader says yes.'
     :'Your leader gets your request. You stay on the duty until they answer.'}</p>
    {(asking.prayer||w.canOffer)&&<div className="mw-reasons" role="group" aria-label="Reason, optional">{REASONS.map(([key,text])=><button type="button" key={key} aria-pressed={reason===key} onClick={()=>setReason(reason===key?null:key)}>{text}</button>)}</div>}
    <button type="button" className="ui-button ui-button-block" onClick={send}>{asking.prayer?'Send to the coordinator':'Send to my leader'}</button>
    <button type="button" className="ui-button ui-button-quiet ui-button-block" onClick={()=>sheet.current?.close()}>{asking.prayer?'Keep hosting':'Keep my duty'}</button>
   </div>}
  </dialog>
 </div>;
}
