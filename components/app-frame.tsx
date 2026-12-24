'use client';
import {MY_WEEK} from '../lib/home/member-area';
import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import AppSwitcher from './app-switcher';
import FrameDrawer from './frame-drawer';
import AssistantHost from './assistant/host';
import {BookOpen,Film,MapPin,Bell,CalendarDays,ClipboardList,Clock3,Contrast,Grid2X2,Heart,House,Info,LogIn,Menu,Monitor,Music,DoorOpen,UsersRound,UserRound,MoreHorizontal,Search,Sun,Target,MessageCircle,X} from './home-icons';
import {moduleStyleFor,usesCompactLayout} from '../lib/module-styles';
import './app-frame.css';
import {StudioPreviewChip,useStudioPreview} from './studio-preview';
import {signInFrom} from '../lib/sign-in-return';
import {clearNeeds} from '../lib/frame/needs';
import {APPS_OPEN} from '../lib/frame/events';
const icons={location:MapPin,book:BookOpen,film:Film,home:House,calendar:CalendarDays,clock:Clock3,apps:Grid2X2,people:UsersRound,user:UserRound,display:Monitor,room:DoorOpen,bell:Bell,info:Info,more:MoreHorizontal,sun:Sun,contrast:Contrast,heart:Heart,music:Music,clipboard:ClipboardList,target:Target,chat:MessageCircle};
type IconName=keyof typeof icons;
/** short: an optional shorter visible dock label; the accessible name stays label. */
export type FrameAction={label:string;short?:string;icon:IconName;onClick?:()=>void;href?:string;active?:boolean;disabled?:boolean};
/** December 2026 redesign: every dock is icon-only (Home or the module's own first tab, left, right, More) with one grey
 * pill that slides behind the active item; names stay for screen readers and tooltips. dock is kept for compatibility.
 * home: replaces the Home slot of the dock (the drawer and the header title still link Home).
 * overlay: an optional floating control the module pins above the dock.
 * module: a style key from lib/module-styles.ts; null wears the shared base; omitted follows the route. */
type Controls={home?:FrameAction;left:FrameAction;right:FrameAction;more?:FrameAction[];onMore?:()=>void;moreActive?:boolean;onHome?:()=>void;onApps?:()=>void;name?:string;profileHref?:string;headingHref?:string;title?:string;headerContent?:ReactNode;viewport?:boolean;module?:string|null;dock?:'icons';overlay?:ReactNode};
type Registration={path:string;controls:Controls};
const Register=createContext<((value:Registration|null)=>void)|null>(null);
/** Modules provide real view actions; the root owns the persistent chrome. */
export function FrameControls(props:Controls){
 const register=useContext(Register),path=usePathname();
 // Update controls without clearing the frame between changes to the module view.
 // The setter supplied by AppFrame is stable, so a frame repaint does not notify
 // this context or re-register the module's controls.
 useLayoutEffect(()=>{register?.({path,controls:props});},[register,path,props]);
 useLayoutEffect(()=>()=>register?.(null),[register,path]);
 return null;
}
/** Pages anyone may open. They never show member navigation or the profile circle. */
const publicRoutes=['/sign-in','/sign-up','/reset-password','/request-access','/activate','/auth','/install','/concert','/mothers-love'];
export const isPublicRoute=(path:string)=>path==='/'||publicRoutes.some(r=>path===r||path.startsWith(r+'/'));
function routeDetails(path:string):{title:string;icon:IconName}{
 if(path==='/appearance')return{title:'LV Zion',icon:'contrast'};
 const style=moduleStyleFor(path);
 if(style)return{title:style.title,icon:style.icon};
 if(path.startsWith('/modules/'))return{title:path.split('/')[2].split('-').filter(Boolean).map(s=>s[0].toUpperCase()+s.slice(1)).join(' ')||'Apps',icon:'apps'};
 if(path==='/install')return{title:'LV Zion',icon:'apps'};
 return{title:'LV Zion',icon:'home'};
}
/**
 * iPhone Duo (Apple HIG "Designing for iPhone Duo", Sept 2026): on the short outer display, and on any touch screen held
 * sideways, Apple moves the tab bar to the side next to the Dynamic Island so content keeps its height. A web page cannot
 * ask which display it is on, so this reads what Safari does report: a touch screen with little height that is either
 * held sideways, has system chrome (Dynamic Island, status bar) inset on one side, or has the closed Duo's own shape:
 * phone width but far shorter than any other iPhone (466 x 678). In Safari the closed Duo loses about 80 px to Safari's
 * own side buttons, so the page is narrower than OUTER_MIN_WIDTH and keeps the bottom bar. Returns the side for the rail,
 * or null for the normal bottom bar (every ordinary iPhone held upright, the inner display upright, computers).
 */
