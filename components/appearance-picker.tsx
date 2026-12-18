'use client';
import {useEffect,useState,useSyncExternalStore} from 'react';
import {appearanceChoices,type Appearance} from '../lib/appearance-preference';
import {currentAppearance,saveAppearance,subscribeToAppearance} from '../lib/appearance';
import {Bell,CalendarDays,ChevronRight,Grid2X2,SlidersHorizontal,SquarePen,UserRound} from './home-icons';
import {openAssistant} from './assistant/host';
import './appearance.css';

export default function AppearancePicker(){
 // Native radios must not accept a click before hydration installs their
 // handlers; otherwise an immediate change could be lost.
 const selected=useSyncExternalStore<Appearance|null>(subscribeToAppearance,currentAppearance,()=>null);
 const [status,setStatus]=useState('');
 // The owner's app switches (hm-p03) show only when the database says this member is the owner.
 const [owner,setOwner]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/module-switches',{cache:'no-store',credentials:'same-origin',signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setOwner(r.ok);}).catch(()=>{});
  return()=>controller.abort();
 },[]);
 function choose(id:Appearance){
  const saved=saveAppearance(id),name=appearanceChoices.find(c=>c.id===id)!.name;
  setStatus(saved?`${name}. Saved for this device.`:`${name} applied for now. This browser could not save your choice.`);
 }
 return <div className="ui-page">
  <main className="ui-main ui-narrow appearance-main">
   <h1 className="ui-title">Appearance</h1>
   <p className="ui-lede">Choose light or dark for this device. System follows your phone.</p>
   <fieldset className="appearance-options" disabled={selected===null}><legend className="ui-visually-hidden">Appearance</legend>
    {appearanceChoices.map(choice=><label key={choice.id} className="appearance-option" data-selected={selected===choice.id}>
     <input type="radio" name="appearance" value={choice.id} checked={selected===choice.id} onChange={()=>choose(choice.id)}/>
     <span className="appearance-preview" data-preview={choice.id} aria-hidden="true"><i/><i/></span>
     <span className="appearance-option-body"><strong>{choice.name}</strong><small>{choice.detail}</small></span>
    </label>)}
   </fieldset>
   <p className="ui-hint appearance-status" role="status" aria-live="polite">{status}</p>
   {/* Settings in grouped cards (December 2026 Settings board). */}
   <h2 className="settings-label">Home, notifications and calendar</h2>
   <div className="settings-card">
    <a className="settings-row" href="/settings/notifications"><span className="settings-tile" aria-hidden="true"><Bell size={18}/></span><span className="settings-text"><strong>Notifications</strong><small>Phone notifications and what reaches you</small></span><ChevronRight size={18}/></a>
    <a className="settings-row" href="/settings/home"><span className="settings-tile" aria-hidden="true"><Grid2X2 size={18}/></span><span className="settings-text"><strong>Home cards</strong><small>Which cards Home shows</small></span><ChevronRight size={18}/></a>
    <a className="settings-row" href="/settings/calendar"><span className="settings-tile" aria-hidden="true"><CalendarDays size={18}/></span><span className="settings-text"><strong>Calendar link</strong><small>Your things in your phone's calendar</small></span><ChevronRight size={18}/></a>
   </div>
   {owner&&<><h2 className="settings-label">Owner</h2>
   <div className="settings-card">
    <a className="settings-row" href="/settings/apps"><span className="settings-tile" aria-hidden="true"><SlidersHorizontal size={18}/></span><span className="settings-text"><strong>Open, pause or retire apps</strong><small>With a logged reason</small></span><ChevronRight size={18}/></a>
   </div></>}
   <h2 className="settings-label">Account and help</h2>
   <div className="settings-card">
    <a className="settings-row" href="/members/manage?tab=profile"><span className="settings-tile" aria-hidden="true"><UserRound size={18}/></span><span className="settings-text"><strong>My profile</strong><small>Name, contact details and placement</small></span><ChevronRight size={18}/></a>
    <button type="button" className="settings-row" onClick={()=>openAssistant()}><span className="settings-tile" aria-hidden="true"><SquarePen size={18}/></span><span className="settings-text"><strong>Ask Little</strong><small>Questions, changes and feedback</small></span><ChevronRight size={18}/></button>
    <a className="settings-row" href="/install"><span className="settings-tile" aria-hidden="true"><Grid2X2 size={18}/></span><span className="settings-text"><strong>Install LV Zion</strong><small>Add it to your home screen</small></span><ChevronRight size={18}/></a>
   </div>
  </main>
 </div>;
}
