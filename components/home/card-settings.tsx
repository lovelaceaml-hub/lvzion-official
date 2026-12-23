'use client';
import {useCallback,useEffect,useState} from 'react';
import {FrameControls} from '../app-frame';
import {PageHeading} from '../ui-kit';
import {HOME_CARDS_CHANGED,HOME_CARD_LIST,cardAvailable,readHidden,setHidden,type HomeCardId} from '../../lib/home/cards';
import {parseModuleFeed} from '../../lib/app-runtime';
import '../appearance.css';
import '../notification-settings.css';
import {MY_WEEK} from '../../lib/home/member-area';

const controls={title:'Home cards',left:{label:'My Week',icon:'calendar' as const,href:MY_WEEK},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

/** Settings › Home cards (hm-p08): show or hide each card on this device. A card still shows only when its app is open to you. */
export default function HomeCardSettings(){
 const [routes,setRoutes]=useState<string[]|null>(null),[error,setError]=useState<'sign-in'|'unavailable'|null>(null);
 const load=useCallback(async(signal?:AbortSignal)=>{
  setError(null);
  try{
   const response=await fetch('/api/members/experience',{cache:'no-store',signal});
   if(response.status===401){setError('sign-in');return;}
   if(!response.ok)throw new Error('Unavailable');
   setRoutes(parseModuleFeed(await response.json()).modules.map(app=>app.route));
  }catch{if(!signal?.aborted)setError('unavailable');}
 },[]);
 useEffect(()=>{
  const controller=new AbortController();
  void load(controller.signal);
  return()=>controller.abort();
 },[load]);
 const [hidden,setList]=useState<HomeCardId[]|null>(null),[status,setStatus]=useState('');
 useEffect(()=>{
  const read=()=>setList(readHidden());
  read();
  window.addEventListener(HOME_CARDS_CHANGED,read);
  window.addEventListener('storage',read);
  return()=>{
   window.removeEventListener(HOME_CARDS_CHANGED,read);
   window.removeEventListener('storage',read);
  };
 },[]);
 const open=new Set(routes??[]),cards=HOME_CARD_LIST.filter(card=>cardAvailable(card,open));
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main notify-main compact-settings">
  <FrameControls {...controls}/>
  <PageHeading title="Home cards" lede="Choose which cards can appear on this device."/>
  {error==='sign-in'?<div className="notify-row">
   <span className="settings-text" role="alert">Sign in to see your available Home cards.</span>
   <a className="ui-button ui-button-secondary" href="/sign-in">Sign in</a>
  </div>:error?<div className="notify-row">
   <span className="settings-text" role="alert">Could not check which Home cards are available.</span>
   <button type="button" className="ui-button ui-button-secondary" onClick={()=>void load()}>Try again</button>
  </div>:!routes||hidden===null?<p className="ui-hint" role="status">Loading Home cards…</p>:
   !cards.length?<p className="ui-hint">No Home cards are available for your apps.</p>:<div className="settings-card">
   {cards.map(c=><label key={c.id} className="notify-row notify-switch"><span className="settings-text"><strong>{c.title}</strong></span>
    <input type="checkbox" role="switch" checked={!hidden.includes(c.id)} aria-label={c.title}
     onChange={e=>{const saved=setHidden(c.id,!e.target.checked);setStatus(saved?(e.target.checked?c.title+' can appear on Home.':c.title+' is hidden from Home.'):'This browser could not save your choice.');}}/></label>)}
  </div>}
  <p className="ui-hint notify-status" role="status" aria-live="polite">{status}</p>
 </div></main>;
}
