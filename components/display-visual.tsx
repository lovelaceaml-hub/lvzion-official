'use client';
import {useEffect,useRef,useState} from 'react';
import type{DisplayKind,DisplayNotices,DisplayRooms,DisplayServices,DisplaySlide} from '../lib/continuous-display/live-contract';
import {churchLocal,MOTHERS_LOVE_TV} from '../lib/continuous-display/live-contract';
type Props={
 slide?:DisplaySlide|null;preview?:boolean;
 /** Where a picture or video file is opened from; the TV and manager previews use different checks. */
 mediaSrc?:(name:string)=>string;
 /** Today's room bookings for a rooms slide; null when the room feed is unavailable. */
 rooms?:DisplayRooms|null;
 /** Las Vegas wall-clock "HH:MM" used to mark the booking in progress. */
 nowClock?:string;
 /** Called when a video finishes or cannot play, so the TV moves on. */
 onMediaEnd?:()=>void;
 /** Play videos with sound (the TV). Previews stay silent. */
 sound?:boolean;
 /** Called when the browser refuses sound before anyone has touched the page; the video then plays silently. */
 onSoundBlocked?:()=>void;
 /** A just-published Mother's Love recognition to welcome with its arrival. */
 welcomeId?:string|null;
 /** Announcements marked for the TV, for a notices slide. */
 notices?:DisplayNotices|null;
 /** Today's services and the departments serving, for a serving slide. */
 services?:DisplayServices|null;
};
const eyebrows:Record<DisplayKind,string>={announcement:'Announcement',schedule:'Schedule',event:'Upcoming event',campaign:'Campaign',image:'Picture',video:'Video',rooms:'Study rooms','mothers-love':"The Words of Mother's Love",notices:'Announcements',serving:'Serving today'};
function dateParts(value?:string){
 if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const d=new Date(value+'T12:00:00Z');if(!Number.isFinite(d.getTime()))return null;
 return{day:String(Number(value.slice(8,10))),month:d.toLocaleDateString('en-US',{month:'long',timeZone:'UTC'}),year:value.slice(0,4),weekday:d.toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'})};
}
/** "16:00" as "4:00 PM". */
export function clockLabel(value:string){
 const [h,m]=value.split(':').map(Number);
 return `${h%12||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`;
}
const MAX_ROOM_ROWS=7;
const mark=<p className="cd-mark" aria-hidden="true">LV<span>Zion</span></p>;
const DAY_START=600,DAY_END=1380;
/** Where the lobby QR code sends someone who wants a free room (cd-s06). */
const ROOMS_PATH='/modules/study-rooms';
function RoomsQr(){
 const [svg,setSvg]=useState('');
 useEffect(()=>{
  let live=true;
  void import('qrcode').then(QR=>QR.toString(window.location.origin+ROOMS_PATH,{type:'svg',margin:1,errorCorrectionLevel:'M'}))
   .then(markup=>{if(live)setSvg(markup);}).catch(()=>{});
  return()=>{live=false;};
 },[]);
 return svg?<span className="cd-rooms-qr" aria-hidden="true" dangerouslySetInnerHTML={{__html:svg}}/>:null;
}
const minutes=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3,5));
/**
 * The lobby rooms screen (Anthony, 2026-12-17: a rooms-only screen in the old lobby style): one card per room
 * with In use, Free until or Free, and a strip of the day with booked times. Room and time only, never who booked.
 */
