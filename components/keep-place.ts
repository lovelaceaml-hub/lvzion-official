'use client';
import {useEffect,type RefObject} from 'react';
/**
 * Keeps the reader's place when a phone folds, opens or turns. A new width changes how tall the content is, and
 * browsers keep only the scroll number, so the same number then shows a different item (or hides the field being
 * typed in). Only a change of width counts: the on-screen keyboard changes the height, and phones handle that.
 * With `item`, the first whole item in view keeps its distance from the top; a focused field inside always comes back.
 */
const SETTLE_MS=400;
const typing=(node:Element|null):node is HTMLElement=>node instanceof HTMLElement&&node.matches('input,textarea,select');
export function useKeepPlace(area:RefObject<HTMLElement|null>,item?:string){
 useEffect(()=>{
  let width=window.innerWidth,settling=false,frame=0,timer=0,anchor:{node:Element;top:number}|null=null;
  const edge=()=>parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||72;
  const remember=()=>{
   if(settling||window.innerWidth!==width||!item||!area.current)return;
   const top=edge();anchor=null;
   if(window.scrollY<=0)return;
   for(const node of area.current.querySelectorAll(item)){
    const box=node.getBoundingClientRect();
    if(box.bottom<=top)continue;
    // An item cut off at the top is the one being read only when the next one starts low on the screen.
    if(box.top>=top?box.top<window.innerHeight*(anchor?.6:1):!anchor)anchor={node,top:box.top};
    if(box.top>=top)return;
   }
  };
  const restore=()=>{
   const field=document.activeElement;
   if(typing(field)&&area.current?.contains(field)){
    const box=field.getBoundingClientRect();
    if(box.top<edge()||box.bottom>window.innerHeight)field.scrollIntoView({block:'center',behavior:'instant'});
   }else if(anchor?.node.isConnected){
    window.scrollBy({top:anchor.node.getBoundingClientRect().top-anchor.top,behavior:'instant'});
   }
  };
  const scrolled=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(remember);};
  const resized=()=>{
   if(window.innerWidth===width&&!settling)return;
   width=window.innerWidth;settling=true;restore();
   // The tab rail and the container layouts settle a moment after the window does.
   clearTimeout(timer);timer=window.setTimeout(()=>{restore();requestAnimationFrame(()=>requestAnimationFrame(()=>{settling=false;}));},SETTLE_MS);
  };
  // The reader moving on wins over a restore that is still waiting.
  const moved=()=>{if(settling){clearTimeout(timer);settling=false;scrolled();}};
  const moves=['wheel','touchmove','keydown'] as const;
  for(const move of moves)window.addEventListener(move,moved,{passive:true});
  window.addEventListener('scroll',scrolled,{passive:true});window.addEventListener('resize',resized);
  return()=>{cancelAnimationFrame(frame);clearTimeout(timer);for(const move of moves)window.removeEventListener(move,moved);window.removeEventListener('scroll',scrolled);window.removeEventListener('resize',resized);};
 },[area,item]);
}
