'use client';
/**
 * Church Display management, on the December 2026 look (styles/lvz-tokens.css and lvz-ui.css): small grey section
 * labels, plain rows and the shared frame's header and tabs.
 * Content: slide choices, a TV preview and the slide's fields. Playlist: the order on the TV.
 * Publish: the TV preview above versions, approval and the published playlist. Screens: TVs, pairing and settings.
 * The TV itself (/display) keeps its own look and is not styled here.
 */
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {FrameControls} from './app-frame';
import {ArrowDown,ArrowUp,Check,Clock3,FileText,Monitor,Plus,X} from './home-icons';
import {DisplayMediaPicker} from './display-media-picker';
import {EmptyState,Glass,PageHeading,SectionHeader,Tag,Tray} from './ui-kit';
import {useSwipeTabs} from '../lib/use-swipe-tabs';
import DisplayVisual from './display-visual';
import type{ChurchOffset,DisplayFit,DisplayKind,DisplaySlide,DisplayStyle}from'../lib/continuous-display/live-contract';
import {DISPLAY_DURATION,KIND_LABELS,ROTATE_PER_LOOP,MAX_DISPLAY_SLIDES,churchDateTime,churchLocal,churchTimeToUtc,isTextKind,offsetForChurchTime,parseDisplaySlides}from'../lib/continuous-display/live-contract';
import type {DisplayScreenR2} from '../lib/continuous-display/operations';
import {DisplayClockPicker,DisplayPicker,DisplayMotionEditor,KindIcon,OperatingHoursEditor,PublicationControls,NewScreenEditor,SlideEligibilityEditor} from './display-operations-controls';
const tabs=['content','playlist','publish','screens'] as const;
type Tab=typeof tabs[number];
type Tone='info'|'success'|'warning'|'danger';
const styles:DisplayStyle[]=['editorial','schedule','event','campaign'];
const kinds:DisplayKind[]=['announcement','schedule','event','campaign','image','video','rooms','mothers-love','notices','serving'];
const capital=(s:string)=>s.slice(0,1).toUpperCase()+s.slice(1);
const two=(n:number)=>String(n).padStart(2,'0');
const defaultWall=(days=0)=>churchLocal(new Date(Date.now()+days*86400000).toISOString());
const churchDay=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric'});
/** When a slide stops by itself. Videos, images and events name it when nothing will stop them. */
export function slideEnd(s:Pick<DisplaySlide,'kind'|'endsAt'>,now=Date.now()){
 if(s.endsAt)return (Date.parse(s.endsAt)<=now?'ended ':'until ')+churchDay.format(new Date(s.endsAt));
 return s.kind==='video'||s.kind==='image'||s.kind==='event'?'no end date':'';
}
/** A TV that checked in within this window counts as online. */
const ONLINE_MS=45000;
const SCREEN_REFRESH_MS=12000;
const headings:Record<Tab,string>={
 content:'Edit slides',
 playlist:'Playlist',
 publish:'Review and publish',
 screens:'Your displays'
};
const notices:Record<string,string>={
 save:'Draft saved. Approve it before publishing.',
 approve:'Draft approved. It’s ready to publish.',
 publish:'Playlist published. Paired TVs update between slides.',
 motion:'Motion saved. Paired TVs update on their next check.',
 hours:'Operating hours saved. The screen will show a neutral state outside these hours.',
 restore:'A previously approved publication was restored as a new version.',
 override:'Temporary emphasis started for an already approved slide.',
 clearOverride:'Temporary emphasis ended.',
 revoke:'Device access revoked.'
};
/** Labeled section for a group of related fields or actions. */
function ManagerSection({id,icon,title,hint,children,className}:{id:string;icon:ReactNode;title:ReactNode;hint?:ReactNode;children:ReactNode;className?:string}){
 return <section className={'cd-card'+(className?' '+className:'')} aria-labelledby={id}>
  <div className="cd-card-head"><span className="cd-line-icon" aria-hidden="true">{icon}</span><div><h2 id={id}>{title}</h2>{hint?<p className="ui-hint">{hint}</p>:null}</div></div>
  {children}
 </section>;
}
const defaultTitles:Partial<Record<DisplayKind,string>>={image:'New picture',video:'New video',rooms:'Study rooms today','mothers-love':"The Words of Mother's Love",notices:'This week at church',serving:'Serving today'};
const defaultSeconds:Partial<Record<DisplayKind,number>>={video:60,rooms:20,'mothers-love':120,notices:20,serving:15};
function newSlide(kind:DisplayKind):DisplaySlide{
 const date=churchLocal(new Date().toISOString()).slice(0,10);
 if(!isTextKind(kind))return{id:'slide-'+crypto.randomUUID().slice(0,12),kind,style:'editorial',title:defaultTitles[kind]!,duration:defaultSeconds[kind]??15};
 return{id:'slide-'+crypto.randomUUID().slice(0,12),kind,style:kind==='announcement'?'editorial':kind as DisplayStyle,
  title:'New '+kind,body:'Add approved details before publication.',duration:kind==='schedule'?20:15,
  ...(kind==='schedule'?{date,rows:[{time:'',label:''}]}:{}),
  ...(kind==='event'?{date,time:'',location:''}:{})};
}
/** Changing a slide's type keeps its id, title and dates and drops fields the new type does not use. */
function convertSlide(s:DisplaySlide,kind:DisplayKind):DisplaySlide{
 const fresh=newSlide(kind),limits=DISPLAY_DURATION[kind];
 const keep={id:s.id,title:s.title,...(s.startsAt&&s.endsAt?{startsAt:s.startsAt,endsAt:s.endsAt}:{})};
 const duration=Math.min(limits.max,Math.max(limits.min,s.duration));
 if(isTextKind(kind))return{...fresh,...keep,duration,body:s.body||fresh.body,
  ...(kind==='schedule'&&s.rows?{rows:s.rows,date:s.date||fresh.date}:{}),
  ...(kind==='event'?{date:s.date||fresh.date,time:s.time||'',location:s.location||''}:{})};
 return{...fresh,...keep,duration,...(s.body?{body:s.body}:{}),...(kind!=='rooms'&&s.kind===kind&&s.media?{media:s.media,fit:s.fit}:{})};
}
export default function DisplayManager(){
 const [screen,setScreen]=useState<DisplayScreenR2|null>(null);
 const [allScreens,setAllScreens]=useState<DisplayScreenR2[]>([]);
 const [loaded,setLoaded]=useState(false);
 const preferredScreen=useRef<string|null>(null);
 const [slides,setSlides]=useState<DisplaySlide[]>([]);
 const [tab,setTab]=useState<Tab>('content');
 const [selected,setSelected]=useState(0),[status,setStatusText]=useState('');
 const [tone,setTone]=useState<Tone>('info');
 const setStatus=(text:string,nextTone:Tone='danger')=>{setStatusText(text);setTone(nextTone);};
 const [loadFailed,setLoadFailed]=useState(false);
 const [checkedAt,setCheckedAt]=useState(0);
 const writing=useRef(false);
 const [busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
 const [startWall,setStartWall]=useState(defaultWall()),[endWall,setEndWall]=useState(defaultWall(7));
 const [startOffset,setStartOffset]=useState<ChurchOffset>(offsetForChurchTime(new Date().toISOString()));
 const [endOffset,setEndOffset]=useState<ChurchOffset>(offsetForChurchTime(new Date(Date.now()+7*86400000).toISOString()));
 const [pairing,setPairing]=useState<{code:string;expiresAt:number}|null>(null);
 const pairCode=pairing&&Date.now()<pairing.expiresAt?pairing.code:'';
 const codeGroups=pairCode.split('-');
 useEffect(()=>{
  if(!pairing?.code)return;
  const timer=window.setTimeout(()=>setPairing({...pairing,code:''}),Math.max(0,pairing.expiresAt-Date.now()));
  return()=>window.clearTimeout(timer);
 },[pairing]);
 const editing=useRef(false);
 const draftSource=useRef<{screenId:string;version:number}|null>(null);
 const read=useRef<AbortController|null>(null);
 const update=(fn:(items:DisplaySlide[])=>DisplaySlide[])=>{setSlides(before=>fn(before));setDirty(true);editing.current=true;};
 const change=(index:number,patch:Partial<DisplaySlide>)=>update(before=>before.map((slide,i)=>i===index?{...slide,...patch}:slide));
 const replace=(index:number,next:DisplaySlide)=>update(before=>before.map((slide,i)=>i===index?next:slide));
 const editWindow=<T,>(set:(value:T)=>void)=>(value:T)=>{set(value);editing.current=true;setDirty(true);};
 async function load(){
  read.current?.abort();
  const controller=new AbortController();
  read.current=controller;
  try{
   const response=await fetch('/api/display/manage',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
   if(!response.ok&&response.status!==401&&response.status!==403)throw Error('Display service unavailable.');
   const payload=response.ok?await response.json() as {screens?:DisplayScreenR2[]}:null;
   if(controller.signal.aborted)return false;
   if(response.ok&&!Array.isArray(payload?.screens))throw Error('Display state unavailable.');
   setLoadFailed(false);setCheckedAt(Date.now());
   const screens=payload?.screens??[];
   const next=screens.find(candidate=>candidate.id===preferredScreen.current)??screens[0];
   setAllScreens(screens);setScreen(next??null);
   if(!next){
    draftSource.current=null;preferredScreen.current=null;editing.current=false;
    setDirty(false);setSlides([]);setPairing(null);
    setStatus(response.ok?'':response.status===401?'Sign in to manage the church display.':'Display management is not available for this account.','warning');
    return false;
   }
   preferredScreen.current=next.id;
   const changedScreen=draftSource.current?.screenId!==next.id;
   if(changedScreen||(!editing.current&&draftSource.current?.version!==next.draftVersion)){
    if(changedScreen){setPairing(null);setSelected(0);}
    else setSelected(index=>Math.max(0,Math.min(index,(next.items?.length??0)-1)));
    draftSource.current={screenId:next.id,version:next.draftVersion};editing.current=false;
    setSlides(next.items||[]);setDirty(false);
    const start=next.startsAt||new Date().toISOString();
    const end=next.endsAt||new Date(Date.now()+7*86400000).toISOString();
    setStartWall(churchLocal(start));setEndWall(churchLocal(end));
    setStartOffset(offsetForChurchTime(start));setEndOffset(offsetForChurchTime(end));
   }
   return true;
  }catch{
   if(!controller.signal.aborted)setLoadFailed(true);
   return false;
  }
  finally{if(!controller.signal.aborted){read.current=null;setLoaded(true);}}
 }
 useEffect(()=>{
  const refresh=()=>{if(!writing.current&&!read.current)void load();};
  refresh();
  window.addEventListener('focus',refresh);
  window.addEventListener('online',refresh);
  return()=>{
   read.current?.abort();read.current=null;
   window.removeEventListener('focus',refresh);
   window.removeEventListener('online',refresh);
  };
 },[]);
 useEffect(()=>{
  if(tab!=='screens'||!screen)return;
  const refresh=()=>{if(!document.hidden&&!writing.current&&!read.current)void load();};
  refresh();
  const timer=window.setInterval(refresh,SCREEN_REFRESH_MS);
  return()=>window.clearInterval(timer);
 },[tab,screen?.id]);
 async function command(action:string,extra:Record<string,unknown>={}){
  if(!screen||writing.current||loadFailed)return;
  writing.current=true;read.current?.abort();read.current=null;setBusy(true);setStatus('');
  try{
   const r=await fetch('/api/display/manage',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(action==='createScreen'?{action,...extra}:{action,screenId:screen.id,...extra})});
   // A refusal can come back without a JSON body (for example when access ends mid-session): say what happened
   // instead of showing a parsing error (cd-f22).
   const data=await r.json().catch(()=>({})) as Record<string,unknown>;
   if(!r.ok)throw Error(typeof data.error==='string'?data.error:r.status===401?'Your sign-in has ended. Sign in again to manage the display.'
    :r.status===403?'You can no longer change this display. Ask the display owner for access.':'Display change was rejected.');
   let notice=notices[action]??'Device access revoked.';
   if(action==='pair'&&typeof data.code==='string'){
    const seconds=typeof data.expiresInSeconds==='number'?data.expiresInSeconds:300;
    setPairing({code:data.code,expiresAt:Date.now()+seconds*1000});notice='';
   }else if(action==='createScreen'&&typeof data.screenId==='string'){
    preferredScreen.current=data.screenId;setPairing(null);
    notice='A new disabled screen has been created. Configure and approve it before pairing.';
   }
   if(['save','approve','publish','createScreen'].includes(action)){editing.current=false;setDirty(false);}
   setStatus(notice,'success');
   await load();
  }catch(e){setStatus(e instanceof Error?e.message:'Could not complete the change.');}
  finally{writing.current=false;setBusy(false);}
 }
 async function save(){
  if(!screen||draftSource.current?.screenId!==screen.id)return;
  try{
   const content=parseDisplaySlides(slides);
   const startsAt=churchTimeToUtc(startWall,startOffset);
   const endsAt=churchTimeToUtc(endWall,endOffset);
   if(Date.parse(endsAt)<=Date.now()||Date.parse(endsAt)<=Date.parse(startsAt))throw Error('The publication end must be after its start and in the future.');
   for(const slide of content)if(slide.startsAt&&slide.endsAt&&
    (Date.parse(slide.startsAt)<Date.parse(startsAt)||Date.parse(slide.endsAt)>Date.parse(endsAt)))
    throw Error('A slide-specific window must stay within the overall approved publication window.');
   await command('save',{expectedVersion:draftSource.current.version,slides:content,startsAt,endsAt});
  }catch(e){setStatus(e instanceof Error?e.message:'Check the content before saving.');}
 }
 const unavailable=busy||loadFailed;
 const active=slides[selected]??null;
 const canPublish=!!screen&&!dirty&&screen.draftVersion>0&&screen.approvedVersion===screen.draftVersion;
 const swipe=useSwipeTabs(tabs,tab,setTab);
 const devices=screen?.devices??[];
 const paired=devices.filter(d=>!d.revoked);
 const online=(lastSeen:string|null)=>!!lastSeen&&checkedAt-Date.parse(lastSeen)<ONLINE_MS;
 const onlineCount=paired.filter(d=>online(d.lastSeen)).length;
 const loop=slides.reduce((sum,s)=>sum+(Number.isFinite(s.duration)?s.duration:0),0);
 const addSlide=(kind:DisplayKind='announcement')=>{update(a=>[...a,newSlide(kind)]);setSelected(slides.length);};
 const quickAdd:{kind:DisplayKind;label:string}[]=[{kind:'announcement',label:'Text'},{kind:'image',label:'Picture'},{kind:'video',label:'Video'},{kind:'rooms',label:'Study rooms'},{kind:'mothers-love',label:"Mother's Love"},{kind:'notices',label:'Announcements'},{kind:'serving',label:'Serving today'}];
 const updateRow=(index:number,s:DisplaySlide,row:number,patch:Partial<{time:string;label:string}>)=>
  change(index,{rows:(s.rows??[]).map((v,j)=>j===row?{...v,...patch}:v)});
 const fields=(index:number,s:DisplaySlide)=> <div className="cd-fields">
  <DisplayPicker label="Content type" value={s.kind} options={kinds.map(kind=>({value:kind,label:KIND_LABELS[kind]}))} onChange={value=>replace(index,convertSlide(s,value as DisplayKind))}/>
  {isTextKind(s.kind)&&<DisplayPicker label="Presentation style" value={s.style} options={styles.map(style=>({value:style,label:capital(style)}))} onChange={value=>change(index,{style:value as DisplayStyle})}/>}
  {(s.kind==='image'||s.kind==='video')&&screen&&<div className="cd-span"><DisplayMediaPicker key={screen.id+':'+s.kind+':'+s.id} slide={s} screenId={screen.id} busy={busy}
   onUploaded={(media,seconds)=>change(index,{media,...(seconds?{duration:Math.min(DISPLAY_DURATION[s.kind].max,Math.max(DISPLAY_DURATION[s.kind].min,seconds))}:{})})}
   onStatus={(text,nextTone)=>setStatus(text,nextTone)}/></div>}
  {(s.kind==='image'||s.kind==='video')&&<DisplayPicker label="Fit on screen" value={s.fit??'contain'} options={[
   {value:'contain',label:`Show the whole ${s.kind==='video'?'video':'picture'}`},
   {value:'cover',label:'Fill the screen (edges may be trimmed)'}
  ]} onChange={fit=>change(index,{fit:fit as DisplayFit})}/>}
  <label className="ui-field cd-span">{isTextKind(s.kind)?'Headline':s.kind==='rooms'?'Heading on the TV':'Name (for your list; read aloud by screen readers)'}<input className="ui-input" value={s.title} maxLength={74} onChange={e=>change(index,{title:e.target.value})}/></label>
  {isTextKind(s.kind)?<label className="ui-field cd-span">Supporting message<textarea className="ui-input" value={s.body??''} maxLength={160} rows={3} onChange={e=>change(index,{body:e.target.value})}/></label>
  :<label className="ui-field cd-span">{s.kind==='rooms'?'Note under the heading (optional)':'Caption on the TV (optional)'}<textarea className="ui-input" value={s.body??''} maxLength={160} rows={2} onChange={e=>change(index,{body:e.target.value.trim()?e.target.value:undefined})}/></label>}
  <label className="ui-field">Duration (seconds)<input className="ui-input" type="number" min={DISPLAY_DURATION[s.kind].min} max={DISPLAY_DURATION[s.kind].max} value={s.duration} onChange={e=>change(index,{duration:Number(e.target.value)})}/></label>
  {s.kind==='video'&&<p className="ui-hint cd-span">Video ends at this limit or when the file finishes.</p>}
  <label className="cd-check cd-span"><input type="checkbox" checked={s.rotate===true} onChange={e=>change(index,{rotate:e.target.checked?true:undefined})}/>
   Rotate with adjacent marked slides ({ROTATE_PER_LOOP} per loop)</label>
  {s.kind==='mothers-love'&&<label className="ui-field">Around services (seconds, optional)<input className="ui-input" type="number" min={DISPLAY_DURATION['mothers-love'].min} max={DISPLAY_DURATION['mothers-love'].max} value={s.serviceDuration??''} placeholder="Same as above"
   onChange={e=>change(index,{serviceDuration:e.target.value===''?undefined:Number(e.target.value)})}/></label>}
  {s.kind==='mothers-love'&&<p className="ui-hint cd-span">The song plays during this slide. The optional service duration applies from one hour before to one hour after a service. New recognitions jump to this slide. If it fails to load, playback continues.</p>}
  {s.kind==='notices'&&<p className="ui-hint cd-span">Shows notices marked “Show on the church TV”, pinned first. Group, unit and department notices stay private. The TV skips this slide when empty.</p>}
  {s.kind==='serving'&&<p className="ui-hint cd-span">Shows today’s services and the departments serving, without names. The TV skips this slide when no services remain.</p>}
  {s.kind==='rooms'&&<p className="ui-hint cd-span">Shows current and upcoming room times. Booker names stay private.</p>}
  {(s.kind==='schedule'||s.kind==='event')&&<label className="ui-field">Date<input className="ui-input" type="date" value={s.date||''} onChange={e=>change(index,{date:e.target.value})}/></label>}
  {s.kind==='event'&&<><label className="ui-field">Event time<input className="ui-input" value={s.time||''} maxLength={72} onChange={e=>change(index,{time:e.target.value})}/></label><label className="ui-field">Location<input className="ui-input" value={s.location||''} maxLength={72} onChange={e=>change(index,{location:e.target.value})}/></label></>}
  {s.kind==='schedule'&&<fieldset className="cd-span cd-fieldset"><legend>Activities, up to three</legend>{(s.rows??[]).map((r,i)=><div className="cd-row-fields" key={i}>
    <input className="ui-input" aria-label={`Time for activity ${i+1}`} value={r.time} placeholder="Time" maxLength={28} onChange={e=>updateRow(index,s,i,{time:e.target.value})}/>
    <input className="ui-input" aria-label={`Activity ${i+1}`} value={r.label} placeholder="Activity" maxLength={80} onChange={e=>updateRow(index,s,i,{label:e.target.value})}/>
    <button type="button" className="cd-icon-button" aria-label={`Remove activity ${i+1}`} onClick={()=>change(index,{rows:(s.rows??[]).filter((_,j)=>j!==i)})}><X/></button></div>)}
    {(s.rows?.length||0)<3&&<button type="button" className="ui-button ui-button-secondary cd-add-row" onClick={()=>change(index,{rows:[...(s.rows??[]),{time:'',label:''}]})}><Plus size={18}/>Add activity</button>}
   </fieldset>}
  <div className="cd-span"><SlideEligibilityEditor slide={s} overallStartsAt={screen?.startsAt||undefined} overallEndsAt={screen?.endsAt||undefined}
   onChange={patch=>change(index,patch)} onError={text=>setStatus(text)}/></div>
 </div>;
 const windowEditor=<ManagerSection id="cd-window-title" icon={<Clock3/>} title="When it shows" hint="Las Vegas time. Choose the matching clock on daylight saving changeover days.">
  <div className="cd-fields">
   <label className="ui-field">Starts<input className="ui-input" type="datetime-local" value={startWall} onChange={e=>editWindow(setStartWall)(e.target.value)}/></label>
   <DisplayClockPicker label="Start clock" value={startOffset} onChange={editWindow(setStartOffset)}/>
   <label className="ui-field">Ends<input className="ui-input" type="datetime-local" value={endWall} onChange={e=>editWindow(setEndWall)(e.target.value)}/></label>
   <DisplayClockPicker label="End clock" value={endOffset} onChange={editWindow(setEndOffset)}/>
  </div>
 </ManagerSection>;
 const preview=(slide:DisplaySlide|null,caption:string)=><aside className="cd-side" aria-label="TV preview">
  <figure className="cd-frame"><div className="cd-stage"><DisplayVisual slide={slide} preview mediaSrc={screen?name=>`/api/display/media/${encodeURIComponent(name)}?screen=${screen.id}`:undefined}/></div></figure>
  <p className="cd-frame-note"><strong>{caption}</strong> · Preview only</p>
 </aside>;
 const moveSlide=(from:number,to:number)=>{update(a=>{const copy=[...a];[copy[from],copy[to]]=[copy[to],copy[from]];return copy;});setSelected(to);};
 return <div className="ui-page cd-manage" data-dirty={dirty||undefined}>
  <FrameControls title="Church Display" left={{label:'Content',icon:'display',onClick:()=>setTab('content'),active:tab==='content'}} right={{label:'Screens',icon:'display',onClick:()=>setTab('screens'),active:tab==='screens'}} more={[{label:'Playlist',icon:'calendar',onClick:()=>setTab('playlist')},{label:'Publish',icon:'display',onClick:()=>setTab('publish')}]}/>
  <main className="ui-main">
   <PageHeading eyebrow={allScreens.length===1?screen?.label:undefined} title={screen?headings[tab]:'Church Display'}/>
   {allScreens.length>1&&<div className="cd-context">
    <DisplayPicker label="Choose display" hideLabel disabled={busy} value={screen?.id??''} options={allScreens.map(candidate=>({value:candidate.id,label:candidate.label}))} onChange={value=>{
     if(value===screen?.id||(dirty&&!window.confirm('Discard unsaved slide changes before switching screens?')))return;
     preferredScreen.current=value;editing.current=false;setDirty(false);setPairing(null);setStatus('');void load();
    }}/>
   </div>}
   {screen&&<nav className="ui-tabs" aria-label="Church Display sections">{tabs.map(t=><button key={t} type="button" className="ui-tab" aria-current={tab===t?'page':undefined} onClick={()=>setTab(t)}>{capital(t)}</button>)}</nav>}
   {status&&screen&&<p className="ui-notice" data-tone={tone} role="status">{status}</p>}
   {screen&&loadFailed&&<div className="ui-notice cd-stale" data-tone="warning">
    <span role="status">Couldn’t refresh. Showing the last loaded display state.</span>
    <button type="button" className="ui-button ui-button-secondary" onClick={()=>void load()}>Refresh status</button>
   </div>}
   {!loaded?<Glass className="cd-state"><EmptyState icon={<Monitor/>} title="Loading displays…" role="status"/></Glass>
   :!screen&&loadFailed?<Glass className="cd-state"><EmptyState icon={<Monitor/>} title="Couldn’t load displays" role="status"
    action={<button type="button" className="ui-button ui-button-secondary" onClick={()=>{setLoaded(false);void load();}}>Try again</button>}>Check your connection and try again.</EmptyState></Glass>
   :!screen?<Glass className="cd-state"><EmptyState icon={<Monitor/>} title={status||'No displays assigned'}>{!status&&'Ask the display owner for access.'}</EmptyState></Glass>
   :<div className="cd-layout" data-tab={tab} {...swipe}>
   {tab==='content'&&<>
    <section className="cd-area-strip" aria-labelledby="cd-slides-title">
     <SectionHeader id="cd-slides-title" title="Slides" note={`${slides.length} of ${MAX_DISPLAY_SLIDES}`}/>
     {slides.length===0?<p className="ui-hint cd-lead-hint">No draft slides yet.</p>
     :<ol className="cd-strip" data-no-swipe>{slides.map((s,i)=><li key={s.id}><button type="button" className="cd-slide-choice" aria-pressed={selected===i} onClick={()=>setSelected(i)}>
       <KindIcon kind={s.kind} size={18}/><span className="ui-row-body"><strong>{s.title||'Untitled'}</strong><small>{KIND_LABELS[s.kind]} · {s.duration}s{s.rotate?' · takes turns':''}{slideEnd(s)&&' · '+slideEnd(s)}</small></span>
     </button></li>)}</ol>}
     <div className="cd-add-row-buttons" data-no-swipe role="group" aria-label="Add a slide">{quickAdd.map(q=><button key={q.kind} type="button" className="cd-add-choice"
      disabled={busy||slides.length>=MAX_DISPLAY_SLIDES} onClick={()=>addSlide(q.kind)}><Plus size={18}/>{slides.length?'Add '+q.label.toLowerCase():q.label}</button>)}</div>
    </section>
    {preview(active,active?`Draft slide ${selected+1}`:'Empty draft')}
    <div className="cd-area-main">
     {active&&<section className="cd-card cd-editor" aria-labelledby="cd-editor-title"><div className="cd-card-head"><span className="cd-line-icon" aria-hidden="true"><KindIcon kind={active.kind} size={18}/></span><div><h2 id="cd-editor-title">Slide {selected+1}</h2></div>
      <button type="button" className="ui-button ui-button-quiet cd-danger-text" onClick={()=>{update(a=>a.filter((_,i)=>i!==selected));setSelected(Math.max(0,selected-1));}}>Remove slide</button></div>
      {fields(selected,active)}</section>}
     {windowEditor}
     <Tray className="cd-tray" eyebrow={`Draft v${screen.draftVersion}`} summary={dirty?'Unsaved changes':'All saved'}>
      <button type="button" className="ui-button" disabled={unavailable||!dirty} onClick={save}>{busy?'Saving…':'Save draft'}</button>
     </Tray>
    </div>
   </>}
   {tab==='playlist'&&<div className="cd-area-main cd-narrow">
    <SectionHeader id="cd-order-title" title="Draft playback order" note={slides.length?`${slides.length} of ${MAX_DISPLAY_SLIDES} · ${loop}s loop`:undefined}/>
    {slides.length===0?<Glass className="cd-state" as="div"><EmptyState icon={<FileText/>} title="No slides yet"
     action={<button type="button" className="ui-button ui-button-secondary" onClick={()=>setTab('content')}>Go to Content</button>}/></Glass>
    :<ol className="ui-list" aria-labelledby="cd-order-title">{slides.map((s,i)=><li className="ui-row cd-order" key={s.id}>
     <span className="cd-line-icon" aria-hidden="true"><KindIcon kind={s.kind} size={18}/></span>
     <span className="ui-row-body"><strong>{s.title}</strong><small>{two(i+1)} · {s.duration}s · {isTextKind(s.kind)?capital(s.style):KIND_LABELS[s.kind]}{slideEnd(s)&&' · '+slideEnd(s)}</small></span>
     <span className="cd-move">
      <button type="button" className="cd-icon-button" aria-label={`Move ${s.title} earlier`} disabled={i===0} onClick={()=>moveSlide(i,i-1)}><ArrowUp size={20}/></button>
      <button type="button" className="cd-icon-button" aria-label={`Move ${s.title} later`} disabled={i===slides.length-1} onClick={()=>moveSlide(i,i+1)}><ArrowDown size={20}/></button>
     </span>
    </li>)}</ol>}
    <Tray className="cd-tray" eyebrow="Playlist" summary={dirty?'Unsaved order':`${slides.length} slide${slides.length===1?'':'s'} · v${screen.draftVersion}`}>
     <button type="button" className="ui-button" disabled={unavailable||!dirty} onClick={save}>Save playlist draft</button>
    </Tray>
   </div>}
   {tab==='publish'&&<>
    {preview(slides[0]??null,'First draft slide')}
    <div className="cd-area-main">
     <dl className="cd-versions" aria-label="Versions">
      <div><dt>Draft</dt><dd>v{screen.draftVersion}</dd></div>
      <div><dt>Approved</dt><dd>{screen.approvedVersion===null?'None':'v'+screen.approvedVersion}</dd></div>
      <div><dt>Published</dt><dd>{screen.publishedVersion?'v'+screen.publishedVersion:'None'}</dd></div>
     </dl>
     {dirty&&<p className="ui-notice" data-tone="warning">You have unsaved changes. Save, then approve the new revision before publishing.</p>}
     {windowEditor}
     <ManagerSection id="cd-review-title" icon={<Check/>} title="Approve, then publish" hint="TV publication requires approval here, even for content approved in another app.">
      <div className="cd-actions">
       <button type="button" className="ui-button ui-button-secondary" disabled={unavailable||dirty||screen.draftVersion<1||screen.approvedVersion===screen.draftVersion} onClick={()=>command('approve',{expectedVersion:screen.draftVersion})}>Approve exact revision</button>
       <button type="button" className="ui-button" disabled={unavailable||!canPublish} onClick={()=>command('publish',{expectedVersion:screen.draftVersion})}>Publish approved playlist</button>
      </div>
     </ManagerSection>
     <PublicationControls key={screen.id} screen={screen} busy={unavailable} command={command} draftDirty={dirty}/>
    </div>
   </>}
   {tab==='screens'&&<div className="cd-area-main cd-narrow">
    <div className="cd-group">
     <SectionHeader id="cd-devices-title" title="Paired TVs" note={paired.length?`${paired.length} paired${loadFailed?'':` · ${onlineCount} online`}`:undefined}/>
     <p className="ui-hint cd-lead-hint">{screen.publishedVersion?`Published v${screen.publishedVersion}`:'Nothing published'}{!screen.enabled&&' · Paired playback disabled'}</p>
     {devices.length>0&&<ul className="ui-list" aria-labelledby="cd-devices-title">
     {devices.map((d,i)=>{const live=!d.revoked&&online(d.lastSeen);
      return <li className="ui-row cd-device" key={d.id}><span className="cd-line-icon" aria-hidden="true"><Monitor size={18}/></span>
       <span className="ui-row-body"><strong>TV {i+1}</strong><small>Last seen: {d.lastSeen?churchDateTime(d.lastSeen):'Not yet checked in'}</small>
        {!d.revoked&&<button type="button" className="cd-text-button cd-danger-text" aria-label={`Revoke TV ${i+1}`} disabled={unavailable} onClick={()=>{if(window.confirm('Revoke this screen immediately when it next checks in?'))void command('revoke',{deviceId:d.id});}}>Revoke</button>}</span>
       <Tag tone={d.revoked?'danger':!loadFailed&&live?'success':undefined}>{d.revoked?'Revoked':loadFailed?'Unknown':live?'Online':'Offline'}</Tag></li>;})}
    </ul>}
    </div>
    <section className="cd-pair-card" aria-labelledby="cd-pair-title">
     <h2 id="cd-pair-title" className="ui-eyebrow">{pairCode?'One-time pairing code':'Pair a TV'}</h2>
     <div className="cd-pair-code" aria-live="polite">{pairCode?<><strong>{codeGroups.map((group,index)=><span key={index}>{group}{index<codeGroups.length-1?'-':''}</span>)}</strong><p>Enter this at lvz.app/display?pair=1 within five minutes.</p></>
      :<p>{pairing?'Pairing code expired. Create a new code.':<>Open <strong>lvz.app/display?pair=1</strong> on the TV to connect it to this display.</>}</p>}</div>
     <button type="button" className="ui-button ui-button-block" disabled={unavailable} onClick={()=>command('pair')}>Create one-time pairing code</button>
    </section>
    <details className="cd-disclosure">
     <summary><span className="cd-disclosure-title">Playback help</span></summary>
     <div className="cd-disclosure-body"><p className="ui-hint">The main playlist plays at lvz.app/display without pairing. Tap Full screen on the TV, and tap once for video sound. The welcome screen appears if the connection drops or the playlist expires.</p></div>
    </details>
    <SectionHeader title="Display settings"/>
    <DisplayMotionEditor key={'motion-'+screen.id} screen={screen} busy={unavailable} command={command}/>
    <OperatingHoursEditor key={screen.id} screen={screen} busy={unavailable} command={command}/>
    <NewScreenEditor busy={unavailable} command={command}/>
   </div>}
   </div>}
  </main>
 </div>;
}