function RoomCards({rooms,nowClock}:{rooms:DisplayRooms;nowClock?:string}){
 const now=nowClock??'00:00';
 return <>
  <div className="cd-room-cards" role="list">{rooms.rooms!.map(room=>{
   const mine=rooms.bookings.filter(b=>b.room===room).sort((a,b)=>a.start.localeCompare(b.start));
   // Service times and closures are never shown as free (no room means every room).
   const shut=(rooms.closed??[]).filter(c=>!c.room||c.room===room).sort((a,b)=>a.start.localeCompare(b.start));
   const current=mine.find(b=>b.start<=now&&now<b.end),closedNow=!current&&shut.find(c=>c.start<=now&&now<c.end);
   const next=[...mine,...shut].filter(b=>b.start>now).sort((a,b)=>a.start.localeCompare(b.start))[0];
   const status=current?`In use until ${clockLabel(current.end)}`:closedNow?`Closed until ${clockLabel(closedNow.end)}`:next?`Free until ${clockLabel(next.start)}`:'Free for the rest of today';
   return <div className="cd-room-card" role="listitem" key={room} data-busy={!!current||!!closedNow||undefined}>
    <strong>{room}</strong><span>{status}</span>
    <div className="cd-room-day" aria-hidden="true">{mine.map((b,i)=>{
     const a=Math.max(DAY_START,minutes(b.start)),z=Math.min(DAY_END,minutes(b.end));
     return z>a?<i key={i} data-past={b.end<=now||undefined} style={{left:`${(a-DAY_START)/(DAY_END-DAY_START)*100}%`,width:`${(z-a)/(DAY_END-DAY_START)*100}%`}}/>:null;})}
     {nowClock&&minutes(now)>DAY_START&&minutes(now)<DAY_END&&<b style={{left:`${(minutes(now)-DAY_START)/(DAY_END-DAY_START)*100}%`}}/>}
    </div>
   </div>;})}
  </div>
  <div className="cd-rooms-reserve"><RoomsQr/><p>Scan to reserve a free room in lvz.app</p></div>
 </>;
}
function RoomsBoard({slide,rooms,nowClock,preview}:{slide:DisplaySlide;rooms?:DisplayRooms|null;nowClock?:string;preview:boolean}){
 const date=rooms?dateParts(rooms.date):null;
 // Finished bookings drop off so the board shows what is happening now and next.
 const open=rooms?rooms.bookings.filter(b=>!nowClock||b.end>nowClock):[];
 const shown=open.slice(0,MAX_ROOM_ROWS),more=open.length-shown.length;
 let message:string|null=null;
 if(rooms===undefined)message=preview?'Today’s study-room bookings appear here on the TV: room and time only.':'Loading today’s room bookings…';
 else if(rooms===null)message='Room bookings are not available right now.';
 else if(!open.length)message=rooms.bookings.length?'No more study-room bookings today.':'No study rooms are booked today.';
 return <section className="cd-slide cd-kind-rooms" aria-label={slide.title}>
  <div className="cd-art" aria-hidden="true"><i/><i/><i/></div>
  <div className="cd-copy cd-rooms-copy">
   <p className="cd-eyebrow">{date?`${date.weekday}, ${date.month} ${date.day}`:eyebrows.rooms}</p>
   <h1>{slide.title}</h1>
   {slide.body&&<p className="cd-body">{slide.body}</p>}
   {rooms&&rooms.rooms&&rooms.rooms.length>0&&rooms.rooms.length<=8?<RoomCards rooms={rooms} nowClock={nowClock}/>
   :message?<p className="cd-rooms-empty">{message}</p>
   :<div className="cd-rooms" role="list">{shown.map((b,i)=>{
     const now=!!nowClock&&b.start<=nowClock&&nowClock<b.end;
     return <div className="cd-room-row" role="listitem" data-now={now||undefined} key={i}>
      <strong>{b.room}</strong><span>{clockLabel(b.start)} to {clockLabel(b.end)}</span>{now&&<em>In use now</em>}
     </div>;})}
    {more>0&&<p className="cd-rooms-more">and {more} more later today</p>}
   </div>}
  </div>
  {mark}
  {preview&&<span className="cd-preview-mark">Preview, not on the TV</span>}
 </section>;
}
function MediaSlide({slide,preview,mediaSrc,onMediaEnd,sound,onSoundBlocked}:{slide:DisplaySlide;preview:boolean;mediaSrc?:(name:string)=>string;onMediaEnd?:()=>void;sound?:boolean;onSoundBlocked?:()=>void}){
 const src=slide.media&&mediaSrc?mediaSrc(slide.media):null;
 const video=useRef<HTMLVideoElement>(null);
 const withSound=!!sound&&!preview;
 // Start with sound when allowed; if the browser blocks it, keep playing silently and say so.
 useEffect(()=>{
  const v=video.current;if(!v)return;
  v.muted=!withSound;
  v.play().catch(()=>{
   if(!v.muted){v.muted=true;onSoundBlocked?.();void v.play().catch(()=>{});}
  });
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[src,withSound]);
 const fit=slide.fit??'contain';
 return <section className={`cd-slide cd-kind-media cd-fit-${fit}`} aria-label={slide.title}>
  {src&&slide.kind==='image'&&fit==='contain'&&<img className="cd-media-blur" src={src} alt="" aria-hidden="true" decoding="async"/>}
  {src&&slide.kind==='image'&&<img className="cd-media" src={src} alt={slide.title} decoding="async"/>}
  {src&&slide.kind==='video'&&<video ref={video} className="cd-media" src={src} muted={!withSound} playsInline preload="auto"
   loop={preview} aria-label={slide.title} onEnded={onMediaEnd} onError={onMediaEnd}/>}
  {!src&&<p className="cd-rooms-empty cd-media-missing">{slide.kind==='video'?'Upload a video for this slide.':'Upload a picture for this slide.'}</p>}
  {slide.body&&<p className="cd-media-caption">{slide.body}</p>}
  {preview&&<span className="cd-preview-mark">Preview, not on the TV</span>}
 </section>;
}
/** How long the Mother's Love frame may take to load before the TV skips it (cd-f20). */
const FRAME_LOAD_MS=20000;
/** The real Mother's Love TV, loaded only during its turn so its song plays only then. */
function MothersLoveSlide({slide,preview,welcomeId,onFail}:{slide:DisplaySlide;preview:boolean;welcomeId?:string|null;onFail?:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null);
 const loaded=useRef(false);
 useEffect(()=>{
  if(preview)return;
  const timer=setTimeout(()=>{if(!loaded.current)onFail?.();},FRAME_LOAD_MS);
  return()=>clearTimeout(timer);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[preview]);
 // lvz.app's own TV is on this site, so the page can see a missing or empty renderer and skip it at once.
 const checkLoaded=()=>{
  loaded.current=true;
  try{
   const doc=frame.current?.contentDocument;
   if(doc&&(/^404\b/.test(doc.title)||!doc.body||doc.body.childElementCount===0))onFail?.();
  }catch{/* The old site is another origin; only the load timer applies to it. */}
 };
 if(preview)return <section className="cd-slide cd-fallback cd-kind-ml" aria-label={slide.title}>
  <div className="cd-copy"><p className="cd-eyebrow">{eyebrows['mothers-love']}</p><h1>{slide.title}</h1>
   <p className="cd-body">The live Mother's Love TV plays here on the TV, and comes on by itself when a new recognition is published.</p></div>
  <span className="cd-preview-mark">Preview, not on the TV</span>
 </section>;
 const src=MOTHERS_LOVE_TV+(welcomeId?'?welcome='+encodeURIComponent(welcomeId):'');
 return <section className="cd-slide cd-kind-ml" aria-label={slide.title}>
  <iframe ref={frame} className="cd-ml-frame" src={src} title={slide.title} allow="autoplay; fullscreen" referrerPolicy="no-referrer" onLoad={checkLoaded}/>
 </section>;
}
const time=(instant:string)=>clockLabel(churchLocal(instant).slice(11,16));
/** Announcements marked for the TV in the Announcements app: written once there, never retyped here (cd-d03 a). */
function NoticesSlide({slide,notices,preview}:{slide:DisplaySlide;notices?:DisplayNotices|null;preview:boolean}){
 const items=notices?.items??[];
 const shown=items.slice(0,items.length===1?1:3),more=items.length-shown.length;
 return <section className="cd-slide cd-kind-notices" aria-label={slide.title}>
  <div className="cd-art" aria-hidden="true"><i/><i/><i/></div>
  <div className="cd-copy cd-rooms-copy">
   <p className="cd-eyebrow">{eyebrows.notices}</p>
   <h1>{slide.title}</h1>
   {slide.body&&<p className="cd-body">{slide.body}</p>}
   {!items.length?<p className="cd-rooms-empty">{preview?'Announcements marked “Show on the church TV” appear here on the TV, pinned first. With none, the TV skips this slide.':'No announcements right now.'}</p>
   :<div className="cd-notices" role="list" data-single={items.length===1||undefined}>{shown.map(n=><div className="cd-notice" role="listitem" key={n.id}>
     <strong>{n.title}</strong>{n.body&&<span>{n.body}</span>}</div>)}
    {more>0&&<p className="cd-rooms-more">and {more} more in lvz.app</p>}</div>}
  </div>
  {mark}
  {preview&&<span className="cd-preview-mark">Preview, not on the TV</span>}
 </section>;
}
/** Today's services and the departments serving them. Never a member's name (cd-d01 a). */
function ServingSlide({slide,services,nowClock,preview}:{slide:DisplaySlide;services?:DisplayServices|null;nowClock?:string;preview:boolean}){
 const date=services?dateParts(services.date):null;
 // Services that have ended drop off (Las Vegas clock; a service ends on the day it starts).
 // Only services that start today; the list may also hold one just across midnight for the Mother's Love length.
 const left=(services?.services??[]).filter(v=>churchLocal(v.startsAt).slice(0,10)===services!.date
  &&(!nowClock||churchLocal(v.endsAt).slice(0,10)!==services!.date||churchLocal(v.endsAt).slice(11,16)>nowClock));
 return <section className="cd-slide cd-kind-serving" aria-label={slide.title}>
  <div className="cd-art" aria-hidden="true"><i/><i/><i/></div>
  <div className="cd-copy cd-rooms-copy">
   <p className="cd-eyebrow">{date?`${date.weekday}, ${date.month} ${date.day}`:eyebrows.serving}</p>
   <h1>{slide.title}</h1>
   {slide.body&&<p className="cd-body">{slide.body}</p>}
   {!left.length?<p className="cd-rooms-empty">{preview?'Today’s services and the departments serving appear here on the TV, without names. With no service left today, the TV skips this slide.':'No more services today.'}</p>
   :<div className="cd-rooms" role="list">{left.slice(0,4).map((v,i)=><div className="cd-room-row cd-serving-row" role="listitem" key={i}>
     <strong>{time(v.startsAt)}</strong><span>{v.name}{v.place!=='Main Sanctuary'?` · ${v.place}`:''}</span>
     <small>{v.departments.length?v.departments.join(' · '):'Serving departments to be announced'}</small></div>)}</div>}
  </div>
  {mark}
  {preview&&<span className="cd-preview-mark">Preview, not on the TV</span>}
 </section>;
}
export default function DisplayVisual({slide,preview=false,mediaSrc,rooms,nowClock,onMediaEnd,sound,onSoundBlocked,welcomeId,notices,services}:Props){
 if(!slide)return <section className="cd-slide cd-fallback"><div className="cd-art" aria-hidden="true"><i/><i/><i/></div><div className="cd-copy"><p className="cd-eyebrow">LV Zion</p><h1>Welcome.</h1><p className="cd-body">The display is taking a quiet moment.</p></div></section>;
 if(slide.kind==='image'||slide.kind==='video')return <MediaSlide slide={slide} preview={preview} mediaSrc={mediaSrc} onMediaEnd={onMediaEnd} sound={sound} onSoundBlocked={onSoundBlocked}/>;
 if(slide.kind==='mothers-love')return <MothersLoveSlide slide={slide} preview={preview} welcomeId={welcomeId} onFail={onMediaEnd}/>;
 if(slide.kind==='notices')return <NoticesSlide slide={slide} notices={notices} preview={preview}/>;
 if(slide.kind==='serving')return <ServingSlide slide={slide} services={services} nowClock={nowClock} preview={preview}/>;
 if(slide.kind==='rooms')return <RoomsBoard slide={slide} rooms={rooms} nowClock={nowClock} preview={preview}/>;
 const date=dateParts(slide.date);
 return <section className={`cd-slide cd-style-${slide.style} cd-kind-${slide.kind}`} aria-label={slide.title}>
  <div className="cd-art" aria-hidden="true"><i/><i/><i/></div>
  {slide.kind==='schedule'&&date&&<aside className="cd-date-rail"><span>{date.weekday}</span><strong>{date.day}</strong><span>{date.month} {date.year}</span></aside>}
  <div className="cd-copy">
   <p className="cd-eyebrow">{eyebrows[slide.kind]}</p>
   <h1>{slide.title}</h1>
   {slide.kind==='schedule'&&slide.rows?.length?<div className="cd-rows">{slide.rows.map((r,i)=><div className="cd-row" key={i}><strong>{r.time}</strong><span>{r.label}</span></div>)}</div>:<p className="cd-body">{slide.body}</p>}
   {slide.kind==='event'&&<div className="cd-event-meta"><strong>{date?`${date.weekday}, ${date.month} ${date.day}`:slide.date}</strong><span>{slide.time}</span><span>{slide.location}</span></div>}
  </div>
  {mark}
  {preview&&<span className="cd-preview-mark">Preview, not on the TV</span>}
 </section>;
}
