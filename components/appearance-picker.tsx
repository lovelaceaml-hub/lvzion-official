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
  setStatus(saved?'':`${name} applied for now. This browser could not save your choice.`);
 }
 return <div className="ui-page">
  <main className="ui-main ui-narrow appearance-main settings-wide">
   <h1 className="ui-title">Settings</h1>

   <div className="settings-columns">
    <div>
     <fieldset className="appearance-options" disabled={selected===null}><legend>Theme</legend>
      {appearanceChoices.map(choice=><label key={choice.id} className="appearance-option" data-selected={selected===choice.id}>
       <input type="radio" name="appearance" value={choice.id} checked={selected===choice.id} onChange={()=>choose(choice.id)}/>
        <span>{choice.name}</span>
      </label>)}
     </fieldset>
     <p className="ui-hint appearance-status" role="status" aria-live="polite">{status}</p>
     <h2 className="settings-label">Preferences</h2>
     <div className="settings-card">
      <a className="settings-row" href="/settings/notifications"><span className="settings-tile" aria-hidden="true"><Bell size={18}/></span><span className="settings-text"><strong>Notifications</strong></span><ChevronRight size={18}/></a>
      <a className="settings-row" href="/settings/home"><span className="settings-tile" aria-hidden="true"><Grid2X2 size={18}/></span><span className="settings-text"><strong>Home cards</strong></span><ChevronRight size={18}/></a>
      <a className="settings-row" href="/settings/calendar"><span className="settings-tile" aria-hidden="true"><CalendarDays size={18}/></span><span className="settings-text"><strong>Calendar link</strong></span><ChevronRight size={18}/></a>
     </div>
    </div>
    <div>
     {owner&&<><h2 className="settings-label">Owner</h2>
     <div className="settings-card">
      <a className="settings-row" href="/settings/apps" aria-description="Open, pause or retire apps"><span className="settings-tile" aria-hidden="true"><SlidersHorizontal size={18}/></span><span className="settings-text"><strong>App access</strong></span><ChevronRight size={18}/></a>
     </div></>}
     <h2 className="settings-label">Account and help</h2>
     <div className="settings-card">
      <a className="settings-row" href="/members/manage?tab=profile"><span className="settings-tile" aria-hidden="true"><UserRound size={18}/></span><span className="settings-text"><strong>My profile</strong></span><ChevronRight size={18}/></a>
      <button type="button" className="settings-row" onClick={()=>openAssistant()}><span className="settings-tile" aria-hidden="true"><SquarePen size={18}/></span><span className="settings-text"><strong>Ask Little</strong></span><ChevronRight size={18}/></button>
      <a className="settings-row" href="/install"><span className="settings-tile" aria-hidden="true"><Grid2X2 size={18}/></span><span className="settings-text"><strong>Install LV Zion</strong></span><ChevronRight size={18}/></a>
     </div>
    </div>
   </div>
  </main>
 </div>;
}