const OUTER_MIN_WIDTH=440,OUTER_MAX_WIDTH=520,OUTER_MAX_RATIO=1.55;
export const RAIL_MAX_HEIGHT=760;
export function railSide(input:{coarse:boolean;width:number;height:number;insetLeft:number;insetRight:number}):'left'|'right'|null{
 const {coarse,width,height,insetLeft,insetRight}=input;
 if(!coarse||height>RAIL_MAX_HEIGHT)return null;
 const sideChrome=Math.max(insetLeft,insetRight)>0;
 const outer=width>=OUTER_MIN_WIDTH&&width<=OUTER_MAX_WIDTH&&height/width<=OUTER_MAX_RATIO;
 if(width<=height&&!sideChrome&&!outer)return null;
 return insetLeft>insetRight?'left':'right';
}
function useSideRail(){
 const [side,setSide]=useState<'left'|'right'|null>(null),[pose,setPose]=useState<'upright'|'sideways'>('sideways');
 useEffect(()=>{
  const probe=document.createElement('div');
  probe.setAttribute('aria-hidden','true');
  probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  document.body.appendChild(probe);
  const coarse=window.matchMedia('(pointer:coarse)');
  const read=()=>{const style=getComputedStyle(probe);setPose(window.innerWidth<=window.innerHeight?'upright':'sideways');setSide(railSide({coarse:coarse.matches,width:window.innerWidth,height:window.innerHeight,insetLeft:parseFloat(style.paddingLeft)||0,insetRight:parseFloat(style.paddingRight)||0}));};
  read();window.addEventListener('resize',read);coarse.addEventListener('change',read);
  return()=>{window.removeEventListener('resize',read);coarse.removeEventListener('change',read);probe.remove();};
 },[]);
 return{side,pose};
}
function initials(name:string){return name.trim().split(/\s+/).filter(Boolean).map(s=>s[0]).slice(0,2).join('').toUpperCase();}
// The last "this is a member" answer of this tab. A full page load, a sign-out and every sign-in page start it empty.
const MEMBER_ANSWER_MS=60_000;
let memberAnswer:{at:number;initials:string}|null=null;
export default function AppFrame({children}:{children:ReactNode}){
 const path=usePathname();
 const [registration,setRegistration]=useState<Registration|null>(null),[apps,setApps]=useState(false),[more,setMore]=useState(false),[name,setName]=useState('');
 const [drawer,setDrawer]=useState<false|'menu'|'search'>(false);
 const {side:rail,pose:railPose}=useSideRail();
 // 'unknown' until the avatar check answers; only an explicit 401 means signed out.
 const [session,setSession]=useState<'unknown'|'member'|'signed-out'>('unknown');
 const menu=useRef<HTMLDialogElement>(null),nav=useRef<HTMLElement>(null),pill=useRef<HTMLSpanElement>(null);
 const controls=registration?.path===path?registration.controls:null;
 const details=routeDetails(path);
 const immersive=path==='/display'||path==='/qr'||path==='/mothers-love/tv'||path==='/studio/workbench';
 const publicPage=isPublicRoute(path);
 const memberRoute=path.startsWith('/members')||path.startsWith('/modules')||path==='/appearance'||path==='/talk'||path.startsWith('/talk/');
 // Every page that is not public asks who is signed in (an unknown address included, plan hm-p01).
 const checkSession=!publicPage&&!immersive;
 // A module that registered its controls has loaded a member view, so its navigation stays; a signed-out shell
 // without controls shows Sign in instead. Outside the member pages the member bar waits for a confirmed member.
 const signedOut=publicPage||(session==='signed-out'&&!controls)||(!memberRoute&&session!=='member'&&!controls);
 const moduleKey=controls?.module===undefined?moduleStyleFor(path)?.key:controls.module;
 const compact=usesCompactLayout(path,moduleKey);
 const {preview,dismissPreview}=useStudioPreview(path,compact&&!publicPage&&!immersive&&session!=='signed-out');
 // The sheep's Needs you count belongs to one member: a signed-out tab, or one on its way to signing in, forgets it.
 const forgetNeeds=session==='signed-out'||path==='/sign-in'||path==='/sign-up'||path.startsWith('/auth');
 useEffect(()=>{if(forgetNeeds)clearNeeds();},[forgetNeeds]);
 useEffect(()=>{
  if(!checkSession){memberAnswer=null;setName('');setSession('unknown');return;}
  let active:AbortController|undefined;
  async function refresh(){
   active?.abort();
   const controller=new AbortController();
   active=controller;
   try{
    const response=await fetch('/api/members/avatar',{cache:'no-store',signal:controller.signal});
    const data=response.ok?await response.json():null;
    if(controller.signal.aborted)return;
    const initials=typeof data?.initials==='string'?data.initials:'';
    memberAnswer=response.ok?{at:Date.now(),initials}:null;
    setName(initials);
    setSession(response.ok?'member':response.status===401?'signed-out':'unknown');
   }catch{
    if(!controller.signal.aborted){memberAnswer=null;setName('');}
   }
  }
  // Moving between pages reuses a member answer for a minute; coming back to the tab always asks again.
  if(memberAnswer&&Date.now()-memberAnswer.at<MEMBER_ANSWER_MS){setName(memberAnswer.initials);setSession('member');}
  else void refresh();
  window.addEventListener('focus',refresh);
  return()=>{active?.abort();window.removeEventListener('focus',refresh);};
 },[checkSession,path]);
 // Talk (header button, Anthony's choice tk-d03 of 2026-12-18): a dot when any of the member's spaces has something new.
 const [talkNew,setTalkNew]=useState(0);
 useEffect(()=>{
  if(!memberRoute||session!=='member'){setTalkNew(0);return;}
  let active:AbortController|undefined;
  async function check(){
   active?.abort();const controller=new AbortController();active=controller;
   try{const r=await fetch('/api/talk/unread',{cache:'no-store',signal:controller.signal});const d=r.ok?await r.json():null;
    if(!controller.signal.aborted)setTalkNew(typeof d?.spaces==='number'?d.spaces:0);}catch{/* keep the last answer */}
  }
  void check();
  const onVisible=()=>{if(document.visibilityState==='visible')void check();};
  window.addEventListener('focus',check);document.addEventListener('visibilitychange',onVisible);
  return()=>{active?.abort();window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',onVisible);};
 },[memberRoute,session,path]);
 const lastChromePath=useRef<string|null>(null);
 // One Apps sheet (hm-p04): pages open it with openAppsSheet(), and an address ending ?apps=1 opens it on arrival.
 useEffect(()=>{
  if(lastChromePath.current!==path){
   lastChromePath.current=path;
   setApps(false);setMore(false);setDrawer(false);
  }
  const params=new URLSearchParams(window.location.search);
  if(params.get('apps')==='1'){
   setApps(true);params.delete('apps');
   window.history.replaceState(window.history.state,'',window.location.pathname+(params.size?'?'+params:'')+window.location.hash);
  }
 },[path]);
 useEffect(()=>{
  const show=()=>setApps(true);
  window.addEventListener(APPS_OPEN,show);
  return()=>window.removeEventListener(APPS_OPEN,show);
 },[]);
 const left:FrameAction=controls?.left??{label:'My Week',icon:'calendar' as const,href:MY_WEEK};
 const right:FrameAction=controls?.right??{label:'Profile',icon:'user' as const,href:'/members/manage?tab=profile'};
 // Only remeasure for a different selection or layout. A module may register
 // fresh callbacks on every keystroke without moving any of the tabs.
 const home:FrameAction=controls?.home??{label:'Home',icon:'home' as const,onClick:controls?.onHome,href:controls?.onHome?undefined:'/members',active:path==='/members'};
 // One pill element slides (transform) to the active dock item; it hides when nothing in the dock is current.
 // The same pill moves down the side rail when the tabs stand vertically (iPhone Duo and phones on their side).
 useLayoutEffect(()=>{
  const place=()=>{
   const bar=nav.current,mark=pill.current;if(!bar||!mark)return;
   const active=bar.querySelector<HTMLElement>(':scope>[aria-current="page"]');
   if(!active){mark.dataset.hidden='true';return;}
   delete mark.dataset.hidden;
   mark.style.width=active.offsetWidth+'px';mark.style.height=active.offsetHeight+'px';
   mark.style.transform=`translate(${active.offsetLeft}px,${active.offsetTop}px)`;
  };
  place();window.addEventListener('resize',place);
  // The bar can change size without a window resize (Little opening beside the page narrows it).
  const watch=typeof ResizeObserver==='undefined'||!nav.current?null:new ResizeObserver(place);
  if(watch&&nav.current)watch.observe(nav.current);
  return()=>{window.removeEventListener('resize',place);watch?.disconnect();};
 },[signedOut,immersive,path,rail,railPose,moduleKey,home.active,home.label,home.short,left.active,left.label,left.short,right.active,right.label,right.short,controls?.moreActive]);
 useEffect(()=>{if(more)menu.current?.showModal();else menu.current?.close();},[more]);
 const avatar=controls?.name?initials(controls.name):name;
 const title=controls?.title??details.title;
 function action(item:FrameAction,dock=false){const Symbol=icons[item.icon];const inner=<><Symbol size={22}/><span>{item.short??item.label}</span></>;const name=item.short&&item.short!==item.label?item.label:undefined;const tip=dock?item.label:undefined;
  return item.href?<a href={item.href} title={tip} aria-label={name} aria-current={item.active?'page':undefined}>{inner}</a>:<button type="button" title={tip} aria-label={name} disabled={item.disabled} aria-current={item.active?'page':undefined} onClick={item.onClick}>{inner}</button>;
 }
 function signedOutLink(){
  if(path==='/concert/rsvp'||path.startsWith('/concert/i/')||path.startsWith('/concert/invitation/')||path.startsWith('/concert/ticket/')||path.startsWith('/concert/feedback'))return null;
  if(path==='/sign-in')return <a className="app-frame-session" href="/sign-up">First time here?</a>;
  return <a className="app-frame-session" href={signInFrom(path)}><LogIn size={18}/><span>Sign in</span></a>;
 }
 const openApps=()=>controls?.onApps?controls.onApps():setApps(true);
 return <Register.Provider value={setRegistration}>
  {immersive?children:<div className="app-frame" data-route={path} data-lvz-compact={compact||undefined} data-studio-density={preview?.density} data-studio-scale={preview?.scale} data-studio-accent={preview?.accent} data-studio-layout={preview?.layout} data-lvz-module={moduleKey??undefined} data-signed-out={signedOut} data-header-content={Boolean(controls?.headerContent)} data-viewport={Boolean(controls?.viewport)} data-dock="icons" data-rail={rail&&!signedOut&&moduleKey!=='concert'?rail:undefined} data-rail-pose={rail?railPose:undefined} data-drawer={drawer?'open':undefined}>
   <header className="app-frame-header" aria-label="Application header">
    {signedOut?<>
     <a className="app-frame-heading app-frame-brand" href="/" aria-label={`${title}. Go to Home`}><strong>{title}</strong></a>
     {signedOutLink()}
    </>:<>
     <button type="button" className="app-frame-glass" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={drawer==='menu'} onClick={()=>setDrawer('menu')}><Menu size={22}/></button>
     <a className="app-frame-heading" href={controls?.headingHref??'/'} aria-label={`${title}. Go to Home`}><strong>{title}</strong></a>
     <div className="app-frame-glass-group">
      <a href="/talk" className="app-frame-talk" aria-label={talkNew?`Talk, ${talkNew} with new messages`:'Talk'} aria-current={path==='/talk'||path.startsWith('/talk/')?'page':undefined} data-new={talkNew?'true':undefined}><MessageCircle size={20}/></a>
      <button type="button" aria-label="Search" aria-haspopup="dialog" aria-expanded={drawer==='search'} onClick={()=>setDrawer('search')}><Search size={20}/></button>
      <button type="button" aria-label="Open apps" aria-haspopup="dialog" onClick={openApps}><Grid2X2 size={20}/></button>
     </div>
    </>}
    {controls?.headerContent?<div className="app-frame-header-content">{controls.headerContent}</div>:null}
   </header>
   {preview&&<StudioPreviewChip preview={preview} dismiss={dismissPreview} apps={apps&&!signedOut}/>}
   <div className="app-frame-content">{children}</div>
   {signedOut?null:<nav ref={nav} className="app-frame-nav" aria-label="Main navigation">
    <span ref={pill} className="app-frame-pill" aria-hidden="true" data-hidden="true"/>
    {action(home,true)}
    {action(left,true)}
    {action(right,true)}
    <button type="button" title="More" aria-current={controls?.moreActive?'page':undefined} aria-haspopup={controls?.onMore?undefined:'dialog'} onClick={()=>controls?.onMore?controls.onMore():setMore(true)}><MoreHorizontal size={24}/><span>More</span></button>
   </nav>}
   {signedOut?null:controls?.overlay}
   {signedOut||!memberRoute&&!controls?null:<AssistantHost context={title}/>}
   {signedOut?null:<span className="app-frame-veil" aria-hidden="true" onClick={()=>setDrawer(false)}/>}
   {signedOut?null:<FrameDrawer open={drawer!==false} search={drawer==='search'} onClose={()=>setDrawer(false)} path={path} initials={avatar} profileHref={controls?.profileHref}/>}
   {signedOut?null:<AppSwitcher open={apps} onClose={()=>setApps(false)}/>}
   {signedOut?null:<dialog ref={menu} className="ui-sheet app-frame-menu" aria-label="More options" onClose={()=>setMore(false)}><div className="ui-sheet-body">
    <div className="app-frame-menu-heading"><h2>More</h2><button type="button" aria-label="Close more options" onClick={()=>setMore(false)}><X/></button></div>
    {controls?.more?.map(item=><div key={item.label}>{action({...item,onClick:()=>{setMore(false);item.onClick?.();}})}</div>)}
    <a href="/members/manage?tab=profile"><UserRound/>My profile</a><a href="/appearance"><Contrast/>Appearance</a><a href="/install"><Grid2X2/>Install app</a>
   </div></dialog>}
  </div>}
 </Register.Provider>;
}
