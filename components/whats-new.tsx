'use client';
/**
 * What's new (December 2026 Settings board): a bell with a blue unread ping opens a small popover of
 * new things, each with a grey icon tile and an outlined "Try it" pill. The seen version is kept on
 * the device; a new VERSION lights the ping again.
 */
import {useEffect,useRef,useState} from 'react';
import {Bell,Contrast,MessageCircle,Sun} from './home-icons';
import {openAssistant} from './assistant/host';

const VERSION='2026-12-redesign',KEY='lvz:whats-new';
export default function WhatsNew({onAction}:{onAction?:()=>void}){
 const [open,setOpen]=useState(false),[unread,setUnread]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{try{setUnread(window.localStorage.getItem(KEY)!==VERSION);}catch{setUnread(false);}},[]);
 useEffect(()=>{
  if(!open)return;
  try{window.localStorage.setItem(KEY,VERSION);}catch{/* private mode */}
  setUnread(false);
  const away=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);}};
  document.addEventListener('pointerdown',away);root.current?.addEventListener('keydown',esc);
  const node=root.current;
  return()=>{document.removeEventListener('pointerdown',away);node?.removeEventListener('keydown',esc);};
 },[open]);
 const done=(fn?:()=>void)=>{setOpen(false);onAction?.();fn?.();};
 return <div className="whats-new" ref={root}>
  <button type="button" className="whats-new-bell" aria-label={unread?'What’s new, unread':'What’s new'} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Bell size={20}/>{unread&&<span className="whats-new-ping" aria-hidden="true"/>}</button>
  {open&&<section className="whats-new-pop" aria-label="A little update">
   <h2>A little update</h2>
   <ul>
    <li><span className="settings-tile" aria-hidden="true"><MessageCircle size={18}/></span><div><strong>Ask Little anything</strong><p>The sheep button answers questions and asks before it changes anything.</p><button type="button" className="whats-new-try" onClick={()=>done(()=>openAssistant())}>Try it →</button></div></li>
    <li><span className="settings-tile" aria-hidden="true"><Sun size={18}/></span><div><strong>A calmer look</strong><p>Every app now uses the same simple screens, with color only where it means something.</p><button type="button" className="whats-new-try" onClick={()=>done()}>Got it →</button></div></li>
    <li><span className="settings-tile" aria-hidden="true"><Contrast size={18}/></span><div><strong>Dark mode follows your phone</strong><p>Change it here any time under Appearance.</p><a className="whats-new-try" href="/appearance" onClick={()=>done()}>Show me →</a></div></li>
   </ul>
  </section>}
 </div>;
}
