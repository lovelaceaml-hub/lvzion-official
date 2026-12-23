'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import HomeCardShell from './card-shell';
import MothersLoveHomeCard from '../mothers-love/home-card';
import {HOME_CARDS_CHANGED,HOME_CARD_LIST,cardAvailable,comingServices,setupSteps,type SetupStep,freeRoomsNow,nextDuty,readHidden,setHidden,type FreeRoom,type HomeCardId} from '../../lib/home/cards';
import type {WeekItem} from '../../lib/my-week/week';
import {clock} from '../../lib/study-rooms/domain';
import {Row,IconBox} from '../ui-kit';
import {Bell,CalendarDays,DoorOpen,House,Music} from '../home-icons';
import './home-cards.css';

const card=(id:HomeCardId)=>HOME_CARD_LIST.find(c=>c.id===id)!;
const time=(hhmm:string)=>{const [h,m]=hhmm.split(':').map(Number);return clock(h*60+m);};

/**
 * Home cards (hm-p08) below Today at a glance: one per app that is open to the member, in a fixed order, each
 * hidden by the member on this device if they choose. A card with nothing to show draws nothing.
 */
type Services=Parameters<typeof comingServices>[0];
export default function HomeCards({routes,items,itemsReady,services,today,now,undo=false}:{routes:ReadonlySet<string>;items:readonly WeekItem[];itemsReady:boolean;services?:Services;today:string;now:string;undo?:boolean}){
 const [hidden,setHiddenList]=useState<HomeCardId[]|null>(null);
 const [lastHide,setLastHide]=useState<HomeCardId|null>(null);
 const [notice,setNotice]=useState('');
 const undoButton=useRef<HTMLButtonElement>(null);
 const restoredStatus=useRef<HTMLSpanElement>(null);
 const pendingFocus=useRef<'undo'|'status'|null>(null);
 useLayoutEffect(()=>{
  if(pendingFocus.current==='undo')undoButton.current?.focus();
  if(pendingFocus.current==='status')restoredStatus.current?.focus();
  pendingFocus.current=null;
 },[hidden,notice]);
 useEffect(()=>{
  const read=()=>setHiddenList(readHidden());
  const changed=(event:Event)=>{
   read();
   if(!undo)return;
   const change=(event as CustomEvent<{id:HomeCardId;hidden:boolean;saved:boolean}>).detail;
   if(!change)return;
   setNotice(change.saved?(change.hidden?'Card hidden on this device.':'Card restored.'): 'Card settings could not be saved on this device.');
   if(change.hidden&&change.saved){
    setLastHide(change.id);
    pendingFocus.current='undo';
   }else if(!change.hidden&&change.saved){
    setLastHide(null);
    pendingFocus.current='status';
   }
  };
  read();
  window.addEventListener(HOME_CARDS_CHANGED,changed);window.addEventListener('storage',read);
  return()=>{window.removeEventListener(HOME_CARDS_CHANGED,changed);window.removeEventListener('storage',read);};
 },[undo]);
 if(hidden===null)return null;
 const on=(id:HomeCardId)=>!hidden.includes(id)&&cardAvailable(card(id),routes);
 return <div className="lvz-home-cards">
  {undo&&notice&&<div className="ui-notice lvz-home-card-undo">
   <span role="status" tabIndex={-1} ref={restoredStatus}>{notice}</span>
   {lastHide&&hidden.includes(lastHide)&&<button type="button" className="ui-text-action" ref={undoButton} onClick={()=>setHidden(lastHide,false)}>Undo hide</button>}
  </div>}
  {on('get-started')&&<SetupCard/>}
  {on('services')&&<ServicesCard services={services} today={today} now={now}/>}
  {on('next-duty')&&itemsReady&&<NextDutyCard items={items} today={today} now={now}/>}
  {on('rooms-now')&&<RoomsNowCard today={today}/>}
  {on('mothers-love')&&<MothersLoveHomeCard/>}
 </div>;
}

