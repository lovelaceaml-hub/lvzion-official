'use client';
/** Small shared pieces of the Contacts screens (December 2026 look: grey section labels, rows without dividers,
 * grey empty boxes, the app's sheet for confirmations instead of the browser's box). */
import {useEffect,useId,useRef} from 'react';
import type {ReactNode,Ref} from 'react';
import type {ContactSummary} from '../../lib/contacts/server-contract';

export const zone='America/Los_Angeles';
const dayFormat=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric'});
const timeFormat=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'});
export const initialsOf=(name:string)=>name.trim().split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('').toUpperCase();
export const plural=(n:number,one:string,many=one+'s')=>n+' '+(n===1?one:many);

/** Date and time in Las Vegas time, in tabular figures. */
export function When({at,dateOnly}:{at:string;dateOnly?:boolean}){
 const date=new Date(at);
 return <time className="ct-when" dateTime={date.toISOString()}>{dayFormat.format(date)}{dateOnly?'':' · '+timeFormat.format(date)}</time>;
}
const labels={new:'New',active:'Active',paused:'Paused',closed:'Closed'};
export const statusLabel=(c:ContactSummary)=>c.archived?'Archived':c.doNotContact?'Do not contact':labels[c.lifecycle];
export function StatusTag({contact}:{contact:ContactSummary}){
 const tone=contact.doNotContact&&!contact.archived?'danger':contact.lifecycle==='paused'&&!contact.archived?'warning':contact.archived||contact.lifecycle==='closed'?'muted':undefined;
 return <span className="ui-tag ct-status" data-tone={tone}>{statusLabel(contact)}</span>;
}
/** Eyebrow, large title and one sentence. A record or form title takes focus when it opens. */
export function Heading({eyebrow,title,lede,level=1,headingRef}:{eyebrow?:ReactNode;title:ReactNode;lede?:ReactNode;level?:1|2;headingRef?:Ref<HTMLHeadingElement>}){
 const Tag=level===1?'h1':'h2';
 return <header className="ui-heading ct-heading">{eyebrow?<p className="ui-eyebrow">{eyebrow}</p>:null}<Tag className="ui-title" ref={headingRef} tabIndex={headingRef?-1:undefined}>{title}</Tag>{lede?<p>{lede}</p>:null}</header>;
}
export function Empty({icon,title,children,action}:{icon:ReactNode;title:string;children?:ReactNode;action?:ReactNode}){
 return <div className="ui-empty-state"><span className="ui-empty-icon" aria-hidden="true">{icon}</span><strong>{title}</strong>{children?<p>{children}</p>:null}{action}</div>;
}
export function Section({title,note,children}:{title:string;note?:ReactNode;children:ReactNode}){
 return <section className="ct-section" aria-label={title}><div className="ui-section-head"><h3>{title}</h3>{note?<span>{note}</span>:null}</div>{children}</section>;
}
export function Stat({label,value,note,onClick,pressed}:{label:string;value:ReactNode;note?:string;onClick?:()=>void;pressed?:boolean}){
 const inner=<><span>{label}</span><strong>{value}</strong>{note?<small>{note}</small>:null}</>;
 return onClick?<button type="button" className="ui-stat" aria-pressed={pressed} onClick={onClick}>{inner}</button>:<div className="ui-stat">{inner}</div>;
}
/** A choice of a few short options as a row of pills (one pressed). */
export function Choices<T extends string>({label,value,options,onChange}:{label:string;value:T|null;options:readonly (readonly [T,string])[];onChange:(value:T)=>void}){
 return <fieldset className="ct-choices"><legend>{label}</legend><div className="ui-segmented ct-choice-row">{options.map(([v,text])=><button key={v} type="button" aria-pressed={value===v} onClick={()=>onChange(v)}>{text}</button>)}</div></fieldset>;
}

export type Confirm={title:string;message:string;action:string;danger?:boolean;run:()=>void};
/** The app's sheet for a yes or no question (never the browser's confirm box). */
export function ConfirmSheet({confirm,onClose}:{confirm:Confirm|null;onClose:()=>void}){
 const sheet=useRef<HTMLDialogElement>(null);
 const cancel=useRef<HTMLButtonElement>(null);
 const titleId=useId(),messageId=useId();
 useEffect(()=>{
  const d=sheet.current;
  if(!d)return;
  if(confirm&&!d.open){d.showModal();cancel.current?.focus();}
  if(!confirm&&d.open)d.close();
 },[confirm]);
 return <dialog ref={sheet} className="ui-sheet ct-confirm" aria-labelledby={titleId} aria-describedby={messageId} onClose={onClose}>
  {confirm&&<div className="ui-sheet-body">
   <h2 id={titleId}>{confirm.title}</h2>
   <p id={messageId}>{confirm.message}</p>
   <div className="ct-form-actions">
    <button type="button" className={'ui-button'+(confirm.danger?' ct-danger-fill':'')} onClick={()=>{const run=confirm.run;onClose();run();}}>{confirm.action}</button>
    <button ref={cancel} type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>
   </div>
  </div>}
 </dialog>;
}
