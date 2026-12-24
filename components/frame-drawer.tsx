'use client';
/**
 * Left drawer (December 2026 redesign, after the Claude mobile app): slides in from the left while
 * the page moves right with rounded corners. Small grey section labels, plain rows, "Show more",
 * and a bottom row with a round settings button, a grey Search pill and a round black compose
 * button that starts a new Little Assistant chat. Search covers the whole app: apps and chats at once, then
 * people, announcements, Talk, services and songs this member can already open (lib/app-search.ts).
 */
import {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronRight,House,Search,Settings,SquarePen,UserRound} from './home-icons';
import ModuleIcon from './module-icon';
import {parseModuleFeed,type AuthorizedModule} from '../lib/app-runtime';
import {createAssistantTransport,type ChatSummary} from '../lib/assistant/client';
import {openAssistant} from '../lib/frame/events';
import {parseSearch,searchTerm,SEARCH_MAX,type SearchSection} from '../lib/app-search';
import {postJson} from '../lib/post-json';
import WhatsNew from './whats-new';

const SHOWN=6;
export default function FrameDrawer({open,onClose,search,path,initials,profileHref='/members/manage?tab=profile'}:{open:boolean;onClose:()=>void;search:boolean;path:string;initials:string;profileHref?:string}){
 const dialog=useRef<HTMLDialogElement>(null),field=useRef<HTMLInputElement>(null);
 const assistant=useMemo(()=>createAssistantTransport(),[]);
 const [modules,setModules]=useState<AuthorizedModule[]|null>(null),[chats,setChats]=useState<ChatSummary[]|null>(null);
 const [failed,setFailed]=useState(false);
 const [query,setQuery]=useState(''),[more,setMore]=useState(false),[pinnedOpen,setPinnedOpen]=useState(true);
 const [found,setFound]=useState<{term:string;sections:SearchSection[]|null}|null>(null);
 useEffect(()=>{
  const node=dialog.current;if(!node)return;
  if(open&&!node.open){node.showModal();if(search)setTimeout(()=>field.current?.focus(),50);}
  if(!open&&node.open)node.close();
  if(!open){setQuery('');setFound(null);setMore(false);setModules(null);setChats(null);setFailed(false);}
 },[open,search]);
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  void (async()=>{try{const r=await fetch('/api/members/experience',{signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error();const m=parseModuleFeed(await r.json()).modules;if(!controller.signal.aborted)setModules(m);}catch{if(!controller.signal.aborted){setModules([]);setFailed(true);}}})();
  void (async()=>{try{const list=await assistant.chats();if(!controller.signal.aborted)setChats([...list.recent,...list.archived]);}catch{if(!controller.signal.aborted)setChats(null);}})();
  return()=>controller.abort();
 },[open,assistant]);
 const term=query.trim().toLowerCase(),asked=searchTerm(query);
 useEffect(()=>{
  if(!open||!asked)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   let sections:SearchSection[]|null=null;
   try{const r=await postJson('/api/search',{q:asked},{signal:controller.signal,cache:'no-store'});if(r.ok)sections=parseSearch(await r.json());}catch{/* said below */}
   if(!controller.signal.aborted)setFound({term:asked,sections});
  },300);
  return()=>{clearTimeout(timer);controller.abort();};
 },[open,asked]);
 const answer=asked&&found?.term===asked?found:null;
 const apps=(modules??[]).filter(m=>!term||m.name.toLowerCase().includes(term));
 const shownApps=term||more?apps:apps.slice(0,SHOWN);
 const recents=(chats??[]).filter(c=>!term||c.title.toLowerCase().includes(term)).slice(0,term?20:8);
 // While searching, a kind with no match is left out and one line speaks for all of them.
 const nothing=!!answer?.sections&&!answer.sections.length&&modules!==null&&!apps.length&&!recents.length;
 const status=!asked?'':!answer?'Searching…':!answer.sections?'Only apps and chats could be searched. Try again.':nothing?'Nothing found.':'';
 const current=(route:string)=>path===route||path.startsWith(route+'/');
 return <dialog ref={dialog} className="app-frame-drawer" aria-label="Menu" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="app-frame-drawer-body">
   <div className="app-frame-drawer-top">
    <strong className="app-frame-drawer-brand">LV Zion</strong>
    <WhatsNew onAction={onClose}/>
    <a className="app-frame-drawer-avatar" href={profileHref} aria-label="My profile">{initials||<UserRound size={20}/>}</a>
   </div>
   <a className="app-frame-drawer-row" href="/members" aria-current={path==='/members'?'page':undefined}><House size={20}/><span>Home</span></a>
   <nav className="app-frame-drawer-scroll" aria-label={term?'Search results':'Apps and recent chats'}>
    {!(asked&&modules!==null&&!failed&&!apps.length)&&<section aria-labelledby="drawer-apps">
     <button type="button" className="app-frame-drawer-label" id="drawer-apps" aria-expanded={pinnedOpen} onClick={()=>setPinnedOpen(v=>!v)}>Apps<ChevronRight size={14} data-open={pinnedOpen||undefined}/></button>
     {pinnedOpen&&(modules===null?<p className="app-frame-drawer-empty">Loading…</p>:apps.length===0?<p className="app-frame-drawer-empty">{failed?'Couldn’t load apps. Reopen the menu to retry.':term?'No matching apps.':'No apps yet.'}</p>:<ul>
      {shownApps.map(m=><li key={m.id}><a className="app-frame-drawer-row" href={m.route} aria-current={current(m.route)?'page':undefined}><ModuleIcon route={m.route}/><span>{m.name}</span></a></li>)}
     </ul>)}
     {pinnedOpen&&!term&&apps.length>SHOWN&&<button type="button" className="app-frame-drawer-more" aria-expanded={more} onClick={()=>setMore(v=>!v)}>{more?'Show less':'Show more'}</button>}
    </section>}
    {answer?.sections?.map(s=><section key={s.kind} aria-labelledby={'drawer-'+s.kind}>
     <h2 className="app-frame-drawer-label" id={'drawer-'+s.kind}>{s.label}</h2>
     <ul>{s.rows.map(row=><li key={row.key}><a className="app-frame-drawer-row app-frame-drawer-found" href={row.href} onClick={onClose}><span>{row.title}{row.detail&&<small>{row.detail}</small>}</span></a></li>)}</ul>
     {s.more&&<p className="app-frame-drawer-empty">More match. Add a word to narrow it down.</p>}
    </section>)}
    {chats!==null&&!(asked&&!recents.length)&&<section aria-labelledby="drawer-recents">
     <h2 className="app-frame-drawer-label" id="drawer-recents">Recents</h2>
     {recents.length===0?<p className="app-frame-drawer-empty">{term?'No matching chats.':'No recent chats.'}</p>:<ul>
      {recents.map(c=><li key={c.id}><button type="button" className="app-frame-drawer-row app-frame-drawer-chat" onClick={()=>{onClose();openAssistant(c.id);}}><span>{c.title||'Chat'}</span><small>{new Date(c.updatedAt).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/Los_Angeles'})}</small></button></li>)}
     </ul>}
    </section>}
    <p className="app-frame-drawer-empty" role="status">{status}</p>
   </nav>
   <div className="app-frame-drawer-bottom">
    <a className="app-frame-drawer-round" href="/appearance" aria-label="Settings and appearance"><Settings size={20}/></a>
    <label className="app-frame-drawer-search"><Search size={18}/><span className="ui-visually-hidden">Search the app</span><input ref={field} type="search" placeholder="Search" maxLength={SEARCH_MAX} value={query} onChange={e=>{setQuery(e.target.value);if(e.target.value.trim())setPinnedOpen(true);}} autoComplete="off"/></label>
    <button type="button" className="app-frame-drawer-round app-frame-drawer-compose" aria-label="Ask Little" onClick={()=>{onClose();openAssistant();}}><SquarePen size={20}/></button>
   </div>
  </div>
 </dialog>;
}
