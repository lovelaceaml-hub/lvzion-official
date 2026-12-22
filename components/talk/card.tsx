'use client';
import {useEffect,useState} from 'react';
import {openLabel,serviceWhen,type CoverCard,type DepartmentInfo,type Message,type WeekCard} from '../../lib/talk/contract';
import {CalendarDays,Check} from '../home-icons';

/** A module's card in a space. It points at the real record, so what it shows is always current (tk-f54). */
export function TalkCard({message:m,refresh,onNotice}:{message:Message;refresh?:()=>void;onNotice?:(text:string)=>void}){
 if(!m.card)return <p className="talk-removed">This item is no longer available.</p>;
 return m.card.card==='cover'?<Cover card={m.card} refresh={refresh} onNotice={onNotice}/>:<Week card={m.card}/>;
}

const STATE={open:'needs cover',filled:'is covered',past:'has passed',gone:'is no longer scheduled'} as const;

/** "Usher #1 needs cover" with I can cover. The tap runs Worship Duty's own offer under the member's own access;
 *  the duty's leader then chooses. It never says who asked off or why. */
function Cover({card:c,refresh,onNotice}:{card:CoverCard;refresh?:()=>void;onNotice?:(text:string)=>void}){
 const [busy,setBusy]=useState(false);
 const act=async(op:'offer'|'take_back')=>{
  setBusy(true);
  try{
   const r=await fetch('/api/worship-duty/cover',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,serviceId:c.serviceId,dutyId:c.dutyId})});
   const got=await r.json().catch(()=>null);
   if(!r.ok)onNotice?.(got?.error??'This could not be saved.');
  }catch{onNotice?.('Could not reach the server. Check your connection and try again.');}
  finally{setBusy(false);refresh?.();}
 };
 return <div className="talk-card" role="group" aria-label={c.duty+' '+STATE[c.state]} data-state={c.state}>
  <p className="talk-card-title"><span><strong>{c.duty}</strong> {STATE[c.state]}</span></p>
  <small>{c.department} · {c.worship} {c.period} · {serviceWhen(c.startsAt)}</small>
  {c.state==='open'&&(c.offered?<div className="talk-card-actions">
   <span className="talk-card-done"><Check size={14}/> You offered. The leader will choose.</span>
   <button type="button" className="ui-text-action" disabled={busy} onClick={()=>void act('take_back')}>Take back</button>
  </div>:c.canOffer?<div className="talk-card-actions">
   <button type="button" className="ui-button" disabled={busy} onClick={()=>void act('offer')}>I can cover</button>
  </div>:null)}
 </div>;
}

/** The department's services this week with open places and the reader's own duties. */
function Week({card:w}:{card:WeekCard}){
 return <div className="talk-card" role="group" aria-label={'This week in '+w.department}>
  <p className="talk-card-title"><CalendarDays size={16}/> <strong>This week</strong></p>
  {w.services.length===0?<small>No services this week any more.</small>:<ul className="talk-card-list">
   {w.services.map(s=><li key={s.serviceId}>
    <span>{s.worship} {s.period}<small>{serviceWhen(s.startsAt)}</small></span>
    <small data-open={s.open>0?'true':undefined}>{openLabel(s.open)}{s.mine.length?' · You: '+s.mine.join(', '):''}</small>
   </li>)}
  </ul>}
  <a className="ui-text-action" href="/modules/worship-duty">Open the schedule</a>
 </div>;
}

/** The top of a department space (tk-f49): the next service and its open places; leaders switch the Sunday post. */
export function DepartmentBar({info,leader,onSwitch}:{info:DepartmentInfo;leader:boolean;onSwitch:(on:boolean)=>void}){
 // Shown at once; the next load brings the saved value back.
 const [weekly,setWeekly]=useState(info.weekly);
 useEffect(()=>setWeekly(info.weekly),[info.weekly]);
 return <section className="talk-department" aria-label="Next service">
  {info.next?<p><CalendarDays size={16}/><span><strong>Next: {info.next.worship} {info.next.period}</strong><small>{serviceWhen(info.next.startsAt)} · {openLabel(info.next.open)}</small></span></p>
   :<p><CalendarDays size={16}/><span><small>No services scheduled yet.</small></span></p>}
  {leader&&<label className="talk-pin-next"><input type="checkbox" checked={weekly} onChange={e=>{setWeekly(e.target.checked);onSwitch(e.target.checked);}}/> Post this week's services every Sunday</label>}
 </section>;
}
