'use client';
/**
 * Preaching pieces in the December 2026 look: the bottom sheet, the status tag, the week header and the
 * wide-screen check for the two pane rule (iPhone Duo, docs/design/iphone-duo/README.md).
 * Styles in preaching.css.
 */
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ChevronLeft,ChevronRight,X} from '../home-icons';
import {addDays,dayLabel,mondayOf,type Action,type Status} from '../../lib/preaching/contract';

/** Sends one command; resolves true when saved. The page shows why a save did not go through. */
export type Send=(action:Action,payload:Record<string,unknown>)=>Promise<boolean>;
export type Notice={tone:'success'|'warning'|'danger';text:string}|null;

/** Native dialog: a bottom sheet on phones, centred on wide screens, closes with Escape. */
export function Sheet({open,title,onClose,notice,children}:{open:boolean;title:string;onClose:()=>void;notice?:Notice;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null),wanted=useRef(open);
 useEffect(()=>{wanted.current=open;const node=ref.current;if(open&&node&&!node.open){node.showModal();heading.current?.focus({preventScroll:true});}if(!open&&node?.open)node.close();},[open]);
 // Only a close the member started (Escape) reports back; closing because another sheet opened must not.
 return <dialog ref={ref} className="ui-sheet pr-sheet" aria-label={title} onClose={()=>{if(wanted.current)onClose();}}>
  {open&&<div className="ui-sheet-body">
   <header className="pr-sheet-head"><h2 ref={heading} tabIndex={-1}>{title}</h2><button type="button" className="pr-round" aria-label={'Close '+title.toLowerCase()} onClick={onClose}><X size={20}/></button></header>
   {notice&&notice.tone!=='success'&&<p role="alert" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>}
   {children}
  </div>}
 </dialog>;
}

export function StatusTag({status}:{status:Status}){
 return <span className="ui-tag" data-tone={status.tone==='quiet'?undefined:status.tone}>{status.label}</span>;
}

/** A small grey section label, then its content (December 2026 rule). */
export function Section({title,action,children,id}:{title:string;action?:ReactNode;children:ReactNode;id?:string}){
 const heading=id??'pr-'+title.toLowerCase().replace(/[^a-z]+/g,'-');
 return <section className="pr-section" aria-labelledby={heading}>
  <div className="pr-section-head"><h2 id={heading} className="ui-section-title">{title}</h2>{action}</div>
  {children}
 </section>;
}

export function Empty({children}:{children:ReactNode}){return <p className="pr-empty">{children}</p>;}

export function WeekBar({week,today,onWeek,disabled}:{week:string;today:string;onWeek:(w:string)=>void;disabled?:boolean}){
 const current=mondayOf(today);
 return <div className="pr-week" role="group" aria-label="Week">
  <button type="button" className="pr-round" aria-label="Previous week" disabled={disabled} onClick={()=>onWeek(addDays(week,-7))}><ChevronLeft size={20}/></button>
  <strong>{week===current?'This week':week===addDays(current,7)?'Next week':'Week of '+dayLabel(week)}</strong>
  <button type="button" className="pr-round" aria-label="Next week" disabled={disabled} onClick={()=>onWeek(addDays(week,7))}><ChevronRight size={20}/></button>
  {week!==current&&<button type="button" className="ui-button ui-button-quiet pr-today" disabled={disabled} onClick={()=>onWeek(current)}>This week</button>}
 </div>;
}

/** A session shares the page with its list only when Little is not using the other half. */
export function useWide(){
 const [wide,setWide]=useState(false);
 useEffect(()=>{
  const query=window.matchMedia('(min-width:640px)'),root=document.documentElement;
  const read=()=>setWide(query.matches&&!root.hasAttribute('data-lvz-beside'));
  const observer=new MutationObserver(read);
  observer.observe(root,{attributes:true,attributeFilter:['data-lvz-beside']});
  query.addEventListener('change',read);
  read();
  return()=>{query.removeEventListener('change',read);observer.disconnect();};
 },[]);
 return wide;
}
export const newRequestId=()=>crypto.randomUUID();
