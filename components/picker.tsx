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
import {pickerHorizontalPlacement} from '../lib/picker-fold';
import {usesCompactLayout} from '../lib/module-styles';

// Use the same segment coordinates as the shell, including on CSS-only implementations.
const foldEdges={
 '--picker-left-start':'env(viewport-segment-left 0 0, -1px)',
 '--picker-left-end':'env(viewport-segment-right 0 0, -1px)',
 '--picker-right-start':'env(viewport-segment-left 1 0, -1px)',
 '--picker-right-end':'env(viewport-segment-right 1 0, -1px)',
};

export type PickerOption={value:string;label:string;disabled?:boolean};
export default function Picker({label,value,options,onChange,placeholder='Choose',addLabel,onAdd,disabled,hideLabel}:{label:string;value:string;options:PickerOption[];onChange:(value:string)=>void;placeholder?:string;addLabel?:string;onAdd?:()=>void;disabled?:boolean;hideLabel?:boolean}){
 const [open,setOpen]=useState(false),[active,setActive]=useState(0),[place,setPlace]=useState<CSSProperties|null>(null);
 const root=useRef<HTMLDivElement>(null),list=useRef<HTMLUListElement>(null),id=useId();
 const current=options.find(o=>o.value===value);
 const first=options.findIndex(o=>!o.disabled);
 const last=options.findLastIndex(o=>!o.disabled);
 const highlighted=options[active]&&!options[active].disabled?active:first;
 const restore=()=>{setOpen(false);root.current?.querySelector('button')?.focus({preventScroll:true});};
 function show(fromEnd=false){
  const selected=options.findIndex(o=>o.value===value&&!o.disabled);
  setActive(selected>=0?selected:fromEnd?last:first);
  setOpen(true);
 }
 useEffect(()=>{
  if(!open)return;
  const away=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
  document.addEventListener('pointerdown',away);
  const frame=requestAnimationFrame(()=>list.current?.focus({preventScroll:true}));
  return()=>{cancelAnimationFrame(frame);document.removeEventListener('pointerdown',away);};
 },[open]);
 useLayoutEffect(()=>{
  if(!open){setPlace(null);return;}
  if(disabled){setOpen(false);return;}
  const viewport=window.visualViewport;
  const frame=root.current?.closest('.app-frame');
  const compact=frame?frame.hasAttribute('data-lvz-compact'):usesCompactLayout(window.location.pathname);
  const fold=compact?window.matchMedia('(horizontal-viewport-segments: 2)'):null;
  // Dialog pickers own their overlay. Page pickers share the remaining space
  // with the rail and Little, even without viewport-segment support.
  const content=compact&&!root.current?.closest('dialog')?root.current?.closest('.app-frame-content'):null;
  const fit=()=>{
   const b=root.current?.querySelector('button')?.getBoundingClientRect();if(!b)return;
   const vw=viewport?.width??window.innerWidth,vh=viewport?.height??window.innerHeight;
   const x=viewport?.offsetLeft??0,y=viewport?.offsetTop??0,gap=6,edge=12;
   const below=y+vh-b.bottom-gap-edge,above=b.top-y-gap-edge;
   const up=below<Math.min(220,vh*.6)&&above>below;
   const style=fold?.matches&&list.current?getComputedStyle(list.current):null;
   const read=(property:keyof typeof foldEdges)=>Number.parseFloat(style?.getPropertyValue(property)??'');
   const bounds=content?.getBoundingClientRect();
   const horizontal=pickerHorizontalPlacement(b,{left:x,right:x+vw},style?[
    {left:read('--picker-left-start'),right:read('--picker-left-end')},
    {left:read('--picker-right-start'),right:read('--picker-right-end')},
   ]:undefined,bounds);
   if(!horizontal){setPlace(null);return;}
   const {left,width}=horizontal;
   const maxHeight=Math.max(1,Math.min(420,vh*.6,up?above:below));
   setPlace({position:'fixed',left,width,minWidth:0,maxWidth:width,maxHeight,
    ...(up?{bottom:window.innerHeight-b.top+gap,top:'auto',transformOrigin:'bottom left'}:{top:b.bottom+gap})});
  };
  fit();
  const watch=content&&typeof ResizeObserver!=='undefined'?new ResizeObserver(fit):null;
  if(content)watch?.observe(content);
  fold?.addEventListener('change',fit);
  window.addEventListener('resize',fit);window.addEventListener('scroll',fit,true);
  viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);
  return()=>{
   watch?.disconnect();
   fold?.removeEventListener('change',fit);
   window.removeEventListener('resize',fit);window.removeEventListener('scroll',fit,true);
   viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);
  };
 },[open,disabled]);
 useEffect(()=>{
  if(open)list.current?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)?.scrollIntoView?.({block:'nearest'});
 },[highlighted,open]);
 const pick=(o:PickerOption|undefined)=>{if(!o||o.disabled||disabled)return;restore();onChange(o.value);};
 const move=(step:number)=>{
  if(first<0)return;
  let n=highlighted;
  do{n=(n+step+options.length)%options.length;}while(options[n].disabled);
  setActive(n);
 };
 return <div className="ui-field ui-picker-field">
  <span id={id+'-label'} className={hideLabel?'ui-visually-hidden':undefined}>{label}</span>
  <div className="ui-picker" ref={root} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
   <button type="button" className="ui-picker-button" aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} aria-labelledby={`${id}-label ${id}-value`} disabled={disabled} onClick={()=>open?setOpen(false):show()}
    onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();show(e.key==='ArrowUp');}}}>
    <span id={id+'-value'}>{current?.label??placeholder}</span><ChevronsUpDown size={18}/>
   </button>
   {open&&<ul id={id} ref={list} className="ui-picker-pop" style={{...foldEdges,...(place??{visibility:'hidden'})}} role="listbox" aria-labelledby={id+'-label'} tabIndex={-1} aria-activedescendant={highlighted<0?undefined:`${id}-o${highlighted}`}
    onKeyDown={e=>{
     if(e.key==='Escape'){e.preventDefault();e.stopPropagation();restore();return;}
     if(e.target!==e.currentTarget)return;
     if(e.key==='Home'||e.key==='End'){e.preventDefault();setActive(e.key==='Home'?first:last);}
     else if(e.key==='ArrowDown'){e.preventDefault();move(1);}
     else if(e.key==='ArrowUp'){e.preventDefault();move(-1);}
     else if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(options[highlighted]);}
    }}>
    {options.map((o,i)=><li key={o.value} id={`${id}-o${i}`} data-index={i} role="option" aria-selected={o.value===value} aria-disabled={o.disabled||undefined} data-active={i===highlighted||undefined} onClick={()=>pick(o)} onPointerMove={()=>!o.disabled&&setActive(i)}>
     <span>{o.label}</span>{o.value===value&&<Check/>}
    </li>)}
    {options.length===0&&<li role="option" aria-disabled="true" aria-selected="false"><span>Nothing to choose yet</span></li>}
    {onAdd&&<><li role="presentation"><hr/></li><li role="presentation"><button type="button" className="ui-picker-add" onClick={()=>{setOpen(false);onAdd();}}><Plus size={18}/>{addLabel??'Add'}</button></li></>}
   </ul>}
  </div>
 </div>;
}
