'use client';
import {useEffect,useState} from 'react';
import HomeCardShell from '../home/card-shell';
import type {FeedItem} from '../../lib/mothers-love/contract';
import {parseFeed} from '../../lib/mothers-love/contract';
import {ExpressionChips,when} from './parts';
import './mothers-love.css';

/**
 * Home card (ml-d10, "approved only"): the newest published recognition, for signed-in members. Nothing shows
 * while the module is a draft, the member cannot use it, the feed is empty or Mother's Love is Quiet or Neutral.
 */
export default function MothersLoveHomeCard(){
 const [item,setItem]=useState<FeedItem|null>(null);
 // Checks again every minute while Home is visible and when it comes back, so a hidden or deleted recognition,
 // or a switch to Quiet or Neutral, leaves Home too.
 useEffect(()=>{
  const controller=new AbortController();
  const load=()=>{if(document.visibilityState!=='visible')return;
   fetch('/api/mothers-love/member',{cache:'no-store',signal:controller.signal})
    .then(r=>r.ok?r.json():null).then(d=>{if(!d){setItem(null);return;}const f=parseFeed(d);setItem(f.settings.live&&f.settings.mode==='normal'?f.items[0]??null:null);})
    .catch(()=>{});};
  load();const t=window.setInterval(load,60000);document.addEventListener('visibilitychange',load);
  return()=>{controller.abort();window.clearInterval(t);document.removeEventListener('visibilitychange',load);};
 },[]);
 if(!item)return null;
 // Drawn in the shared Home card frame (hm-p08): See all, and Hide from Home.
 return <HomeCardShell id="mothers-love" title="Mother's Love" href="/modules/mothers-love"><div className="ml-home">
  <a className="ml-home-card" href="/modules/mothers-love">
   <p className="ml-home-meta">Newest recognition · {when(item.firstPublishedAt)}</p>
   <p><strong>To {item.recipient}</strong></p>
   <p className="ml-home-msg">{item.message}</p>
   <ExpressionChips ids={item.expressionIds} small/>
  </a>
 </div></HomeCardShell>;
}
