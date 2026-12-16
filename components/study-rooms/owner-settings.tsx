'use client';
import {useEffect,useState} from 'react';
import type {StudyPerson,StudySettings,StudySettingsCommand} from '../../lib/study-rooms/settings';
import {IconBox,initialsOf} from '../ui-kit';
import './group-access.css';

const url='/api/study-rooms/settings';

function Switch({label,detail,on,busy,change}:{label:string;detail:string;on:boolean;busy:boolean;change:(on:boolean)=>void}){
 return <li className="ui-row">
  <div className="ui-row-body"><strong>{label}</strong><small>{detail}</small></div>
  <button type="button" role="switch" aria-checked={on} aria-label={label} className="sr-switch" disabled={busy} onClick={()=>change(!on)}><span aria-hidden="true"/></button>
 </li>;
}

/** Shown to the owner only: the server refuses everyone else, and then nothing is drawn. */
export function OwnerSettings({onSaved}:{onSaved:()=>void}){
 const [data,setData]=useState<StudySettings|null>(null),[person,setPerson]=useState(''),[removing,setRemoving]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{
  let active=true;
  fetch(url,{cache:'no-store'}).then(async r=>{const value=r.ok?await r.json():null;if(active)setData(value);}).catch(()=>{if(active)setData(null);});
  return ()=>{active=false;};
 },[]);
 if(!data)return null;

 async function save(command:StudySettingsCommand,done:string){
  setBusy(true);setError('');setMessage('');
  try{
   const response=await fetch(url,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)});
   const result=await response.json();
   if(!response.ok){if(response.status===401||response.status===403)setData(null);throw Error(result.error??'Unable to save. Please try again.');}
   setData(result as StudySettings);setPerson('');setRemoving('');setMessage(done);onSaved();
  }catch(e){setError(e instanceof Error?e.message:'Unable to save. Please try again.');}
  finally{setBusy(false);}
 }
 const remove=(m:StudyPerson)=>{
  if(removing!==m.id){setRemoving(m.id);return;}
  void save({action:'manager.remove',memberId:m.id},`${m.name} no longer manages Study Rooms.`);
 };

 return <section className="sr-section sr-owner" aria-labelledby="sr-owner-title">
  <header className="ui-heading sr-sub-heading"><p className="ui-eyebrow">Owner only</p><h2 id="sr-owner-title">Study Rooms settings</h2></header>
  {error&&<p role="alert" className="ui-notice sr-error" data-tone="danger">{error}</p>}
  {message&&<p role="status" className="ui-notice sr-success" data-tone="success">{message}</p>}
  <div className="ui-glass ui-glass-tight"><ul className="ui-list">
   <Switch label="Members can book" detail={data.bookingsOpen?'Booking is open.':'Booking is paused. Cancel and End early still work.'} on={data.bookingsOpen} busy={busy} change={on=>{void save({action:'booking.set',on},on?'Booking is open.':'Booking is paused.');}}/>
   <Switch label="20-minute grace" detail="A free time can still be reserved for 20 minutes after it starts." on={data.startGrace>0} busy={busy} change={on=>{void save({action:'grace.set',on},on?'The 20-minute grace is on.':'The 20-minute grace is off.');}}/>
  </ul></div>
  <div className="ui-glass sr-section">
   <h2>Who manages Study Rooms</h2>
   <p className="ui-hint">Managers see who booked, place holds, and change or cancel any reservation. You always manage.</p>
   {data.managers.length>0&&<ul className="ui-list">{data.managers.map(m=><li key={m.id} className="ui-row">
    <IconBox round>{initialsOf(m.name)}</IconBox>
    <div className="ui-row-body"><strong>{m.name}</strong></div>
    <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>remove(m)} aria-label={(removing===m.id?'Confirm removing ':'Remove ')+m.name}>{removing===m.id?'Confirm':'Remove'}</button>
   </li>)}</ul>}
   <form className="sr-config-form" onSubmit={e=>{e.preventDefault();const m=data.candidates.find(c=>c.id===person);if(m)void save({action:'manager.add',memberId:m.id},`${m.name} now manages Study Rooms.`);}}>
    <label className="ui-field">Add a manager<select className="ui-input" aria-label="Add a manager" value={person} required onChange={e=>setPerson(e.target.value)}><option value="" disabled>Choose a member</option>{data.candidates.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    <button className="ui-button ui-button-secondary" disabled={busy||!person}>Make manager</button>
   </form>
  </div>
 </section>;
}
