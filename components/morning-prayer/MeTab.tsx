'use client';
import {useState} from 'react';
import {CalendarDays,ClipboardList} from '../home-icons';
import {EmptyState,IconBox,PageHeading,SectionHeader,Tag} from '../ui-kit';
import styles from './morning-prayer.module.css';
import {clockParts,dayLabel} from './shared';
import type {Occurrence} from './shared';
import type {Screen} from './MorningPrayerLive';

/** Request a change to a hosting date, with an optional reason only coordinators read. */
function ChangeRequest({id,busy,post}:{id:string;busy:boolean;post:Screen['post']}){
 const [open,setOpen]=useState(false),[note,setNote]=useState('');
 if(!open)return <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>setOpen(true)}>Request a change</button>;
 return <div className={styles.changeForm}>
  <label className="ui-field">Reason (optional, only coordinators see it)<textarea className="ui-input" rows={2} maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label>
  <div className={styles.actions}>
   <button type="button" className="ui-button" disabled={busy} onClick={()=>void post({type:'request_change',occurrenceId:id,note:note.replace(/\s+/g,' ').trim()}).then(ok=>{if(ok){setOpen(false);setNote('');}})}>Send request</button>
   <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>{setOpen(false);setNote('');}}>Keep the date</button>
  </div>
 </div>;
}

/** Your hosting dates and your own requests, as glass rows with their one action each. */
export default function MeTab({data,rows,today,busy,post,onOpen}:Screen&{onOpen:(o:Occurrence)=>void}){
 const own=(data.ownHosting||rows.filter(o=>o.isMine)).filter(o=>o.kind==='gathering'&&Date.parse(o.endsAt)>Date.now());
 const mine=(data.requests||[]).filter(r=>r.isMine);
 return <div className={styles.screen}>
  <PageHeading eyebrow="Your part" title="Your hosting" lede="Confirm the dates you host and follow your requests."/>
  <SectionHeader title="Your hosting dates" note={own.length?String(own.length):undefined}/>
  {own.length?<div className="ui-glass ui-glass-tight"><ul className="ui-list">{own.map(o=>{const [t,m]=clockParts(o.startsAt);return <li key={o.id} className={'ui-row '+styles.rowWrap}>
   <IconBox><span className={styles.boxTime}>{t}<small>{m}</small></span></IconBox>
   <button type="button" className={styles.rowLink} onClick={()=>onOpen(o)}><span className="ui-row-body"><strong>{dayLabel(o.date)}</strong><small>{o.hostConfirmed?'Confirmed':'Please confirm you can host'}</small></span></button>
   {o.hostConfirmed
    ?<ChangeRequest id={o.id} busy={busy} post={post}/>
    :<button type="button" className="ui-button" disabled={busy} onClick={()=>void post({type:'confirm_host',occurrenceId:o.id})}>Confirm hosting</button>}
  </li>;})}</ul></div>
  :<div className="ui-glass"><EmptyState icon={<CalendarDays/>} title="No upcoming hosting dates">Dates you host appear here after a coordinator assigns them.</EmptyState></div>}

  <SectionHeader title="Your requests" note={mine.length?String(mine.length):undefined}/>
  {mine.length?<div className="ui-glass ui-glass-tight"><ul className="ui-list">{mine.map(r=><li key={r.id} className={'ui-row '+styles.rowWrap}>
   <IconBox><ClipboardList size={22}/></IconBox>
   <span className="ui-row-body">
    <strong>{dayLabel(r.date||rows.find(o=>o.id===r.occurrenceId)?.date||today)}</strong>
    <small>{r.kind==='volunteer'?'Request to host':'Request a change'}</small>
   </span>
   <Tag tone={r.status==='approved'?'success':r.status==='declined'?'danger':r.status==='pending'?'warning':undefined}>{r.status.charAt(0).toUpperCase()+r.status.slice(1)}</Tag>
   {r.status==='pending'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void post({type:'withdraw',requestId:r.id})}>Withdraw</button>}
  </li>)}</ul></div>
  :<div className="ui-glass"><EmptyState icon={<ClipboardList/>} title="No requests">Other members’ requests stay private.</EmptyState></div>}
 </div>;
}
