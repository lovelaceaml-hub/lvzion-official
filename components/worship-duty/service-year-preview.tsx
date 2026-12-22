import {useEffect,useState} from 'react';
import {monthName} from '../../lib/worship-duty/board-contract';
import {readServiceYear,serviceYearRange} from '../../lib/worship-duty/service-year';
import {serviceClock,vegasDate} from '../../lib/worship-duty/service-time';
import Picker from '../picker';
import {SectionHeader} from '../ui-kit';
import {DateBox} from './parts';
import './service-year-preview.css';

type Calendar=ReturnType<typeof readServiceYear>;
type Result={key:string;services:Calendar}|{key:string;error:true};
const MONTHS=Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'));

export default function ServiceYearPreview({revision}:{revision:number}){
 const [today]=useState(()=>vegasDate(new Date().toISOString()));
 const currentYear=Number(today.slice(0,4));
 const [open,setOpen]=useState(false);
 const [year,setYear]=useState(String(currentYear));
 const [month,setMonth]=useState(today.slice(5,7));
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<Result>();
 const key=`${year}:${revision}:${retry}`;
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  const {from,to}=serviceYearRange(year);
  async function load(){
   try{
    const response=await fetch(`/api/worship-duty/board?read=services&from=${from}&to=${to}`,{
     cache:'no-store',credentials:'same-origin',redirect:'error',
     signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]),
    });
    if(!response.ok)throw new Error('Calendar unavailable');
    const services=readServiceYear(await response.json(),year);
    if(!controller.signal.aborted)setResult({key,services});
   }catch{
    if(!controller.signal.aborted)setResult({key,error:true});
   }
  }
  void load();
  return ()=>controller.abort();
 },[open,year,key]);

 const current=result?.key===key?result:undefined;
 const services=current&&'services' in current?current.services:undefined;
 const active=services?.filter(s=>!s.cancelled);
 const monthsWithServices=new Set(active?.map(s=>s.date.slice(5,7)));
 const monthRows=services?.filter(s=>s.date.startsWith(year+'-'+month));
 return <details className="wd-service-year" onToggle={e=>{
  setOpen(e.currentTarget.open);
  if(e.currentTarget.open)setRetry(value=>value+1);
 }}>
  <summary>Plan service year</summary>
  {open&&<div className="wd-service-year-panes">
   <section aria-label="Service year">
    <Picker label="Year" value={year} onChange={setYear} options={[currentYear-1,currentYear,currentYear+1].map(y=>({value:String(y),label:String(y)}))}/>
    {services&&<>
     <p className="wd-section-hint">{active?.length} active · {12-monthsWithServices.size} months without active services · {active?.filter(s=>!s.linked).length} unlinked · {services.filter(s=>s.overlap).length} overlapping</p>
     <Picker label="Month" value={month} onChange={setMonth} options={MONTHS.map(value=>({
      value,label:monthName(year+'-'+value)+(monthsWithServices.has(value)?'':' (no active services)'),
     }))}/>
    </>}
    <p className="wd-section-hint">Read-only church calendar in Las Vegas time. Add missing dates individually.</p>
    <a className="ui-button ui-button-secondary" href="#worship-create-service" onClick={()=>{
     document.getElementById('worship-create-service')?.focus();
    }}>Go to manual add</a>
   </section>
   <section aria-label="Service dates" aria-busy={!current}>
    {!current&&<p role="status">Loading church calendar…</p>}
    {current&&'error' in current&&<><p role="alert">Church calendar unavailable.</p>
     <button type="button" className="ui-button ui-button-secondary" onClick={()=>setRetry(value=>value+1)}>Retry calendar</button></>}
    {monthRows&&<>
     <SectionHeader level={3} title={monthName(year+'-'+month)}/>
     {monthRows.length===0?<p className="ui-hint">No services recorded this month.</p>:
      <ul className="ui-list">{monthRows.map(s=><li className="ui-row" key={s.id}>
       <DateBox startsAt={s.startsAt}/>
       <div className="ui-row-body">
        <strong>{s.kind} · {s.period}</strong>
        <small>{serviceClock(s.startsAt)} – {serviceClock(s.endsAt)} · {s.place}</small>
        {s.cancelled?<small>Cancelled</small>:<>
         {!s.linked&&<small>No Worship Duty service</small>}
         {s.overlap&&<small>Overlaps at this location</small>}
        </>}
       </div>
      </li>)}</ul>}
    </>}
   </section>
  </div>}
 </details>;
}
