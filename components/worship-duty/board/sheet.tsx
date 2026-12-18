'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {X} from '../../home-icons';
/** A bottom sheet (a centered card on wider screens). Escape and the close button close it. */
export function Sheet({open,title,onClose,children}:{open:boolean;title:string;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=ref.current;if(!node)return;if(open&&!node.open)node.showModal?.();if(!open&&node.open)node.close();},[open]);
 return <dialog ref={ref} className="ui-sheet wdb-sheet" aria-label={title} onClose={onClose} onCancel={e=>{e.preventDefault();onClose();}}>
  {open&&<div className="ui-sheet-body">
   <span className="wdb-grip" aria-hidden="true"/>
   <header className="wdb-sheet-head"><h2>{title}</h2><button type="button" className="wdb-round" aria-label={'Close '+title.toLowerCase()} onClick={onClose}><X size={20}/></button></header>
   {children}
  </div>}
 </dialog>;
}