function SetupCard(){
 const [steps,setSteps]=useState<SetupStep[]>([]);
 useEffect(()=>{
  const read=()=>setSteps(setupSteps({
   touch:window.matchMedia('(pointer:coarse)').matches,
   standalone:window.matchMedia('(display-mode:standalone)').matches||(navigator as {standalone?:boolean}).standalone===true,
   permission:'Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window?Notification.permission:null,
  }));
  read();window.addEventListener('focus',read);
  return()=>window.removeEventListener('focus',read);
 },[]);
 if(!steps.length)return null;
 const c=card('get-started');
 return <HomeCardShell id={c.id} title={c.title}>
  <div className="ui-glass ui-glass-tight"><ul className="ui-list">
   {steps.includes('install')&&<li><Row href="/install" lead={<IconBox><House size={22}/></IconBox>} title="Add to your Home Screen" detail="Opens like an app"/></li>}
   {steps.includes('notifications')&&<li><Row href="/settings/notifications" lead={<IconBox><Bell size={22}/></IconBox>} title="Turn on notifications" detail="Requests and changes reach this device"/></li>}
  </ul></div>
 </HomeCardShell>;
}

function ServicesCard({services,today,now}:{services:Services;today:string;now:string}){
 const days=comingServices(services,today,now||'00:00');
 if(!days.length)return null;
 const c=card('services');
 const name=(day:string)=>day===today?'Today':new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'});
 return <HomeCardShell id={c.id} title={c.title} href={c.route}>
  <div className="ui-glass ui-glass-tight"><ul className="ui-list">{days.map(d=><li key={d.day}>
   <Row href={c.route} lead={<IconBox><CalendarDays size={22}/></IconBox>} title={name(d.day)+' · '+d.worship} detail={d.times.map(time).join(', ')}/>
  </li>)}</ul></div>
 </HomeCardShell>;
}

function NextDutyCard({items,today,now}:{items:readonly WeekItem[];today:string;now:string}){
 // A duty today is already in the hero and Today at a glance, so the card shows the next one after today.
 const d=nextDuty(items.filter(i=>i.day>today),today,now);
 if(!d)return null;
 const when=(d.day===today?'Today':new Date(d.day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'}))+' · '+(d.allDay?'All day':time(d.start));
 const c=card('next-duty');
 return <HomeCardShell id={c.id} title={c.title} href={c.route}>
  <div className="ui-glass ui-glass-tight"><Row href={d.href??c.route} lead={<IconBox><Music size={22}/></IconBox>} title={d.title} detail={when+(d.meta?' · '+d.meta:'')}/></div>
 </HomeCardShell>;
}

function RoomsNowCard({today}:{today:string}){
 const [availability,setAvailability]=useState<{day:string;rooms:FreeRoom[]}|null>(null);
 const rooms=availability?.day===today?availability.rooms:[];
 useEffect(()=>{
  const controller=new AbortController();
  let latest=0;
  const load=()=>{if(document.visibilityState!=='visible')return;
   const request=++latest;
   fetch('/api/study-rooms?day='+today,{cache:'no-store',credentials:'same-origin',signal:controller.signal})
    .then(r=>r.ok?r.json():null).then(d=>{if(!controller.signal.aborted&&request===latest)setAvailability({day:today,rooms:d?freeRoomsNow(d,today):[]});})
    .catch(()=>{if(!controller.signal.aborted&&request===latest)setAvailability(null);});};
  load();const t=window.setInterval(load,60000);document.addEventListener('visibilitychange',load);
  return()=>{controller.abort();window.clearInterval(t);document.removeEventListener('visibilitychange',load);};
 },[today]);
 if(!rooms.length)return null;
 const c=card('rooms-now');
 return <HomeCardShell id={c.id} title={c.title} href={c.route}>
  <div className="ui-glass ui-glass-tight"><ul className="ui-list">{rooms.slice(0,3).map(r=><li key={r.id}>
   <Row href={c.route} lead={<IconBox><DoorOpen size={22}/></IconBox>} title={r.name} detail={'Free until '+clock(r.until)}/>
  </li>)}</ul></div>
  {rooms.length>3&&<p className="lvz-hint">{rooms.length-3} more free now.</p>}
 </HomeCardShell>;
}
