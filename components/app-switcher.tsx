'use client';
/**
 * The one Apps sheet (one app plan hm-p04): every page opens it from the header's Apps button, and Home opens the
 * same sheet. It lists only the apps open to this member (the permission-filtered module feed), finds an app by
 * name, and pins up to eight favorites in the member's order; favorites sync between signed-in devices and Home's
 * Quick access follows them at once (FAVORITES_CHANGED). The Home concept preview passes fictional `sample` apps and
 * keeps its favorites on the page.
 */
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowRight,ArrowUp,Grid2X2,Pencil,Pin,Search,X} from './home-icons';
import {parseModuleFeed} from '../lib/app-runtime';
import {cleanFavorites,reorderFavorite,toggleFavorite} from '../lib/member-experience';
import type {ModuleEntry} from '../lib/member-experience';
import {FAVORITES_CHANGED} from '../lib/frame/events';
import ModuleIcon from './module-icon';
import './app-switcher.css';

export type FavoritesDetail={favorites:string[];favoriteVersion:number};
type View='all'|'favorites';
/** Fictional apps for the concept preview: favorites stay on the page and an app opens its landing sheet. */
export type AppsSample={modules:ModuleEntry[];favorites:string[];onFavorites:(ids:string[])=>void;onOpen:(m:ModuleEntry)=>void};

