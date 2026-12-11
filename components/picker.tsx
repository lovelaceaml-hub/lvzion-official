'use client';
/**
 * Popover picker (December 2026 redesign, Claude mobile app sample): a selector with an up/down
 * chevron opens a white rounded popover with a check on the current item, then a divider and an
 * optional "+ Add ..." action. Keyboard: arrows move, Enter or Space picks, Escape closes.
 * The popover is placed with fixed coordinates from the button, so a scrolling row (filter chips)
 * cannot clip it, and it opens upward when there is not enough room below.
 * Styles: .ui-picker* in styles/lvz-ui.css.
 */
import {useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {Check,ChevronsUpDown,Plus} from './home-icons';

export type PickerOption={value:string;label:string;disabled?:boolean};
export default function Picker({label,value,options,onChange,placeholder='Choose',addLabel,onAdd,disabled,hideLabel}:{label:string;value:string;options:PickerOption[];onChange:(value:string)=>void;placeholder?:string;addLabel?:string;onAdd?:()=>void;disabled?:boolean;hideLabel?:boolean}){
 const [open,setOpen]=useState(false),[active,setActive]=useState(0),[place,setPlace]=useState<CSSProperties|null>(null);
 const root=useRef<HTMLDivElement>(null),list=useRef<HTMLUListElement>(null),id=useId();
 const current=options.find(o=>o.value===value);
 useEffect(()=>{
  if(!open)return;
  setActive(Math.max(0,options.findIndex(o=>o.value===value)));
  const away=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
  document.addEventListener('pointerdown',away);
  requestAnimationFrame(()=>list.current?.focus());
  return()=>document.removeEventListener('pointerdown',away);
 },[open]);
 useLayoutEffect(()=>{
  if(!open){setPlace(null);return;}
  const fit=()=>{
   const b=root.current?.querySelector('button')?.getBoundingClientRect();if(!b)return;
   const vw=window.innerWidth,vh=window.innerHeight,gap=6,edge=12,want=Math.min(420,vh*.6);
   const below=vh-b.bottom-gap-edge,above=b.top-gap-edge,up=below<Math.min(want,220)&&above>below;
   const width=Math.min(360,vw-32),left=Math.max(16,Math.min(b.left,vw-16-Math.max(240,Math.min(width,b.width))));
   setPlace(up?{position:'fixed',left,bottom:vh-b.top+gap,top:'auto',maxHeight:Math.min(want,above),transformOrigin:'bottom left'}
    :{position:'fixed',left,top:b.bottom+gap,maxHeight:Math.min(want,Math.max(below,160))});
  };
  fit();
  window.addEventListener('resize',fit);window.addEventListener('scroll',fit,true);
  return()=>{window.removeEventListener('resize',fit);window.removeEventListener('scroll',fit,true);};
 },[open]);
 useEffect(()=>{if(open)list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView?.({block:'nearest'});},[active,open]);
 const pick=(o:PickerOption|undefined)=>{if(!o||o.disabled)return;onChange(o.value);setOpen(false);};
 const move=(step:number)=>{if(!options.length)return;let n=active;for(let i=0;i<options.length;i++){n=(n+step+options.length)%options.length;if(!options[n].disabled)break;}setActive(n);};
 return <div className="ui-field ui-picker-field">
  <span id={id+'-label'} className={hideLabel?'ui-visually-hidden':undefined}>{label}</span>
  <div className="ui-picker" ref={root}>
   <button type="button" className="ui-picker-button" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`} disabled={disabled} onClick={()=>setOpen(v=>!v)}
    onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);}}}>
    <span id={id+'-value'}>{current?.label??placeholder}</span><ChevronsUpDown size={18}/>
   </button>
   {open&&<ul ref={list} className="ui-picker-pop" style={place??{visibility:'hidden'}} role="listbox" aria-labelledby={id+'-label'} tabIndex={-1} aria-activedescendant={`${id}-o${active}`}
    onKeyDown={e=>{
     if(e.key==='ArrowDown'){e.preventDefault();move(1);}
     else if(e.key==='ArrowUp'){e.preventDefault();move(-1);}
     else if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(options[active]);}
     else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);root.current?.querySelector('button')?.focus();}
     else if(e.key==='Tab')setOpen(false);
    }}>
    {options.map((o,i)=><li key={o.value} id={`${id}-o${i}`} data-index={i} role="option" aria-selected={o.value===value} aria-disabled={o.disabled||undefined} data-active={i===active||undefined} onClick={()=>pick(o)} onPointerMove={()=>!o.disabled&&setActive(i)}>
     <span>{o.label}</span>{o.value===value&&<Check/>}
    </li>)}
    {options.length===0&&<li role="option" aria-disabled="true" aria-selected="false"><span>Nothing to choose yet</span></li>}
    {onAdd&&<><li role="presentation"><hr/></li><li role="presentation"><button type="button" className="ui-picker-add" onClick={()=>{setOpen(false);onAdd();}}><Plus size={18}/>{addLabel??'Add'}</button></li></>}
   </ul>}
  </div>
 </div>;
}
