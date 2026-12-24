'use client';
import {useEffect,useState} from 'react';
import {clock} from '../../lib/study-rooms/domain';
import {DAY_NAMES,USE_WEEKS,busiest,hoursText,parseRoomUse,type RoomUse as Use} from '../../lib/study-rooms/use';
import {monthDay} from './parts';

const START_OF_DAY=10;
const hourName=(i:number)=>clock((START_OF_DAY+i)*60).replace(':00','');

/** One bar per row, longest at full width, the hours written beside it. */
function Bars({title,rows}:{title:string;rows:{label:string;minutes:number;note?:string}[]}){
 const top=Math.max(1,...rows.map(r=>r.minutes));
 return <section className="sr-use-part">
  <h3>{title}</h3>
  <ul>{rows.map(r=><li key={r.label}><span className="sr-use-label">{r.label}</span><span className="sr-use-bar" aria-hidden="true"><i style={{width:100*r.minutes/top+'%'}}/></span><span className="sr-use-value">{hoursText(r.minutes)}{r.note&&<small>{r.note}</small>}</span></li>)}</ul>
 </section>;
}

/** Room use for room managers: busiest days and hours, each room, and what was cancelled. Loaded only when opened. */
export function RoomUse(){
 const [open,setOpen]=useState(false),[weeks,setWeeks]=useState<number>(USE_WEEKS[0]),[tries,setTries]=useState(0);
 const [use,setUse]=useState<Use|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();setError('');setUse(null);
  void (async()=>{
   try{const r=await fetch('/api/study-rooms/use?weeks='+weeks,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error();const u=parseRoomUse(await r.json());if(!controller.signal.aborted)setUse(u);}
   catch{if(!controller.signal.aborted)setError('Room use could not be loaded.');}
  })();
  return()=>controller.abort();
 },[open,weeks,tries]);
 const busyDays=use?busiest(use.days):[],busyHours=use?busiest(use.hours):[];
 return <details className="sr-disclosure sr-disclosure-card sr-use" onToggle={e=>setOpen(e.currentTarget.open)}><summary>Room use</summary>
  <div className="ui-segmented" role="group" aria-label="Period">{USE_WEEKS.map(w=><button key={w} type="button" aria-pressed={weeks===w} onClick={()=>setWeeks(w)}>{w} weeks</button>)}</div>
  {error?<p role="alert" className="ui-notice sr-error" data-tone="danger">{error} <button type="button" className="ui-link" onClick={()=>setTries(n=>n+1)}>Try again</button></p>
  :!use?<p role="status" className="ui-hint">Loading…</p>
  :<>
   <p className="ui-hint" role="status">{monthDay(use.from)} to {monthDay(use.to)}. {use.bookings+use.cancelled+use.released+use.bumped===0?'No room bookings here in this period.':'Rooms only, without holds or names.'}</p>
   {use.bookings+use.cancelled+use.released+use.bumped>0&&<>
    <dl className="ui-pairs sr-summary">
     <dt>Bookings</dt><dd>{use.bookings}, {hoursText(use.minutes)}</dd>
     {busyDays.length>0&&<><dt>Busiest day</dt><dd>{busyDays.map(i=>DAY_NAMES[i]).join(', ')}</dd></>}
     {busyHours.length>0&&<><dt>Busiest hour</dt><dd>{busyHours.map(hourName).join(', ')}</dd></>}
     <dt>Cancelled by the member</dt><dd>{use.cancelled}</dd>
     <dt>Released by a manager</dt><dd>{use.released}</dd>
     <dt>Changed by priority booking</dt><dd>{use.bumped}</dd>
    </dl>
    <Bars title="By room" rows={use.rooms.map(r=>({label:r.name,minutes:r.minutes,note:`${r.bookings} ${r.bookings===1?'booking':'bookings'}`}))}/>
    <Bars title="By day" rows={use.days.map((minutes,i)=>({label:DAY_NAMES[i],minutes}))}/>
    <Bars title="By hour" rows={use.hours.map((minutes,i)=>({label:hourName(i),minutes}))}/>
   </>}
  </>}
 </details>;
}
