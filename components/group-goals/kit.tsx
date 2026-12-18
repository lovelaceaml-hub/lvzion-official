'use client';
/**
 * Our Group pieces in the December 2026 look (one app plan, group merge): a small grey section label then
 * its content, a soft grey box with one sentence for empty states, the bottom sheet, the confirmation sheet
 * and the date block. Our Group no longer borrows Gospel Planning's glass cards. Styles in group-goals.css.
 */
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {X} from '../home-icons';

export type Notice={tone:'success'|'warning'|'danger';text:string}|null;
/** The latest save result, so an open sheet can show why a save did not go through. */
export const NoticeContext=createContext<Notice>(null);

/** Native dialog: a bottom sheet on phones, centred on wide screens, closes with Escape. */
export function Sheet({open,title,onClose,children}:{open:boolean;title:string;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),wanted=useRef(open);
 useEffect(()=>{wanted.current=open;const node=ref.current;if(open&&!node?.open)node?.showModal();if(!open&&node?.open)node.close();},[open]);
 return <dialog ref={ref} className="ui-sheet gg-sheet" aria-label={title} onClose={()=>{if(wanted.current)onClose();}}>
  {open&&<div className="ui-sheet-body">
   <header className="gg-sheet-head"><h2>{title}</h2><button type="button" className="gg-round" aria-label={'Close '+title.toLowerCase()} onClick={onClose}><X size={20}/></button></header>
   <SheetNotice/>
   {children}
  </div>}
 </dialog>;
}
function SheetNotice(){
 const notice=useContext(NoticeContext);
 return notice&&notice.tone!=='success'?<p role="alert" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>:null;
}

const slug=(title:string)=>'gg-'+title.toLowerCase().replace(/[^a-z]+/g,'-');
/** A small grey label, an optional action on the right, an optional quiet sentence, then the content. */
export function Section({title,note,children,action,className}:{title:string;note?:string;children:ReactNode;action?:ReactNode;className?:string}){
 return <section className={'gg-section'+(className?' '+className:'')} aria-labelledby={slug(title)}>
  <div className="gg-section-head"><h2 id={slug(title)} className="ui-section-title">{title}</h2>{action}</div>
  {note&&<p className="gg-section-note">{note}</p>}
  {children}
 </section>;
}

/** Empty state: one sentence in a soft grey box (the title, then an optional second line). */
export function Empty({title,children}:{icon?:ReactNode;title:string;children?:ReactNode}){
 return <div className="gg-empty" role="status"><p>{title}{children?<> <span>{children}</span></>:null}</p></div>;
}

/** Small secondary pill for a section's own action. */
export function CardAction({children,onClick}:{children:ReactNode;onClick:()=>void}){
 return <button type="button" className="ui-button ui-button-secondary gg-small-action" onClick={onClick}>{children}</button>;
}

const utc=(day:string)=>new Date(day+'T12:00:00Z');
/** Month, day number and weekday stacked in a quiet rounded block. */
export function DateBlock({day,small}:{day:string;small?:boolean}){
 const d=utc(day);
 return <span className="gg-date" data-small={small?'true':undefined} aria-hidden="true">
  <span>{d.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'})}</span>
  <strong>{d.getUTCDate()}</strong>
  <small>{d.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'})}</small>
 </span>;
}

export type Confirm={title:string;message:string;action:string;run:()=>void};
const ConfirmContext=createContext<(c:Confirm)=>void>(()=>{});
/** The app's confirmation sheet in place of browser confirm boxes. */
export function ConfirmProvider({children}:{children:ReactNode}){
 const [confirm,setConfirm]=useState<Confirm|null>(null);
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(!d)return;if(confirm&&!d.open)d.showModal();if(!confirm&&d.open)d.close();},[confirm]);
 const ask=useCallback((c:Confirm)=>setConfirm(c),[]);
 return <ConfirmContext.Provider value={ask}>
  {children}
  <dialog ref={ref} className="ui-sheet gg-sheet gg-confirm" aria-label={confirm?.title??'Confirm'} onClose={()=>setConfirm(null)}>
   {confirm&&<div className="ui-sheet-body">
    <h2>{confirm.title}</h2>
    <p>{confirm.message}</p>
    <div className="gg-actions">
     <button type="button" className="ui-button" onClick={()=>{const run=confirm.run;setConfirm(null);run();}}>{confirm.action}</button>
     <button type="button" className="ui-button ui-button-secondary" onClick={()=>setConfirm(null)}>Cancel</button>
    </div>
   </div>}
  </dialog>
 </ConfirmContext.Provider>;
}
export const useConfirm=()=>useContext(ConfirmContext);

export function newRequestId():string{return crypto.randomUUID();}