export default function AppSwitcher({open,onClose,sample}:{open:boolean;onClose:()=>void;sample?:AppsSample}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [modules,setModules]=useState<ModuleEntry[]|null>(null);
 const [favorites,setFavorites]=useState<string[]>([]),[version,setVersion]=useState(0);
 const [error,setError]=useState(''),[query,setQuery]=useState(''),[view,setView]=useState<View>('all');
 const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
  const node=dialog.current;
  if(open&&!node?.open)node?.showModal();
  if(!open&&node?.open)node.close();
  if(!open){setQuery('');setEditing(false);setMessage('');}
 },[open]);
 useEffect(()=>{
  if(!open||sample)return;
  const controller=new AbortController();
  setModules(null);setError('');
  void (async()=>{
   try{
    const response=await fetch('/api/members/experience',{signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error(response.status===401||response.status===403?'Sign in to view your authorized apps.':'Apps are unavailable. Try again.');
    const parsed=parseModuleFeed(await response.json());
    if(!controller.signal.aborted){setModules(parsed.modules);setFavorites(parsed.favorites);setVersion(parsed.favoriteVersion);}
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Unable to load apps.');}
  })();
  return ()=>controller.abort();
 },[open,sample]);
 const apps=sample?sample.modules:modules??[];
 const pinned=cleanFavorites(sample?sample.favorites:favorites,apps);
 const pinnedApps=pinned.map(id=>apps.find(a=>a.id===id)).filter((a):a is ModuleEntry=>Boolean(a));
 async function save(next:string[]){
  if(sample){sample.onFavorites(next);return;}
  if(saving)return;
  setSaving(true);setMessage('');
  try{
   const response=await fetch('/api/members/experience/favorites',{method:'POST',cache:'no-store',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({moduleIds:next,expectedVersion:version})});
   if(!response.ok)throw Error(response.status===409?'Your favorites changed on another device. Try again.':'Favorites could not be updated.');
   const result=await response.json() as FavoritesDetail;
   setFavorites(result.favorites);setVersion(result.favoriteVersion);
   window.dispatchEvent(new CustomEvent<FavoritesDetail>(FAVORITES_CHANGED,{detail:{favorites:result.favorites,favoriteVersion:result.favoriteVersion}}));
  }catch(e){
   setMessage(e instanceof Error?e.message:'Favorites could not be updated.');
   // Read again so the next tap starts from what is saved.
   try{const r=await fetch('/api/members/experience',{cache:'no-store'});if(r.ok){const p=parseModuleFeed(await r.json());setFavorites(p.favorites);setVersion(p.favoriteVersion);}}catch{/* keep */}
  }finally{setSaving(false);}
 }
 const term=query.trim().toLowerCase();
 const shown=(view==='favorites'?pinnedApps:apps).filter(m=>!term||m.name.toLowerCase().includes(term));
 const loading=!sample&&!error&&modules===null;
 return <dialog ref={dialog} className="ui-sheet lvz-switcher" aria-label="Apps" onClose={onClose}>
  <div className="ui-sheet-body">
   <header className="lvz-switcher-heading"><h2>Apps</h2><button type="button" aria-label="Close apps" onClick={()=>onClose()}><X size={21}/></button></header>
   {sample&&<p className="lvz-switcher-note">These tiles are fictional navigation concepts, not approved official apps.</p>}
   {error&&<p role="alert" className="ui-notice" data-tone="warning">{error}</p>}
   {loading&&<p role="status" className="ui-hint">Loading your apps…</p>}
   {!error&&!loading&&apps.length===0&&<div className="ui-glass"><div className="ui-empty-state"><span className="ui-empty-icon" aria-hidden="true"><Grid2X2/></span><strong>No apps yet</strong><p>No apps are currently available for this account.</p></div></div>}
   {!error&&apps.length>0&&<>
    <label className="ui-search"><Search size={20}/><span className="ui-visually-hidden">Find an app</span><input type="search" placeholder="Find an app" value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off"/></label>
    <div className="ui-segmented lvz-switcher-views" role="group" aria-label="Apps view">
     {([['all','All apps'],['favorites','Favorites']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}
    </div>
    <div className="lvz-switcher-row"><h3>{view==='favorites'?'Your favorites':'Available to you'}</h3>
     <button type="button" className="lvz-switcher-edit" onClick={()=>setEditing(v=>!v)}><Pencil size={15}/>{editing?'Done':'Edit favorites'}</button></div>
    {editing&&<div className="ui-glass lvz-switcher-order"><h3>Reorder your favorites</h3><p>Pin up to eight. Use the arrows to change their order.</p>
     {pinnedApps.length?pinnedApps.map((a,i)=><div key={a.id} className="lvz-switcher-order-row"><span>{i+1}. {a.name}</span>
      <button type="button" disabled={i===0||saving} aria-label={'Move '+a.name+' up'} onClick={()=>{void save(reorderFavorite(pinned,a.id,-1,apps));}}><ArrowUp size={17}/></button>
      <button type="button" disabled={i===pinnedApps.length-1||saving} aria-label={'Move '+a.name+' down'} onClick={()=>{void save(reorderFavorite(pinned,a.id,1,apps));}}><ArrowDown size={17}/></button></div>)
      :<p>Pin an app to add it to your favorites.</p>}
    </div>}
    {shown.length?<ul className="lvz-app-grid">{shown.map(module=>{
     const on=pinned.includes(module.id);
     return <li className="ui-glass lvz-app-tile" key={module.id}>
      <span className="ui-icon-box lvz-app-symbol" aria-hidden="true"><ModuleIcon route={module.route}/></span>
      {sample||!module.route
       ?<button type="button" className="lvz-app-open" onClick={()=>{onClose();sample?.onOpen(module);}}><strong>{module.name}</strong>{module.description&&<small>{module.description}</small>}<span className="lvz-app-go" aria-hidden="true">Open app <ArrowRight size={16}/></span></button>
       :<a className="lvz-app-open" href={module.route}><strong>{module.name}</strong>{module.description&&<small>{module.description}</small>}<span className="lvz-app-go" aria-hidden="true">Open app <ArrowRight size={16}/></span></a>}
      <button type="button" className={'lvz-pin-button'+(on?' lvz-pin-on':'')} aria-label={(on?'Unpin ':'Pin ')+module.name} aria-pressed={on}
       disabled={saving} onClick={()=>{void save(toggleFavorite(pinned,module.id,apps));}}><Pin size={19}/></button>
     </li>;
    })}</ul>:<p className="lvz-switcher-empty">{term?'No app matches that name.':'No favorites yet. Pin an app to keep it close.'}</p>}
    {message&&<p role="status" className="lvz-switcher-note">{message}</p>}
    <p className="lvz-switcher-note">{sample?'Favorites reset with the demo. No cross-device sync is claimed.':'Favorites sync between your signed-in devices.'}</p>
   </>}
  </div>
 </dialog>;
}
