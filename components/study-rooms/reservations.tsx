'use client';
import {useRef,useState,useEffect} from 'react';
import type {ReactNode} from 'react';
import {FrameControls} from '../app-frame';
import {ArrowRight,CalendarDays,Check,ChevronLeft,Clock3,Contrast,FileText,Plus,Settings,ShieldCheck,X} from '../home-icons';
import {EmptyState,PageHeading,Row,SectionHeader} from '../ui-kit';
import {useSwipeTabs} from '../../lib/use-swipe-tabs';
import {PRIVATE_CONTACT,addDay,clock,needsGroup,NEEDS_GROUP_TEXT,notOpenYet,notReady,startOptions,endOptions,purposes,validRange,takeoverRange,takeoverSentence,bookingResources,kindLabels,purposeLabel,resourceNames} from '../../lib/study-rooms/domain';
import type {Booking,OwnContact,Schedule,Kind,Purpose,BookingCommand,TakeoverPreview} from '../../lib/study-rooms/domain';
import {BookingSheet,NoticeList} from './booking-sheet';
import './reservations.css';
import {BookingChanges,ResourceManagement} from './changes';
import {ResourceExtras} from './resource-extras';
import {RoomPicker,timeChoices} from './room-picker';
import {ReservationHistory} from './history';
import {ResourceInventory} from './inventory';
import {RoomUse} from './room-use';
import {ContactChoice,LinkedContact} from './contact-choice';
import {Callout,KindIcon,duration,longDay,shortRange,timeRange} from './parts';
import type {HistoryPage,HistoryQuery} from '../../lib/study-rooms/history';
import type {AdminCommand,AdminData} from '../../lib/study-rooms/admin';

type View='schedule'|'mine'|'managed'|'history'|'more';
type Props={schedule:Schedule;changeDay:(day:string)=>void;submit:(command:BookingCommand)=>Promise<void>;/** Asks the server what a priority booking would do; changes nothing. */preview?:(command:BookingCommand)=>Promise<TakeoverPreview>;refresh:()=>void;loadDay:(day:string)=>Promise<Schedule>;admin?:AdminData;saveAdmin:(c:AdminCommand)=>Promise<void>;loadHistory:(query:HistoryQuery)=>Promise<HistoryPage>;operations?:ReactNode;ownerSettings?:ReactNode;canOpenOwnerSettings?:boolean;status?:ReactNode};

const stateLabel=(b:Booking)=>b.state==='cancelled'?'Cancelled':b.state==='ended'?'Ended early':b.hold?'Hold':'Confirmed';
const stateTone=(b:Booking)=>b.state==='confirmed'?(b.hold?'warning':undefined):'muted';
const kinds=[['room','Rooms'],['whiteboard','Whiteboards'],['tv','TVs']] as const;

