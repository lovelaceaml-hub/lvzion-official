'use client';
import {useEffect,useState} from 'react';
import {FrameControls} from '../app-frame';
import {PageHeading} from '../ui-kit';
import {HOME_CARDS_CHANGED,HOME_CARD_LIST,readHidden,setHidden,type HomeCardId} from '../../lib/home/cards';
import '../appearance.css';
import '../notification-settings.css';

const controls={title:'Home cards',left:{label:'Home',icon:'calendar' as const,href:'/members'},right:{label:'Settings',icon:'contrast' as const,href:'/appearance'}};

/** Settings › Home cards (hm-p08): show or hide each card on this device. A card still shows only when its app is open to you. */
export default function HomeCardSettings(){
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
 return <main className="ui-page"><div className="ui-main ui-narrow appearance-main notify-main">
  <FrameControls {...controls}/>
  <PageHeading title="Home cards" lede="Choose which cards Home shows on this device. A card appears only when its app is open to you and has something to show."/>
  <div className="settings-card notify-card">
   {HOME_CARD_LIST.map(c=><label key={c.id} className="notify-row notify-switch"><span className="settings-text"><strong>{c.title}</strong><small>{c.detail}</small></span>
    <input type="checkbox" role="switch" disabled={hidden===null} checked={hidden!==null&&!hidden.includes(c.id)} aria-label={c.title}
     onChange={e=>{const saved=setHidden(c.id,!e.target.checked);setStatus(saved?(e.target.checked?c.title+' shows on Home.':c.title+' is hidden from Home.'):'This browser could not save your choice.');}}/></label>)}
  </div>
  <p className="ui-hint notify-status" role="status" aria-live="polite">{status}</p>
 </div></main>;
}
