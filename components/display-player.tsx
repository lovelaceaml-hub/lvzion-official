'use client';
import {useEffect,useEffectEvent,useRef,useState} from 'react';
import type{FormEvent}from'react';
import type{DisplayNotices,DisplayRooms,DisplayServices,DisplaySlide}from'../lib/continuous-display/live-contract';
import type{DisplaySnapshotR2}from'../lib/continuous-display/operations';
import {activeDisplaySlides,churchLocal,rotationView,slidePlayable,slideSeconds}from '../lib/continuous-display/live-contract';
import {parseDisplaySnapshotR2,overrideForDisplay,withinOperatingHours,type DisplayMotionMode}from '../lib/continuous-display/operations';
import DisplayVisual from './display-visual';
type Verified={packet:DisplaySnapshotR2;serverEpoch:number;verifiedAt:number};
function remainingLease(verified:Verified){
 return Date.parse(verified.packet.leaseUntil)-verified.serverEpoch-(performance.now()-verified.verifiedAt);
}
type ScreenMode='loading'|'unpaired'|'paired';
/** The release header must name the same new release on two checks in a row before the TV reloads. */
const RELEASE_CONFIRMATIONS=2;
const isPairingPage=()=>new URLSearchParams(window.location.search).get('pair')==='1';
export default function DisplayPlayer(){
 const [mode,setMode]=useState<ScreenMode>('loading');
 const [motionMode,setMotionMode]=useState<DisplayMotionMode>('standard');
 const [slide,setSlide]=useState<DisplaySlide|null>(null);
 // A new play count each time a slide comes on, so a video starts again even when it is the only slide.
 const [playCount,setPlayCount]=useState(0);
 const [rooms,setRooms]=useState<DisplayRooms|null>(null);
 const [notices,setNotices]=useState<DisplayNotices|null>(null);
 const [services,setServices]=useState<DisplayServices|null>(null);
 // Self reload after a release (cd-f19): the release this page started on, and a newer one seen since.
 const release=useRef<string|null>(null);
 const newRelease=useRef<{id:string;seen:number}|null>(null);
 const reloadDue=()=>!!newRelease.current&&newRelease.current.seen>=RELEASE_CONFIRMATIONS;
 const noteRelease=(id:string|null)=>{
  if(!id)return;
  if(release.current===null){release.current=id;return;}
  if(id===release.current){newRelease.current=null;return;}
  newRelease.current=newRelease.current?.id===id?{id,seen:newRelease.current.seen+1}:{id,seen:1};
 };
 const [nowClock,setNowClock]=useState('');
 const mediaEnded=useRef<string|null>(null);
 // Remember the newest publication time even if moderation removes that recognition from the feed.
 const mlSeenAt=useRef<number|undefined>(undefined);
 const mlJump=useRef<string|null>(null);
 // Completed loops of the playlist: take-turns groups move on to their next slides each loop.
 const loopCount=useRef(0);
 const [welcomeId,setWelcomeId]=useState<string|null>(null);
 const noteMothersLove=(packet:DisplaySnapshotR2)=>{
  if(!packet.mothersLove)return;
  const {latestId,latestAt}=packet.mothersLove;
  const publishedAt=latestAt===null?-Infinity:Date.parse(latestAt);
  const seenAt=mlSeenAt.current;
  if(seenAt===undefined||publishedAt>seenAt){
   mlSeenAt.current=publishedAt;
   if(seenAt!==undefined&&latestId)mlJump.current=latestId;
  }
 };
 const show=(next:DisplaySlide,welcome:string|null=null)=>{shown.current=next.id;shownAt.current=performance.now();mediaEnded.current=null;setWelcomeId(welcome);setPlayCount(n=>n+1);setSlide(next);};
 const [code,setCode]=useState('');const [pairing,setPairing]=useState(false);
 const [error,setError]=useState('');
 // Pairing is optional now: the form shows only at lvz.app/display?pair=1.
 const [pairMode,setPairMode]=useState(false);
 const [isFull,setIsFull]=useState(false);
 // Phones that cannot rotate on their own (iPhone) get the display turned sideways instead.
 const [rotated,setRotated]=useState(false);
 const [soundBlocked,setSoundBlocked]=useState(false);
 const portrait=()=>window.innerHeight>window.innerWidth;
 const [controls,setControls]=useState(true);
 const hideControls=useRef<ReturnType<typeof setTimeout>|null>(null);
 const wakeLock=useRef<WakeLockSentinel|null>(null);
 const requestingWakeLock=useRef(false);
 const showControls=()=>{setControls(true);if(hideControls.current)clearTimeout(hideControls.current);hideControls.current=setTimeout(()=>setControls(false),4000);};
 const keepAwake=async()=>{
  if(document.hidden||!navigator.wakeLock||requestingWakeLock.current||(wakeLock.current&&!wakeLock.current.released))return;
  requestingWakeLock.current=true;
  try{
   const lock=await navigator.wakeLock.request('screen');
   if(alive.current)wakeLock.current=lock;
   else await lock.release();
  }catch{
   // Screen wake locks are optional and can be denied by the device.
  }finally{requestingWakeLock.current=false;}
 };
 // Any tap counts as permission for sound, so later videos play with sound.
 const enableSound=()=>{
  if(!soundBlocked)return;
  setSoundBlocked(false);
  const v=document.querySelector<HTMLVideoElement>('.cd-screen video');
  if(v){v.muted=false;void v.play().catch(()=>{});}
 };
 const toggleFullscreen=async()=>{
  enableSound();
  const leaving=isFull||rotated||!!document.fullscreenElement;
  if(leaving){
   setRotated(false);
   try{(screen.orientation as ScreenOrientation&{unlock?:()=>void}).unlock?.();}catch{}
   try{if(document.fullscreenElement)await document.exitFullscreen();}catch{}
   setIsFull(false);return;
  }
  try{if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen({navigationUI:'hide'});}}catch{}
  // Turn phones and tablets to landscape; where that is not possible, rotate the display on screen.
  let locked=false;
  try{const o=screen.orientation as ScreenOrientation&{lock?:(o:string)=>Promise<void>};if(o?.lock){await o.lock('landscape');locked=true;}}catch{}
  // Some devices accept the request but stay upright; check, and rotate the display on screen if so.
  if(locked)await new Promise(r=>setTimeout(r,700));
  if(portrait())setRotated(true);
  setIsFull(true);
  void keepAwake();
 };
 const onFullscreenKey=useEffectEvent((event:KeyboardEvent)=>{
  if(event.key.toLowerCase()!=='f'||event.repeat||event.altKey||event.ctrlKey||event.metaKey||
     (event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable]')))return;
  event.preventDefault();
  void toggleFullscreen();
 });
 const current=useRef<Verified|null>(null),pending=useRef<Verified|null>(null);
 const shown=useRef<string|null>(null),shownAt=useRef(0);
 const alive=useRef(false);
 const overrideActive=useRef(false);
 // A featured slide whose frame failed to load: skipped for the rest of that emphasis (cd-f20).
 const failedFeature=useRef<string|null>(null);
 const requestSequence=useRef(0);
 const inFlight=useRef<AbortController|null>(null);
 // Show the neutral welcome and forget which slide or temporary notice was on screen.
 const blank=()=>{shown.current=null;overrideActive.current=false;setSlide(null);};
 const apply=(verified:Verified)=>{
  setMotionMode(verified.packet.motionMode);setRooms(verified.packet.rooms);setNotices(verified.packet.notices??null);setServices(verified.packet.services??null);noteMothersLove(verified.packet);
  current.current=verified;pending.current=null;shown.current=null;shownAt.current=performance.now();
  overrideActive.current=false;setMode('paired');setSlide(null);
 };
 const refresh=async()=>{
  if(!alive.current)return;
  const sequence=++requestSequence.current;
  // Count fetch and optional feed time against the lease, including while the response is in transit.
  const requestedAt=performance.now();
  inFlight.current?.abort();
  const controller=new AbortController();inFlight.current=controller;
  const timeout=setTimeout(()=>controller.abort(),7000);
  try{
   const r=await fetch(isPairingPage()?'/api/display/device?pair=1':'/api/display/device',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
   if(!alive.current||sequence!==requestSequence.current)return;
   if(!r.ok)throw Error('Unavailable');
   noteRelease(r.headers.get('X-LVZ-Release'));
   const raw:unknown=await r.json();
   if(!alive.current||sequence!==requestSequence.current)return;
   if(!raw||typeof raw!=='object'||!('paired' in raw)||raw.paired!==true){
    current.current=null;pending.current=null;blank();setMode('unpaired');return;
   }
   const packet=parseDisplaySnapshotR2(raw);
   const checked={packet,serverEpoch:Date.parse(packet.serverTime),verifiedAt:requestedAt};
   if(!current.current||packet.screen!==current.current.packet.screen||packet.version===0)apply(checked);
   else if(packet.version!==current.current.packet.version){
    // An active publication normally changes at the next slide boundary.
    if(!shown.current||!packet.slides.length||packet.overrideSlideId)apply(checked);
    else pending.current=checked;
   }else {pending.current=null;current.current=checked;setMotionMode(checked.packet.motionMode);setRooms(checked.packet.rooms);setNotices(checked.packet.notices??null);setServices(checked.packet.services??null);noteMothersLove(checked.packet);}
   setMode('paired');setError('');
  }catch{
   if(!alive.current||sequence!==requestSequence.current)return;
   // A verified published copy can remain for at most the prior short server lease.
   if(!current.current){setSlide(null);setMode('loading');}
  }finally{
   clearTimeout(timeout);
   if(inFlight.current===controller)inFlight.current=null;
  }
 };
 useEffect(()=>{
  alive.current=true;
  setPairMode(isPairingPage());
  showControls();void keepAwake();
  const onFull=()=>{if(!document.fullscreenElement){setIsFull(false);setRotated(false);}else setIsFull(true);};
  // A phone turned to landscape by hand no longer needs the on-screen rotation.
  const onResize=()=>{if(!portrait())setRotated(false);};
  window.addEventListener('resize',onResize);
  const onKey=(event:KeyboardEvent)=>onFullscreenKey(event);
  document.addEventListener('fullscreenchange',onFull);document.addEventListener('keydown',onKey);
  void refresh();
  const poll=setInterval(()=>{if(alive.current)void refresh();},12000);
  const advance=setInterval(()=>{
   const v=current.current;
   // A new release reloads the page when nothing is on screen, or at the next slide change below.
   if(reloadDue()&&(!v||!shown.current)){window.location.reload();return;}
   if(!v)return;
   const now=v.serverEpoch+(performance.now()-v.verifiedAt);
   if(pending.current&&remainingLease(pending.current)<=0)pending.current=null;
   const clock=churchLocal(new Date(now).toISOString()).slice(11,16);setNowClock(c=>c===clock?c:clock);
   if(remainingLease(v)<=0){
    if(pending.current)apply(pending.current);
    else {current.current=null;blank();}
    return;
   }
   // Operating periods and per-slide expiry are evaluated from the verified server clock.
   if(!withinOperatingHours(v.packet.operatingHours,now)){blank();return;}
   const allItems=activeDisplaySlides(v.packet.slides,now).filter(s=>slidePlayable(s,v.packet,now));
   if(!allItems.length){blank();return;}
   let items=rotationView(allItems,loopCount.current);
   // A featured Announcements or Serving today slide with nothing to show is skipped too.
   const featured=overrideForDisplay(v.packet,now);
   if(overrideActive.current&&featured&&shown.current===featured.id&&mediaEnded.current===featured.id)failedFeature.current=featured.id+'@'+v.packet.overrideUntil;
   const forced=featured&&slidePlayable(featured,v.packet,now)&&failedFeature.current!==featured.id+'@'+v.packet.overrideUntil?featured:null;
   if(forced){
    if(!overrideActive.current||shown.current!==forced.id){
     show(forced);
    }
    overrideActive.current=true;return;
   }
   if(overrideActive.current){overrideActive.current=false;if(!shown.current||mediaEnded.current!==shown.current)shown.current=null;}
   // A new Mother's Love recognition: show the Mother's Love turn now, whatever is on screen, with its arrival.
   if(mlJump.current){
    const ml=allItems.find(s=>s.kind==='mothers-love');
    const welcome=mlJump.current;mlJump.current=null;
    if(ml){show(ml,welcome);return;}
   }
   const index=shown.current===null?-1:items.findIndex(s=>s.id===shown.current);
   const existing=index>=0?items[index]:null;
   const duration=existing?slideSeconds(existing,v.packet.services,now)*1000:0;
   // A video moves on when it finishes, or at its set time if that comes first. A framed slide that fails to
   // load reports the same way, so the TV skips it instead of showing a blank frame (cd-f20).
   const finished=!!existing&&mediaEnded.current===existing.id;
   if(!existing||finished||performance.now()-shownAt.current>=duration){
    if(reloadDue()){window.location.reload();return;}
    if(pending.current){apply(pending.current);return;}
    let next=items[index<0?0:(index+1)%items.length];
    // Wrapping round to the start: take-turns groups move on to their next slides.
    if(index>=0&&index+1>=items.length){loopCount.current++;items=rotationView(allItems,loopCount.current);next=items[0];}
    show(next);
   }
  },250);
  const onVisibility=()=>{if(!document.hidden){void keepAwake();void refresh();}};
  const onOnline=()=>{void refresh();};
  window.addEventListener('online',onOnline);document.addEventListener('visibilitychange',onVisibility);
  return()=>{alive.current=false;requestSequence.current++;inFlight.current?.abort();
   clearInterval(poll);clearInterval(advance);window.removeEventListener('online',onOnline);
   document.removeEventListener('visibilitychange',onVisibility);
   document.removeEventListener('fullscreenchange',onFull);window.removeEventListener('resize',onResize);document.removeEventListener('keydown',onKey);
   if(hideControls.current)clearTimeout(hideControls.current);
   void wakeLock.current?.release().catch(()=>{});wakeLock.current=null;
   current.current=null;pending.current=null;overrideActive.current=false;};
 // The player intentionally creates one polling coordinator for its lifetime.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 async function pair(e:FormEvent){
  e.preventDefault();if(pairing)return;setPairing(true);setError('');
  try{
   const response=await fetch('/api/display/device',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({code})});
   if(!response.ok)throw Error('Invalid or expired code. Generate a new code in Display Management.');
   setCode('');await refresh();
  }catch(e){setError(e instanceof Error?e.message:'Pairing unavailable.');}
  finally{setPairing(false);}
 }
 return <main className={'cd-screen'+(rotated?' cd-rotated':'')} aria-label="LV Zion Official Continuous Church Display" data-controls={controls||undefined}
  onPointerMove={showControls} onPointerDown={()=>{showControls();enableSound();}} onKeyDown={enableSound} onDoubleClick={()=>void toggleFullscreen()}>
  <div className={'cd-stage cd-motion-'+motionMode}>
   {mode==='unpaired'&&pairMode?<section className="cd-device-pair">
    <p className="cd-mark">LV<span>Zion</span></p>
    <h1>Pair this display</h1>
    <p>In Church Display on your phone or computer, open Screens and create a one-time code.</p>
    <form onSubmit={pair} aria-busy={pairing}><label htmlFor="cd-code" className="ui-visually-hidden">Pairing code</label>
     <input id="cd-code" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={18} placeholder="XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} aria-label="Pairing code" aria-invalid={!!error} aria-describedby={error?'cd-pair-error':undefined}/>
     <button disabled={pairing||code.replace(/[–\s-]/g,'').length!==12}>{pairing?'Pairing…':'Connect'}</button>
    </form>
    {error&&<p id="cd-pair-error" role="alert" className="cd-pair-error">{error}</p>}
   </section>:<DisplayVisual key={(slide?.id??'welcome')+(slide?.kind==='video'||slide?.kind==='mothers-love'?':'+playCount:'')} slide={slide} rooms={rooms} notices={notices} services={services} nowClock={nowClock} welcomeId={welcomeId} sound onSoundBlocked={()=>setSoundBlocked(true)}
     mediaSrc={name=>'/api/display/media/'+encodeURIComponent(name)}
     onMediaEnd={()=>{if(slide)mediaEnded.current=slide.id;}}/>}
  </div>
  {!(mode==='unpaired'&&pairMode)&&<button type="button" className="cd-fullscreen" onClick={()=>void toggleFullscreen()}
   aria-label={isFull?'Exit full screen':'Full screen'} data-hidden={!controls||undefined}>{isFull?'Exit full screen':'Full screen'}</button>}
  {soundBlocked&&<button type="button" className="cd-sound" onClick={enableSound}>Tap for sound</button>}
 </main>;
}