export default function Reservations({schedule:s,changeDay,submit,preview,refresh,loadDay,admin,saveAdmin,loadHistory,operations,ownerSettings,canOpenOwnerSettings,status}:Props){
 const [kind,setKind]=useState<Kind>('room'),[view,setView]=useState<View>('schedule');
 const [extras,setExtras]=useState<string[]>([]);
 const [resource,setResource]=useState(''),[purpose,setPurpose]=useState<Purpose>('contact'),[detail,setDetail]=useState('');
 const [start,setStart]=useState<number|null>(null),[end,setEnd]=useState<number|null>(null),[step,setStep]=useState(0),[hold,setHold]=useState(false);
 const [contact,setContact]=useState<OwnContact|null>(null);
 const [opened,setOpened]=useState(false); // Contacts are read only while the form is open.
 const linked=!hold&&purpose==='contact'?contact:null;
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [selectedSlot,setSelectedSlot]=useState<{id:string;time:number;day:string}|null>(null);
 const bookingLayout=useRef<HTMLDivElement>(null);
 const managerTools=useRef<HTMLElement>(null),focusOwnerSettings=useRef(false);
 useEffect(()=>{
  if(view!=='managed'||!focusOwnerSettings.current)return;
  focusOwnerSettings.current=false;
  managerTools.current?.querySelector<HTMLElement>('#sr-owner-title')?.focus();
 },[view]);
 const [twoPanes,setTwoPanes]=useState(false),[bookingId,setBookingId]=useState<string|null>(null);
 useEffect(()=>{
  if(view!=='mine'){setTwoPanes(false);return;}
  const layout=bookingLayout.current;
  if(!layout)return;
  const root=document.documentElement,wide=window.matchMedia('(min-width:640px)');
  function update(){
   setTwoPanes(Boolean(layout&&wide.matches&&layout.clientWidth>=576&&!root.hasAttribute('data-lvz-beside')));
  }
  const size=new ResizeObserver(update),beside=new MutationObserver(update);
  size.observe(layout);
  beside.observe(root,{attributes:true,attributeFilter:['data-lvz-beside']});
  wide.addEventListener('change',update);
  update();
  return ()=>{size.disconnect();beside.disconnect();wide.removeEventListener('change',update);};
 },[view]);
 const [sheet,setSheet]=useState<Booking|null>(null),[tapped,setTapped]=useState<{id:string;time:number}|null>(null);
 const [priority,setPriority]=useState(false),[plan,setPlan]=useState<TakeoverPreview|null>(null);
 const scheduleScroll=useRef<HTMLDivElement>(null),scheduleCanvas=useRef<HTMLDivElement>(null);
 const positionedSchedule=useRef(''),autoScroll=useRef<number|null>(null);
 const [nowTop,setNowTop]=useState<number|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),dialogTitle=useRef<HTMLHeadingElement>(null),requestId=useRef('');
 useEffect(()=>{if(dialog.current?.open)dialogTitle.current?.focus();},[step]);
 const cancelDialog=useRef<HTMLDialogElement>(null),[cancelId,setCancelId]=useState(''),[cancelVersion,setCancelVersion]=useState(1),[reason,setReason]=useState('');
 useEffect(()=>{if(cancelId)cancelDialog.current?.showModal();},[cancelId]);
 useEffect(()=>{if(view==='managed'&&!s.canManage)setView('mine');},[s.canManage,view]);
 useEffect(()=>{setSelectedSlot(null);},[s.day,kind]);

 const shut=notReady(s),paused=s.bookingsOpen===false,closed=paused||shut,early=notOpenYet(s),ungrouped=needsGroup(s);
 const tabs:View[]=s.canManage?['schedule','mine','more','managed','history']:['schedule','mine','more','history'];
 const swipe=useSwipeTabs(tabs,view,setView);
 const resources=s.resources.filter(r=>r.kind===kind&&r.active!==false),times=Array.from({length:(s.close-s.open)/s.step},(_,i)=>s.open+i*s.step);
 // A column is as wide as the longest word in its names, so a note such as (Vertical) never breaks.
 const column=Math.max(58,...resources.flatMap(r=>r.name.split(/\s+/).map(word=>word.length*9)));
 const visible=s.bookings.filter(b=>b.day===s.day&&(b.state==='confirmed'||b.state==='ended'));
 const listed=s.bookings.filter(b=>b.day===s.day&&(b.mine||(view==='managed'&&s.canManage)));
 const selection=[resource,...extras];
 const selectedAvailable=selectedSlot?.day===s.day&&resources.some(r=>r.id===selectedSlot.id)&&validRange(s,selectedSlot.id,selectedSlot.time,selectedSlot.time+s.step);
 const selectedResource=selectedSlot?s.resources.find(r=>r.id===selectedSlot.id):undefined;
 const lastDay=addDay(s.today,Math.max(0,s.horizon-1));
 const selectedDayIndex=Math.max(0,Math.round((Date.parse(s.day+'T12:00:00Z')-Date.parse(s.today+'T12:00:00Z'))/86400000));
 const dateWindow=Math.floor(selectedDayIndex/4)*4;
 const shownDays=Array.from({length:Math.min(4,Math.max(0,s.horizon-dateWindow))},(_,i)=>addDay(s.today,dateWindow+i));
 const priorityStarts=priority?times.filter(n=>takeoverRange(s,resource,n,n+s.step)):[];
 const priorityEnds:number[]=[];
 if(priority&&start!==null)for(let n=start+s.step;n<=s.close&&takeoverRange(s,resource,start,n);n+=s.step)priorityEnds.push(n);
 const ends=priority?priorityEnds:start===null?[]:endOptions(s,selection,start);
 const startChoices=priority?priorityStarts:startOptions(s,selection);
 const rangeOk=start!==null&&end!==null&&(priority?takeoverRange(s,resource,start,end):validRange(s,selection,start,end));
 const showSelection=Boolean(selectedSlot&&selectedAvailable&&!closed);
 // The time marker carries the exact time, so its row's own label steps aside.
 const nowRow=s.day===s.today&&s.nowMinute>=s.open&&s.nowMinute<s.close?s.open+Math.floor((s.nowMinute-s.open)/s.step)*s.step:null;

 // Use the server's Las Vegas clock. Refresh moves the indicator, never the reader's scroll.
 useEffect(()=>{
  if(view!=='schedule'){positionedSchedule.current='';autoScroll.current=null;setNowTop(null);return;}
  const scroller=scheduleScroll.current,canvas=scheduleCanvas.current;
  if(!scroller||!canvas)return;
  const key=s.day+':'+kind;
  /** Places the first view near the current time; while the reader has not scrolled, layout settling keeps that place. */
  function position(resized=false){
   if(!scroller||!canvas)return;
   const rows=Array.from(canvas.querySelectorAll<HTMLTableRowElement>('tbody tr[data-minute]'));
   const today=s.day===s.today;
   const inHours=today&&s.nowMinute>=s.open&&s.nowMinute<s.close;
   const index=Math.max(0,Math.min(rows.length-1,Math.floor((s.nowMinute-s.open)/s.step)));
   const row=rows[index];
   let top:number|null=null;
   if(inHours&&row){
    const rect=row.getBoundingClientRect(),origin=canvas.getBoundingClientRect();
    const next=rows[index+1]?.getBoundingClientRect();
    const height=next?next.top-rect.top:rect.height;
    top=rect.top-origin.top+((s.nowMinute-Number(row.dataset.minute))/s.step)*height;
   }
   setNowTop(top);
   const header=canvas.querySelector('thead')?.getBoundingClientRect().height??44;
   const target=today?(top===null?(s.nowMinute>=s.close?scroller.scrollHeight:0):Math.max(0,top-header-scroller.clientHeight*.2)):0;
   if(positionedSchedule.current!==key){positionedSchedule.current=key;scroller.scrollTop=target;autoScroll.current=scroller.scrollTop;}
   else if(resized&&autoScroll.current!==null&&Math.abs(scroller.scrollTop-autoScroll.current)<1){scroller.scrollTop=target;autoScroll.current=scroller.scrollTop;}
  }
  position();
  const observer=new ResizeObserver(()=>position(true));observer.observe(canvas);observer.observe(scroller);
  return ()=>observer.disconnect();
 },[view,kind,s.day,s.today,s.nowMinute,s.open,s.close,s.step,resources.length]);

 function open(id?:string,time?:number,makeHold=false){if(closed||early||ungrouped)return;setPriority(false);setPlan(null);setExtras([]);setResource(id??resources[0]?.id??'');setStart(time??null);setEnd(time===undefined?null:time+s.step);setDetail('');setContact(null);setPurpose('contact');setStep(0);setHold(makeHold);setError('');requestId.current=crypto.randomUUID();setOpened(true);dialog.current?.showModal();}
 function openPriority(id:string,time:number){
  if(closed||early||ungrouped||!s.takeover)return;
  setPriority(true);setPlan(null);setExtras([]);setResource(id);setStart(time);setEnd(time+s.step);setDetail('');setContact(null);setPurpose('contact');setStep(0);setHold(false);setError('');
  requestId.current=crypto.randomUUID();setOpened(true);dialog.current?.showModal();
 }
 async function review(){
  if(!priority){setStep(1);return;}
  if(!preview||start===null||end===null)return;
  setBusy(true);setError('');
  try{setPlan(await preview({requestId:crypto.randomUUID(),action:'takeover_preview',resourceIds:[resource],day:s.day,start,end,purpose}));setStep(1);}
  catch(e){setError(e instanceof Error?e.message:'Priority booking is not available for that time.');}
  finally{setBusy(false);}
 }
 function revise(){setStep(0);setPlan(null);requestId.current=crypto.randomUUID();setError('');}
 async function confirm(){
  if(start===null||end===null)return;
  const who=linked?{detail:PRIVATE_CONTACT,contactId:linked.id}:{detail};
  setBusy(true);setError('');
  try{
   if(priority&&plan)await submit({requestId:requestId.current,action:'takeover',resourceIds:plan.resourceIds,day:s.day,start,end,purpose,...who,planToken:plan.planToken});
   else await submit({requestId:requestId.current,action:hold?'hold':'reserve',resourceIds:selection,day:s.day,start,end,...(hold?{reason:detail}:{purpose,...who})});
   dialog.current?.close();setSelectedSlot(null);setMessage(hold?'Resource hold confirmed.':priority?'Priority booking confirmed. The other member is told.':'Reservation confirmed. Your My Week activity is updated.');setView('mine');
  }catch(e){setError(e instanceof Error?e.message:'Reservation failed. Please refresh and try again.');}
  finally{setBusy(false);}
 }
 async function cancel(){
  setBusy(true);setError('');
  try{await submit({requestId:requestId.current,action:'cancel',bookingId:cancelId,reason,expectedVersion:cancelVersion});cancelDialog.current?.close();setCancelId('');setMessage('Reservation cancelled; history retained.');}
  catch(e){setError(e instanceof Error?e.message:'Cancellation failed.');}
  finally{setBusy(false);}
 }
 function viewAvailability(next:Kind){setKind(next);setView('schedule');}

 const tab=(id:View,label:string)=><button type="button" className="ui-tab" onClick={()=>setView(id)} aria-current={view===id?'page':undefined}>{label}</button>;
 const viewTabs=s.canManage?<nav className="ui-tabs sr-view-tabs" aria-label="Reservation screens">{tab('managed','Manage bookings')}{tab('history','History')}</nav>:null;
 const resourceTabs=<div className="ui-segmented sr-resource-tabs" role="group" aria-label="Resource type">{kinds.map(([id,label])=><button type="button" key={id} aria-label={id==='room'?'Study rooms':undefined} aria-pressed={kind===id} onClick={()=>setKind(id)}>{label}</button>)}</div>;

 const dates=<div className="sr-date-window" role="group" aria-label="Booking days">
  <button type="button" className="sr-date-arrow" aria-label="Previous day" disabled={s.day<=s.today} onClick={()=>changeDay(addDay(s.day,-1))}><ChevronLeft size={20}/></button>
  <div className="sr-date-days">{shownDays.map(date=>{
   const value=new Date(date+'T12:00:00Z'),special=[2,6].includes(value.getUTCDay()),chosen=date===s.day,today=date===s.today;
   return <button type="button" key={date} className="sr-day" data-date={date} data-today={today} data-special={special} aria-label={longDay(date)+(today?', today':'')} aria-pressed={chosen} onClick={()=>changeDay(date)}>
    <span>{value.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'})}</span><strong>{value.getUTCDate()}</strong><small>{today?'Today':value.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'})}</small>{special&&<i aria-hidden="true"/>}
   </button>;
  })}</div>
  <button type="button" className="sr-date-arrow" aria-label="Next day" disabled={s.day>=lastDay} onClick={()=>changeDay(addDay(s.day,1))}><ChevronLeft className="sr-next" size={20}/></button>
 </div>;

 const planner=<>
  <div ref={scheduleScroll} className="sr-scroll" tabIndex={0} data-no-swipe aria-label="Full-day resource schedule; scroll horizontally for more resources"><div ref={scheduleCanvas} className="sr-grid-canvas" style={{minWidth:Math.max(260,52+resources.length*column)}}><table>
   <thead><tr><th scope="col">Time</th>{resources.map(r=><th key={r.id} scope="col">{r.name}</th>)}</tr></thead>
   <tbody>{times.map(time=><tr key={time} data-minute={time}><th scope="row" aria-label={clock(time)} className={time%60===0||time===s.open?'sr-hour':'sr-half-hour'} data-now={nowTop!==null&&time===nowRow?'true':undefined}><span aria-hidden="true">{clock(time).replace(/ [AP]M$/,'')}</span></th>{resources.map(r=>{
    const block=s.blocks.find(b=>(!b.resourceId||b.resourceId===r.id)&&time>=b.start&&time<b.end);
    const booking=visible.find(b=>bookingResources(b).includes(r.id)&&time>=b.start&&time<b.end);
    const openSlot=validRange(s,r.id,time,time+s.step);
    const chosen=selectedSlot?.day===s.day&&selectedSlot.id===r.id&&selectedSlot.time===time;
    if(block)return <td key={r.id} className="sr-block"><span>{block.label}</span></td>;
    if(booking){
     const text=booking.hold?'Unavailable':booking.mine?'Yours':booking.shared?booking.label:'Reserved';
     const tappable=booking.shared||s.canManage||booking.mine||(!!s.takeover&&!booking.hold&&!closed&&!early&&!ungrouped);
     return <td key={r.id} className="sr-reserved" data-mine={booking.mine&&!booking.hold}>{tappable
      ?<button type="button" className="sr-booked" aria-label={`${r.name}, ${clock(time)}, ${text}${booking.shared&&booking.purpose?', '+purposeLabel(booking.purpose):''}`} onClick={()=>{setTapped({id:r.id,time});setSheet(booking);}}><b>{text}</b></button>
      :<span><b>{text}</b></span>}</td>;
    }
    return <td key={r.id} className={chosen?'sr-slot-selected':undefined}><button type="button" aria-pressed={chosen} data-available={openSlot&&!closed} disabled={!openSlot||closed||ungrouped} aria-label={`${r.name}, ${clock(time)}, ${closed?'booking closed':early?'not open yet':openSlot?'available':'past'}`} onClick={()=>setSelectedSlot({id:r.id,time,day:s.day})}>{openSlot&&!closed?(ungrouped?<small className="sr-free">Free</small>:chosen?<Check size={20}/>:<Plus size={20}/>):null}</button></td>;
   })}</tr>)}</tbody>
  </table>
  {s.day===s.today&&nowTop!==null&&<div className="sr-now-marker" role="img" style={{top:nowTop}} aria-label={`Current time ${clock(s.nowMinute)}, Las Vegas`}><span>{clock(s.nowMinute).replace(/ [AP]M$/,'')}</span></div>}
  </div></div>
  {!closed&&!early&&!ungrouped&&<ul className="ui-legend sr-legend" aria-label="Legend">
   <li><Plus size={14}/>Available</li><li><Check size={14}/>Selected</li><li><i className="sr-legend-booked" aria-hidden="true"/>Reserved</li>
  </ul>}
 </>;

 const tray=<aside className="sr-reserve-dock" aria-label="Reservation action">
  {showSelection&&<div className="sr-selection-summary" role="status"><strong>{selectedResource?.name??'Resource'}</strong><small>{shortRange(selectedSlot!.time,selectedSlot!.time+s.step)}</small></div>}
  {!selectedSlot&&<p className="sr-reserve-prompt"><strong>Choose an open time</strong></p>}
  {selectedSlot&&!selectedAvailable&&<p role="status" className="ui-hint">That time is no longer available. Choose another open time.</p>}
  <button type="button" className="ui-button" disabled={busy||Boolean(selectedSlot&&!selectedAvailable)} onClick={()=>open(selectedSlot?.id,selectedSlot?.time)}>Reserve<ArrowRight size={18}/></button>
 </aside>;

 const rail=<aside className="sr-rail" aria-label="Schedule date">
  <CalendarDays size={18} aria-hidden="true"/>
  <div><strong>{longDay(s.day)}</strong><small>Las Vegas time</small></div>
 </aside>;

 function bookingName(b:Booking){return resourceNames(s.resources,bookingResources(b),'Resource');}

 function bookingDetails(b:Booking){
  const upcoming=b.day>s.today||b.start>s.nowMinute,running=b.day===s.today&&b.start<=s.nowMinute&&b.end>s.nowMinute;
  const when=view==='managed'?b.label:running?'In progress':upcoming?'Upcoming':'Earlier';
  return <article key={b.id} className="sr-item sr-booking" data-state={b.state}>
   <div className="sr-item-body">
    <h3>{bookingName(b)}</h3>
    <p className="sr-booking-time">{timeRange(b.start,b.end)} · {when}</p>
    <p className="sr-meta"><span className="ui-tag sr-state" data-state={b.state} data-tone={stateTone(b)}>{stateLabel(b)}</span>{b.version&&<span className="sr-revision">Revision {b.version}</span>}</p>
    {b.purpose&&<p>{purposeLabel(b.purpose)}{b.contact?<> · <LinkedContact contact={b.contact}/></>:b.detail?' · '+b.detail:''}</p>}
    {b.hold&&b.detail&&<p>Reason · {b.detail}</p>}
    {s.canManage&&b.note&&<p className="sr-note-line">Note · {b.note}</p>}
    {b.originalEnd&&b.originalEnd!==b.end&&<p>Originally until {clock(b.originalEnd)}. Remaining slots released.</p>}
   </div>
   <div className="sr-action-row">
    <BookingChanges booking={b} schedule={s} submit={submit} loadDay={loadDay} changeDay={changeDay}/>
    {s.canManage&&!b.mine&&!b.hold&&<button type="button" className="ui-button ui-button-quiet" onClick={()=>{setTapped(null);setSheet(b);}}>Note or release</button>}
    {b.state==='confirmed'&&(b.mine||b.hold)&&(!b.hold||s.canManage)&&(s.day>s.today||b.end>s.nowMinute)&&<button type="button" className="ui-button ui-button-quiet sr-cancel" onClick={()=>{requestId.current=crypto.randomUUID();setError('');setReason('');setCancelVersion(b.version??1);setCancelId(b.id);}}>Cancel {b.hold?'hold':'reservation'}</button>}
   </div>
  </article>;
 }

 const selectedBooking=listed.find(b=>b.id===bookingId)??listed[0];
 // Keep the selected booking under the same keyed list when the device folds.
 // BookingChanges owns a live dialog and draft, including on the narrow layout.
 const paired=view==='mine'&&twoPanes;
 const list=listed.length?(
  <div className={paired?'sr-booking-panes':undefined}>
   {paired&&<ul className="ui-list sr-booking-choices" aria-label="Bookings for this date">
    {listed.map(b=><li key={b.id}>
     <button type="button" className="ui-row sr-booking-choice" aria-pressed={b.id===selectedBooking.id} aria-controls="sr-selected-booking" onClick={()=>setBookingId(b.id)}>
      <span className="ui-row-body"><strong>{bookingName(b)}</strong><small>{timeRange(b.start,b.end)} · {stateLabel(b)}</small></span>
      <ChevronLeft size={18} className="sr-next" aria-hidden="true"/>
     </button>
    </li>)}
   </ul>}
   <section className={paired?'sr-booking-detail':undefined} id="sr-selected-booking" aria-label={paired?'Selected booking':undefined}>
    <ul className="ui-list sr-my-list">{(paired?[selectedBooking]:listed).map(b=>
     <li key={b.id} onClickCapture={()=>setBookingId(b.id)} onFocusCapture={()=>setBookingId(b.id)}>{bookingDetails(b)}</li>
    )}</ul>
   </section>
  </div>
 ):<EmptyState icon={<CalendarDays/>} title="No reservations for this date." action={view==='mine'?<button type="button" className="ui-button" onClick={()=>setView('schedule')}>Find an open time<ArrowRight size={18}/></button>:undefined}/>;

 const heading=view==='schedule'?<PageHeading title="Study Rooms"/>
  :view==='mine'?<PageHeading title="My reservations" lede={longDay(s.day)+', Las Vegas time'}/>
  :view==='managed'?<PageHeading title="Manage bookings"/>
  :view==='more'?<PageHeading title="More"/>:null;

 return <div className="ui-page sr-app" data-view={view} data-selection={Boolean(showSelection&&view==='schedule')} data-early={early&&!closed}>
  <FrameControls left={{label:'Schedule',icon:'calendar',onClick:()=>setView('schedule'),active:view==='schedule'}} right={{label:'Bookings',icon:'clock',onClick:()=>setView('mine'),active:view==='mine'}} onMore={()=>setView('more')} moreActive={['more','managed','history'].includes(view)} viewport={view==='schedule'}/>
  <main className="ui-main sr-main">
   <div className="sr-layout">
    <section className="sr-primary-column" aria-label="Reservations">
     {heading}
     {paused&&<p role="status" className="ui-notice sr-gate" data-tone="warning"><strong>Bookings are paused.</strong></p>}
     {shut&&!paused&&<p role="status" className="ui-notice sr-gate" data-tone="warning"><strong>New reservations use the current Study Rooms calendar.</strong> LVZ booking opens after the booking dates are confirmed.</p>}
     {ungrouped&&!closed&&(view==='schedule'||view==='mine')&&<p role="status" className="ui-notice sr-gate"><strong>{NEEDS_GROUP_TEXT}</strong></p>}
     {view==='schedule'&&!!s.notices?.length&&<p role="status" className="ui-notice sr-gate" data-tone="warning"><strong>{s.notices.length===1?'A booking of yours changed.':`${s.notices.length} of your bookings changed.`}</strong> <button type="button" className="ui-link sr-notice-link" onClick={()=>setView('mine')}>See what happened</button></p>}
     {view==='mine'&&<NoticeList schedule={s} submit={submit} onReserve={day=>{setView('schedule');changeDay(day);}}/>}
     {s.firstDay&&!closed&&(view!=='schedule'||early)&&<p role="status" className="ui-notice sr-gate" data-tone="warning"><strong>Booking here starts {longDay(s.firstDay)}.</strong>{early&&' Check the current Study Rooms calendar for this date.'}</p>}
     {view==='schedule'&&canOpenOwnerSettings&&closed&&<button type="button" className="ui-button ui-button-secondary sr-settings-action" onClick={()=>{focusOwnerSettings.current=true;setView('managed');}}>Study Rooms settings<ArrowRight size={18} aria-hidden="true"/></button>}
     {message&&<p role="status" className="ui-notice sr-success" data-tone="success">{message}</p>}
     {view==='schedule'&&status}
     {view==='managed'&&viewTabs}
     {view==='schedule'&&resourceTabs}
     {view!=='more'&&view!=='history'&&dates}
     <div className={view==='schedule'?'sr-panel sr-planner':'sr-panel'} {...swipe}>
      {view==='more'?<section className="sr-more" aria-label="More">
       <ul className="ui-list">
        <li><Row lead={<Clock3 size={18} aria-hidden="true"/>} title="Reservation history" label="Reservation history" onClick={()=>setView('history')}/></li>
        {s.canManage&&<li><Row lead={<Settings size={18} aria-hidden="true"/>} title="Manage bookings & resources" detail="Holds, inventory and the service calendar" label="Manage bookings & resources" onClick={()=>setView('managed')}/></li>}
        <li><Row lead={<Contrast size={18} aria-hidden="true"/>} title="Appearance" label="Appearance" href="/appearance"/></li>
        <li><Row lead={<CalendarDays size={18} aria-hidden="true"/>} title="Refresh availability" label="Refresh availability" onClick={refresh}/></li>
       </ul>
      </section>
      :view==='history'?<ReservationHistory today={s.today} canManage={s.canManage} resources={s.resources} read={loadHistory} tabs={viewTabs}/>
      :view==='schedule'?(resources.length?planner:<EmptyState icon={<KindIcon kind={kind} size={30}/>} title={`No ${kindLabels[kind].toLowerCase()} available.`}>Choose another resource type.</EmptyState>)
      :<>
       {view==='managed'&&<SectionHeader title="Reservations" note={`${listed.length} on this date`} action={<button type="button" onClick={refresh} className="ui-button ui-button-quiet">Refresh</button>}/>}
       {view==='mine'?<div ref={bookingLayout}>{list}</div>:list}
       {view==='mine'&&<>
        <Callout icon={<ShieldCheck size={22}/>} title="Booking privacy">Members placed in a group see your first name and the purpose. A contact's or new member's name stays with you and room managers. The lobby screen and the rooms feed show only the room and time.</Callout>
       </>}
      </>}
     </div>
    </section>
    {view==='schedule'&&!closed&&!early&&!ungrouped&&resources.length>0&&tray}

    {view==='schedule'&&resources.length>0&&rail}
    {s.canManage&&<aside ref={managerTools} className="sr-side" aria-label="Manager tools" hidden={view!=='managed'}>
     {view==='managed'&&<>
     <section className="sr-section">
      <h2>Manage resources</h2>
      <p className="ui-hint">Holds and cancellations stay in history.</p>
      {early&&!closed&&<p className="ui-hint">Holds can be placed from {longDay(s.firstDay!)}. Choose that day or later first.</p>}
      <button type="button" className="ui-button" disabled={closed||early} onClick={()=>open(undefined,undefined,true)}>Place a hold</button>
     </section>
     <RoomUse/>
     {admin&&<ResourceInventory resources={admin.resources} onView={viewAvailability}/>}
     {admin&&<ResourceManagement data={admin} today={s.today} save={saveAdmin}/>}
     {operations}
     </>}
     {ownerSettings}
    </aside>}
   </div>
   {view!=='schedule'&&status}
  </main>

  <dialog ref={dialog} className="ui-sheet sr-dialog" aria-label="Reserve a resource" onClose={()=>setOpened(false)} onCancel={e=>{if(busy)e.preventDefault();}}><div className="ui-sheet-body">
   <div className="sr-sheet-head">
    <p className="ui-eyebrow">Step {step===0?1:2} of 2</p>
    <button type="button" disabled={busy} className="ui-button ui-button-quiet sr-close" aria-label="Close reservation" onClick={()=>dialog.current?.close()}><X/></button>
   </div>
   <h2 ref={dialogTitle} tabIndex={-1}>{step===0?(hold?'Place a hold':priority?'Ask for a booked time':'Reserve a space'):'Review your reservation'}</h2>
   {step===0&&priority&&<p className="ui-hint sr-dialog-lede">For a Contact or New Member. A lower booking gives way only when every {kindLabels[s.resources.find(r=>r.id===resource)?.kind??'room'].toLowerCase()} is taken, and you see exactly what happens before you confirm.</p>}
   {error&&<p role="alert" className="ui-notice sr-error" data-tone="danger">{error}</p>}
   {step===0?<form onSubmit={e=>{e.preventDefault();void review();}}>
    <div className="sr-form-card">
     <RoomPicker label="Resource" value={resource} placeholder="Choose a resource" onChange={value=>{setResource(value);setExtras(extras.filter(id=>s.resources.find(r=>r.id===id)?.kind!==s.resources.find(r=>r.id===value)?.kind));setStart(null);setEnd(null);}} options={s.resources.filter(r=>r.active!==false).map(r=>({value:r.id,label:r.name.toLowerCase().split(/\s+/).includes(kindLabels[r.kind].toLowerCase())?r.name:r.name+' · '+kindLabels[r.kind]}))}/>
     {!priority&&<ResourceExtras resources={s.resources} primary={resource} value={extras} onChange={ids=>{setExtras(ids);setStart(null);setEnd(null);}}/>}
    </div>
    <div className="sr-form-card">
     {!hold&&<RoomPicker label="Purpose" value={purpose} onChange={value=>{setPurpose(value as Purpose);setDetail('');}} options={purposes.filter(p=>!priority||p.id!=='other').map(p=>({value:p.id,label:p.label}))}/>}
     {opened&&!hold&&purpose==='contact'&&<ContactChoice value={contact} onChange={setContact}/>}
     {!linked&&<><label className="ui-field">{hold?'Hold reason':purposes.find(p=>p.id===purpose)?.detail}<input className="ui-input" value={detail} onChange={e=>setDetail(e.target.value)} required minLength={hold?5:1} maxLength={hold||purpose==='other'?240:120}/></label>
     <p className="ui-hint sr-field-note">{hold?'Private to room managers.':purpose==='other'?'Members placed in a group can see this purpose.':'Private to you and room managers.'}</p></>}
    </div>
    <div className="sr-form-card">
     <div className="sr-two">
      <RoomPicker label="Start" value={start===null?'':String(start)} placeholder="Select start" onChange={value=>{setStart(Number(value));setEnd(null);}} options={timeChoices(startChoices)}/>
      <RoomPicker label="End" value={end===null?'':String(end)} placeholder="Select end" disabled={start===null} onChange={value=>setEnd(Number(value))} options={timeChoices(ends)}/>
     </div>
     {!startChoices.length&&<p role="status" className="ui-hint">No available times. Choose a different resource or date.</p>}
    </div>
    <button className="ui-button ui-button-block" disabled={busy||!rangeOk||(!linked&&!detail.trim())}>{busy?'Checking…':'Review reservation'}<ArrowRight size={18}/></button>
   </form>:<>
    <div className="sr-review">
     <h3>{resourceNames(s.resources,priority&&plan?plan.resourceIds:selection)}</h3>
     <p>{longDay(s.day)}, Las Vegas</p>
     <dl className="ui-pairs sr-summary"><dt>Time</dt><dd>{clock(start!)} to {clock(end!)}</dd><dt>Duration</dt><dd>{duration(end!-start!)}</dd><dt>{hold?'Hold reason':'Purpose'}</dt><dd>{hold?detail:purposeLabel(purpose)}</dd>{linked&&<><dt>Your contact</dt><dd>{linked.name}</dd></>}</dl>
    </div>
    {priority&&plan?<Callout icon={<FileText size={22}/>} title={plan.affected.length?'What happens to the other booking':'This time is free'}>{plan.affected.length?plan.affected.map(takeoverSentence).join(' '):'Nothing else changes.'}</Callout>
    :<p className="ui-hint">Availability is checked when you confirm.</p>}
    <div className="sr-sheet-actions">
     <button type="button" className="ui-button ui-button-block" disabled={busy} onClick={()=>{void confirm();}}>{busy?'Saving…':'Confirm reservation'}</button>
     <button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy} onClick={revise}>Back to edit</button>
    </div>
   </>}
  </div></dialog>

  <BookingSheet booking={sheet} schedule={s} submit={submit} onClose={()=>setSheet(null)} onPriority={s.takeover&&preview?(b=>{const at=tapped??{id:bookingResources(b).find(id=>resources.some(r=>r.id===id))??b.resourceId,time:Math.max(b.start,s.day===s.today?Math.ceil(s.nowMinute/s.step)*s.step:b.start)};openPriority(at.id,at.time);}):undefined}/>

  <dialog ref={cancelDialog} className="ui-sheet sr-dialog" aria-label="Cancel reservation" onClose={()=>setCancelId('')} onCancel={e=>{if(busy)e.preventDefault();}}><div className="ui-sheet-body">
   <h2>Cancel this reservation?</h2>
   <p className="ui-hint">All resources in this reservation become available together; the record stays in your history.</p>
   {error&&<p role="alert" className="ui-notice sr-error" data-tone="danger">{error}</p>}
   <label className="ui-field">Reason<input className="ui-input" required minLength={5} maxLength={240} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <div className="sr-sheet-actions">
    <button type="button" className="ui-button ui-button-danger ui-button-block" disabled={busy||reason.trim().length<5} onClick={()=>{void cancel();}}>Confirm cancellation</button>
    <button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy} onClick={()=>cancelDialog.current?.close()}>Keep reservation</button>
   </div>
  </div></dialog>
 </div>;
}
