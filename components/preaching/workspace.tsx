'use client';
/**
 * Preaching (one app plan, Preaching tab): its own module, lifted out of Groups & Gospel Planning.
 * Tabs, icons only in the shared dock: Preaching (your sessions and availability), Schedule (your group's
 * published sessions by day; leaders review), Places, and More (Manage for managers).
 * From 640px a list keeps the open session beside it (iPhone Duo two pane rule). Notes: docs/preaching/README.md.
 */
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {FrameControls} from '../app-frame';
import {CalendarDays,Heart,MapPin,Plus} from '../home-icons';
import {EmptyState,PageHeading,Tag} from '../ui-kit';
import {PREACHING_CHANGED,clockLabel,vegasTime24,dayLabel,isCommandReceipt,mondayOf,nextAction,rangeLabel,sessionDay,timeRange,vegasDay,addDays,type Action,type PlaceRequest,type Session,type Workspace} from '../../lib/preaching/contract';
import {signInTo} from '../../lib/sign-in-return';
import {Empty,Section,Sheet,WeekBar,newRequestId,useWide,type Notice,type Send} from './shared';
import {SessionDetail,SessionRow,type Open} from './session';
import {AvailabilityForm,DeclineForm,PlaceForm,PlanForm,RejectForm,RequestForm,ResultForm,kindLabel,type PlanStart} from './forms';
import {suggestTeams,type SuggestResult} from '../../lib/preaching/suggest';
import './preaching.css';

type Tab='preaching'|'schedule'|'places'|'manage';
type SheetState={kind:'plan';initial?:PlanStart}|{kind:'availability';memberId?:string}|{kind:'session';id:string}|{kind:'change'|'place'|'result'|'reject';session:Session}|{kind:'place-form';placeId?:string}|{kind:'request'}|{kind:'add-request'|'decline';request:PlaceRequest}|null;
const saved:Partial<Record<Action,string>>={
 'availability.save':'Availability saved.','session.create':'Planned. Partners are asked to confirm.','session.revise':'Change saved. Everyone confirms the new version.',
 'session.publish':'Published. Partners are asked to confirm.','session.respond':'Your answer is saved.','session.cancel':'Session cancelled. Its history is kept.',
 'session.review':'Marked as reviewed.','session.reject':'Not approved. The partners see your reason.','report.save':'Shared result saved.',
 'place.add':'Place added.','place.edit':'Place saved.','place.retire':'Place removed from the list.',
 'favorite.place':'Favorites saved.','favorite.region':'Favorites saved.','request.add':'Suggestion sent to the managers.',
 'request.withdraw':'Suggestion withdrawn.','request.decide':'Done. The member is told.','week.publish':'Published. Partners are asked to confirm.','day.check':'Thanks. Your partners can see your answer.','session.join':'You joined. It is on your week.'};

class LoadError extends Error{constructor(message:string,readonly status:number){super(message);}}

export default function PreachingWorkspace(){
 const [week,setWeek]=useState(''),[data,setData]=useState<Workspace|null>(null),[error,setError]=useState<LoadError|null>(null);
 const [tab,setTab]=useState<Tab>('preaching'),[busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice>(null);
 const [sheet,setSheet]=useState<SheetState>(null),[picked,setPicked]=useState<string|null>(null);
 const wide=useWide();
 // The clock moves on while the page stays open, so a session that starts or ends changes its actions by itself.
 const [tick,setTick]=useState(()=>Date.now()),received=useRef({server:0,client:0});
 useEffect(()=>{const t=setInterval(()=>setTick(Date.now()),30000);return()=>clearInterval(t);},[]);
 const sequence=useRef(0),pending=useRef<{fingerprint:string;requestId:string}|null>(null),submitting=useRef(false);

 const load=useCallback(async(target:string)=>{
  const id=++sequence.current;
  try{
   const response=await fetch('/api/preaching?week='+encodeURIComponent(target),{cache:'no-store'});
   const result=await response.json().catch(()=>null);
   if(id!==sequence.current)return;
   if(!response.ok){if(response.status===401||response.status===403)setData(null);setError(new LoadError(result?.error??'Preaching is unavailable.',response.status));return;}
   if(!result?.me||typeof result.week!=='string')throw new Error('Invalid workspace');
   received.current={server:Date.parse(result.now)||Date.now(),client:Date.now()};setTick(Date.now());
   setData(result as Workspace);setError(null);
  }catch{if(id===sequence.current)setError(new LoadError('Could not reach the server. Check your connection and try again.',0));}
 },[]);
 useEffect(()=>{setWeek(mondayOf(vegasDay()));},[]);
 useEffect(()=>{if(!week)return;void load(week);const refresh=()=>{void load(week);};window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[week,load]);
 useEffect(()=>{if(!notice||notice.tone!=='success')return;const t=setTimeout(()=>setNotice(null),5000);return()=>clearTimeout(t);},[notice]);

 const send:Send=useCallback(async(action,payload)=>{
  if(!data||submitting.current)return false;
  const fingerprint=JSON.stringify([data.me.id,action,payload]);
  if(pending.current?.fingerprint!==fingerprint)pending.current={fingerprint,requestId:newRequestId()};
  submitting.current=true;setBusy(true);setNotice(null);
  try{
   const response=await fetch('/api/preaching/command',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,requestId:pending.current.requestId,payload})});
   const result=await response.json().catch(()=>null);
   if(!response.ok){
    if(response.status>=400&&response.status<500)pending.current=null;
    setNotice({tone:response.status===409?'warning':'danger',text:result?.error??'This could not be saved.'});
    if([401,403,409].includes(response.status))await load(week);
    return false;
   }
   if(!isCommandReceipt(result))throw new Error('Missing receipt');
   pending.current=null;setNotice({tone:'success',text:saved[action]??'Saved.'});await load(week);window.dispatchEvent(new Event(PREACHING_CHANGED));return true;
  }catch{setNotice({tone:'danger',text:'The save could not be confirmed. Retry the unchanged form or refresh to check.'});return false;}
  finally{submitting.current=false;setBusy(false);}
 },[data,load,week]);

 const tabs:Tab[]=data?.me.manager?['preaching','schedule','places','manage']:['preaching','schedule','places'];
 const current=tabs.includes(tab)?tab:'preaching';
 const go=useCallback((t:Tab)=>{setTab(t);setPicked(null);},[]);
 const controls=useMemo(()=>({title:'Preaching',module:'preaching',
  home:{label:'Preaching',icon:'clipboard' as const,onClick:()=>go('preaching'),active:current==='preaching'},
  left:{label:'Schedule',icon:'calendar' as const,onClick:()=>go('schedule'),active:current==='schedule'},
  right:{label:'Places',icon:'room' as const,onClick:()=>go('places'),active:current==='places'},
  more:[...(data?.me.manager?[{label:'Manage places',icon:'more' as const,onClick:()=>go('manage'),active:current==='manage'}]:[]),
   {label:'Our Group',icon:'people' as const,href:'/modules/group-goals?section=plan'}],
  moreActive:current==='manage'}),[current,data?.me.manager,go]);

 // A sheep item opens its session (/modules/preaching?session=<id>) once the data is here, then the address is cleaned.
 const linked=useRef(false);
 useEffect(()=>{
  if(!data||linked.current)return;linked.current=true;
  const url=new URL(window.location.href),id=url.searchParams.get('session');if(!id)return;
  url.searchParams.delete('session');window.history.replaceState(null,'',url.pathname+url.search+url.hash);
  const inMine=data.mine.some(s=>s.id===id);if(!inMine&&!data.review?.some(s=>s.id===id))return;
  if(!inMine)setTab('schedule');
  if(wide)setPicked(id);else setSheet({kind:'session',id});
 },[data,wide]);
 if(!data)return <main className="ui-main ui-narrow pr-app">
  <FrameControls {...controls}/>
  <PageHeading eyebrow="Preaching" title="Preaching, planned together" lede="Your sessions, your group's schedule and the places."/>
  <EmptyState icon={<CalendarDays/>} title={error?'Not available right now':'Opening Preaching'} role={error?'alert':'status'}
   action={<div className="pr-actions">
    {error&&error.status!==401&&error.status!==403&&<button type="button" className="ui-button" onClick={()=>{void load(week);}}>Try again</button>}
    {error?.status===401&&<a className="ui-button" href={signInTo('preaching')}>Sign in</a>}
   </div>}>{error?.message??'Loading your sessions…'}</EmptyState>
 </main>;

 const now=received.current.server?received.current.server+(tick-received.current.client):Date.now();
 const all=[...data.mine,...(data.review??[])];
 const find=(id:string)=>all.find(s=>s.id===id)??null;
 const openSession=(id:string)=>{if(wide)setPicked(id);else setSheet({kind:'session',id});};
 const onOpen:Open=(kind,session)=>setSheet({kind,session});
 const shown=picked?find(picked):null;
 const detail=(s:Session|null)=>s?<SessionDetail session={s} now={now} send={send} busy={busy} onOpen={onOpen}/>:<Empty>Choose a session to see it here.</Empty>;
 const week_=<WeekBar week={data.week} today={data.today} disabled={busy} onWeek={w=>{if(submitting.current)return;sequence.current++;setData(null);setPicked(null);setWeek(w);}}/>;
 const close=()=>setSheet(null);
 const sheetSession=sheet?.kind==='session'?find(sheet.id):null;
 const heading=current==='preaching'?{eyebrow:dayLabel(data.today,'long'),title:'My preaching',lede:data.me.groupName??'Not placed in a group yet'}
  :current==='schedule'?{eyebrow:data.me.groupName??'Your group',title:'Schedule',lede:'Published sessions in your group, by day.'}
  :current==='places'?{eyebrow:'Shared by every group',title:'Places',lede:'Where members go preaching.'}
  :{eyebrow:'Managers',title:'Manage places',lede:'Add, change or remove places for every group.'};

 return <div className="ui-page pr-page">
  <FrameControls {...controls}/>
  <main className="ui-main pr-app" data-pr-week={data.week}>
   <PageHeading {...heading}/>
   {notice&&!sheet&&<p role="status" className="ui-notice" data-tone={notice.tone}>{notice.text}</p>}
   {error&&<p role="alert" className="ui-notice" data-tone="warning">{error.message} The screen shows the last loaded version.</p>}
   {current==='preaching'&&<Mine data={data} now={now} picked={picked} onPick={openSession} detail={wide?detail(shown):null} week={week_} openAvailability={()=>setSheet({kind:'availability'})}/>}
   {current==='schedule'&&<Schedule data={data} now={now} picked={picked} onPick={openSession} detail={wide?detail(shown):null} week={week_} onAvailability={id=>setSheet({kind:'availability',memberId:id})}
    busy={busy} send={send} onUse={initial=>setSheet({kind:'plan',initial})}/>}
   {current==='places'&&<Places data={data} busy={busy} send={send}/>}
   {current==='manage'&&data.manage&&<ManagePlaces data={data} busy={busy} send={send} onEdit={id=>setSheet({kind:'place-form',placeId:id})}
    onAdd={r=>setSheet({kind:'add-request',request:r})} onDecline={r=>setSheet({kind:'decline',request:r})}/>}
  </main>
  {(current==='preaching'||current==='schedule')&&(data.me.placed||data.me.leader)&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={()=>setSheet({kind:'plan'})}><Plus size={20}/>Plan a session</button></div>}
  {current==='places'&&data.me.placed&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={()=>setSheet({kind:'request'})}><Plus size={20}/>Suggest a place</button></div>}
  {current==='manage'&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={()=>setSheet({kind:'place-form'})}><Plus size={20}/>Add a place</button></div>}

  <Sheet open={sheet?.kind==='plan'} title="Plan a session" notice={notice} onClose={close}>{sheet?.kind==='plan'&&<PlanForm data={data} initial={sheet.initial} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='change'} title="Change the session" notice={notice} onClose={close}>{sheet?.kind==='change'&&<PlanForm data={data} session={sheet.session} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='place'} title="Change the place" notice={notice} onClose={close}>{sheet?.kind==='place'&&<PlanForm data={data} session={sheet.session} placeOnly send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='result'} title="Record the result" notice={notice} onClose={close}>{sheet?.kind==='result'&&<ResultForm session={sheet.session} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='reject'} title="Do not approve" notice={notice} onClose={close}>{sheet?.kind==='reject'&&<RejectForm session={sheet.session} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='availability'} title={sheet?.kind==='availability'&&sheet.memberId?'Availability of '+(data.led.find(m=>m.id===sheet.memberId)?.name??'a member'):'My availability'} notice={notice} onClose={close}>
   {sheet?.kind==='availability'&&<AvailabilityForm data={data} member={sheet.memberId?data.led.find(m=>m.id===sheet.memberId):undefined} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='place-form'} title={sheet?.kind==='place-form'&&sheet.placeId?'Change place':'Add a place'} notice={notice} onClose={close}>
   {sheet?.kind==='place-form'&&<PlaceForm place={data.manage?.places.find(p=>p.id===sheet.placeId)} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='request'} title="Suggest a place" notice={notice} onClose={close}>{sheet?.kind==='request'&&<RequestForm send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='add-request'} title="Add the suggested place" notice={notice} onClose={close}>{sheet?.kind==='add-request'&&<PlaceForm request={sheet.request} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='decline'} title="Decline the suggestion" notice={notice} onClose={close}>{sheet?.kind==='decline'&&<DeclineForm request={sheet.request} send={send} busy={busy} onDone={close}/>}</Sheet>
  <Sheet open={sheet?.kind==='session'} title="Session" notice={notice} onClose={close}>{sheetSession?detail(sheetSession):sheet?.kind==='session'&&<Empty>This session is no longer shown.</Empty>}</Sheet>
 </div>;
}

function Mine({data,now,picked,onPick,detail,week,openAvailability}:{data:Workspace;now:number;picked:string|null;onPick:(id:string)=>void;detail:ReactNode;week:ReactNode;openAvailability:()=>void}){
 const waiting=data.mine.filter(s=>nextAction(s,now));
 const next=data.mine.find(s=>s.phase==='published'&&Date.parse(s.end)>now&&s.participants.find(p=>p.self)?.response!=='declined');
 // The next session is shown once, under Next; My week lists the rest of the week on screen.
 const inWeek=data.mine.filter(s=>s.id!==next?.id&&sessionDay(s)>=data.week&&sessionDay(s)<addDays(data.week,7));
 if(!data.me.placed)return <EmptyState icon={<CalendarDays/>} title="Not placed in a group yet">{data.me.leader?'You can still plan sessions for members you lead, and review them under Schedule.':'Preaching opens once a leader places you in a group.'}</EmptyState>;
 return <div className="pr-layout">
  <div className="pr-list-pane">
   <Section title="Next">{next?<SessionRow session={next} now={now} selected={picked===next.id} onOpen={()=>onPick(next.id)}/>:<Empty>No session planned yet.</Empty>}</Section>
   {waiting.length>0&&<Section title="Waiting on you"><div className="pr-rows">{waiting.map(s=><SessionRow key={s.id} session={s} now={now} selected={picked===s.id} onOpen={()=>onPick(s.id)}/>)}</div></Section>}
   <Section title="My week">{week}{inWeek.length?<div className="pr-rows">{inWeek.map(s=><SessionRow key={s.id} session={s} now={now} selected={picked===s.id} onOpen={()=>onPick(s.id)}/>)}</div>:<Empty>{next?'Nothing else this week.':'No sessions this week.'}</Empty>}</Section>
   <Section title="My availability" action={<button type="button" className="ui-text-action" onClick={openAvailability}>{data.availability.ranges.length?'Change':'Add'}</button>}>
    {data.availability.ranges.length?<ul className="pr-ranges">{data.availability.ranges.map((r,i)=><li key={i}>{rangeLabel(r)}</li>)}</ul>:<Empty>Add when you can usually go. Only you and your leaders see it.</Empty>}
    {data.availability.enteredBy&&<p className="ui-hint">Last entered for you by {data.availability.enteredBy}.</p>}
   </Section>
  </div>
  {detail&&<div className="pr-detail-pane">{detail}</div>}
 </div>;
}

function Schedule({data,now,picked,onPick,detail,week,onAvailability,busy,send,onUse}:{data:Workspace;now:number;picked:string|null;onPick:(id:string)=>void;detail:ReactNode;week:ReactNode;
 onAvailability:(id:string)=>void;busy:boolean;send:Send;onUse:(start:PlanStart)=>void}){
 const days=Array.from({length:7},(_,i)=>addDays(data.week,i));
 const review=(data.review??[]).filter(s=>s.phase==='proposal'||(s.phase==='published'&&!s.reviewed&&Date.parse(s.start)>now));
 const mineIds=new Set(data.mine.map(s=>s.id));
 // Proposals this leader can publish in the week on screen, all at once (all or none on the server).
 // One step publishes at most 40 (the command's limit), earliest first; the button says how many when there are more.
 const proposals=review.filter(s=>s.phase==='proposal'&&s.leads&&Date.parse(s.start)>now&&sessionDay(s)>=data.week&&sessionDay(s)<addDays(data.week,7));
 const toPublish=proposals.slice(0,40);
 const publishLabel=proposals.length>40?'Publish 40 of '+proposals.length:'Publish week ('+proposals.length+')';
 const publishWeek=()=>{if(window.confirm('Publish '+toPublish.length+(toPublish.length===1?' session':' sessions')+' in this week? Partners are asked to confirm.'))
  void send('week.publish',{sessions:toPublish.map(s=>({id:s.id,expected:s.version}))});};
 return <div className="pr-layout">
  <div className="pr-list-pane">
   {data.led.length>1&&<Suggestions data={data} busy={busy} onUse={onUse}/>}
   {data.review&&<Section title="To review" action={toPublish.length>0?<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={publishWeek}>{publishLabel}</button>:undefined}>{review.length?<div className="pr-rows">{review.map(s=><SessionRow key={s.id} session={s} now={now} selected={picked===s.id} onOpen={()=>onPick(s.id)}/>)}</div>
    :<Empty>Nothing waiting. New plans by members you lead show here.</Empty>}</Section>}
   {data.review&&(()=>{const reviewIds=new Set(review.map(s=>s.id)),led=(data.review??[]).filter(s=>!reviewIds.has(s.id));
    return <Section title="Members you lead">{led.length?<div className="pr-rows">{led.map(s=><SessionRow key={s.id} session={s} now={now} selected={picked===s.id} onOpen={()=>onPick(s.id)}/>)}</div>
     :<Empty>No other sessions for members you lead in this week or the next four weeks.</Empty>}</Section>;})()}
   <Section title="Group schedule">{week}
    {data.schedule.length?days.map(day=>{const items=data.schedule.filter(s=>sessionDay(s)===day);return items.length?<div key={day} className="pr-day">
     <h3>{dayLabel(day,'long')}</h3>
     <ul className="pr-plain">{items.map(s=><li key={s.id} className="pr-schedule-item">{mineIds.has(s.id)||(data.review??[]).some(r=>r.id===s.id)
      ?<button type="button" className="pr-row" aria-current={picked===s.id?'true':undefined} onClick={()=>onPick(s.id)}><ScheduleLine s={s}/></button>
      :<div className="pr-row"><ScheduleLine s={s}/></div>}
      {/* Join stands apart from the row, so a leader who can also open the session still sees it. */}
      {s.needsPartner&&!s.mine&&data.me.placed&&s.version&&Date.parse(s.start)>now&&<button type="button" className="ui-button ui-button-quiet" disabled={busy}
       aria-label={'Join '+s.names.join(', ')+' at '+(s.place?.label??'this place')}
       onClick={()=>{if(window.confirm('Join this session? You are both confirmed and it goes on your week.'))void send('session.join',{id:s.id,expected:s.version!});}}>Join</button>}</li>)}</ul>
    </div>:null;}):<Empty>No published sessions this week.</Empty>}
   </Section>
   {data.led.length>0&&<Section title="Availability of members you lead"><ul className="pr-plain">{data.led.map(m=><li key={m.id} className="pr-place pr-place-manage">
    <span><strong>{m.name}</strong><small>{m.availability?.ranges.length?m.availability.ranges.map(rangeLabel).join('; '):'Nothing entered yet'}</small></span>
    <button type="button" className="ui-button ui-button-quiet" aria-label={'Enter availability for '+m.name} onClick={()=>onAvailability(m.id)}>Enter</button></li>)}</ul></Section>}
  </div>
  {detail&&<div className="pr-detail-pane">{detail}</div>}
 </div>;
}
/** Suggest teams and Cast lots for members the leader leads: shown here only; Use opens an ordinary plan. */
function Suggestions({data,busy,onUse}:{data:Workspace;busy:boolean;onUse:(start:PlanStart)=>void}){
 const [saved,setResult]=useState<(SuggestResult&{lots:boolean;from:Workspace})|null>(null);
 // A list belongs to the data it was made from: any reload (a saved plan, a publish, another week) drops it,
 // so a used team cannot be proposed twice.
 const result=saved?.from===data?saved:null;
 const name=(id:string)=>data.led.find(m=>m.id===id)?.name??'A member';
 const run=(lots:boolean)=>{
  const busyItems=(data.review??[]).filter(s=>s.phase==='proposal'||s.phase==='published').map(s=>({start:s.start,end:s.end,members:s.participants.map(p=>p.id)}));
  // Today counts from a few minutes from now; earlier days of the week are skipped.
  const later=vegasTime24(new Date(Date.now()+10*60000).toISOString()),today=data.today>=data.week;
  setResult({...suggestTeams({week:data.week,from:today?data.today:data.week,notBefore:today?(later<vegasTime24(new Date().toISOString())?'23:59':later):undefined,members:data.led.map(m=>({id:m.id,name:m.name,ranges:m.availability?.ranges??[]})),
   busy:busyItems,seed:lots?Math.floor(Math.random()*2**31):undefined}),lots,from:data});
 };
 return <Section title="Team suggestions">
  <p className="pr-quiet">From the availability of members you lead: one shared hour or more, everyone at most once, fewer sessions first. Cast lots draws the order instead. Nothing is saved until you use a team and choose a place.</p>
  <div className="pr-actions"><button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>run(false)}>Suggest teams</button>
   <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>run(true)}>Cast lots</button></div>
  {result&&(result.teams.length?<ul className="pr-plain" aria-label={result.lots?'Teams by lot':'Suggested teams'}>{result.teams.map((t,i)=><li key={i} className="pr-place pr-place-manage">
   <span><strong>{t.members.map(name).join(', ')}</strong><small>{dayLabel(t.date,'long')} · {clockLabel(t.from)} to {clockLabel(t.to)}</small></span>
   <button type="button" className="ui-button ui-button-quiet" disabled={busy} aria-label={'Use team '+t.members.map(name).join(', ')} onClick={()=>onUse(t)}>Use</button></li>)}</ul>
   :<Empty>No two members you lead share an hour in the rest of this week.</Empty>)}
  {result&&result.left.length>0&&<p className="pr-quiet">Not placed: {result.left.map(name).join(', ')}. Nobody shares an hour with them, or their availability is empty.</p>}
 </Section>;
}
function ScheduleLine({s}:{s:Workspace['schedule'][number]}){
 return <><span className="pr-when"><strong>{timeRange(s.start,s.end)}</strong></span>
  <span className="pr-what"><strong>{s.names.join(', ')}</strong><small>{s.place?.label??'Place removed'}</small></span>
  {s.needsPartner&&<Tag tone="warning">Partner needed</Tag>}{s.mine&&<Tag>You</Tag>}</>;
}

function regions(places:Workspace['places'],favorite:string[]=[]){
 const map=new Map<string,Workspace['places']>();
 for(const p of places){const key=p.region||'Other places';map.set(key,[...(map.get(key)??[]),p]);}
 const starred=(r:string)=>favorite.some(f=>f.toLowerCase()===r.toLowerCase());
 return [...map.entries()].sort((a,b)=>Number(starred(b[0]))-Number(starred(a[0]))||(a[0]==='Other places'?1:b[0]==='Other places'?-1:a[0].localeCompare(b[0])));
}
const requestStatus:Record<PlaceRequest['status'],string>={open:'Waiting for a manager',added:'Added to the list',declined:'Not added',withdrawn:'Withdrawn'};
function FavoriteButton({on,label,disabled,onToggle}:{on:boolean;label:string;disabled:boolean;onToggle:()=>void}){
 return <button type="button" className="pr-round pr-favorite" aria-pressed={on} aria-label={(on?'Remove ':'Add ')+label+(on?' from favorites':' to favorites')} disabled={disabled} onClick={onToggle}>
  <Heart size={18}/></button>;
}
function Places({data,busy,send}:{data:Workspace;busy:boolean;send:Send}){
 const fav=data.favorites??{places:[],regions:[]},mine=data.requests??[];
 const favoritePlaces=data.places.filter(p=>fav.places.includes(p.id));
 const row=(p:Workspace['places'][number])=><li key={p.id} className="pr-place pr-place-manage">
  <span><strong>{p.label}</strong>
   <small>{[kindLabel(p.kind),p.area,p.address,p.teamLimit?'Up to '+p.teamLimit+(p.teamLimit===1?' team':' teams'):''].filter(Boolean).join(' · ')}</small></span>
  <FavoriteButton on={fav.places.includes(p.id)} label={p.label} disabled={busy} onToggle={()=>void send('favorite.place',{placeId:p.id,on:!fav.places.includes(p.id)})}/></li>;
 return <>
  {mine.length>0&&<Section title="My suggestions"><ul className="pr-plain">{mine.map(r=><li key={r.id} className="pr-place pr-place-manage">
   <span><strong>{r.label}</strong><small>{requestStatus[r.status]}{r.reason?': '+r.reason:''}</small></span>
   {r.status==='open'&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>void send('request.withdraw',{id:r.id,expected:r.version})}>Withdraw</button>}
  </li>)}</ul></Section>}
  {!data.places.length?<EmptyState icon={<MapPin/>} title="No places yet">A manager adds the places members can choose. You can suggest one.</EmptyState>:<>
   {favoritePlaces.length>0&&<Section title="My favorites"><ul className="pr-plain">{favoritePlaces.map(row)}</ul></Section>}
   {regions(data.places,fav.regions).map(([region,list])=>{const on=fav.regions.some(r=>r.toLowerCase()===region.toLowerCase());
    return <Section key={region} title={region} action={region==='Other places'?undefined:<FavoriteButton on={on} label={region} disabled={busy} onToggle={()=>void send('favorite.region',{region,on:!on})}/>}>
     <ul className="pr-plain">{list.map(row)}</ul></Section>;})}
  </>}
 </>;
}
function ManagePlaces({data,busy,send,onEdit,onAdd,onDecline}:{data:Workspace;busy:boolean;send:Send;onEdit:(id:string)=>void;onAdd:(r:PlaceRequest)=>void;onDecline:(r:PlaceRequest)=>void}){
 const list=data.manage?.places.filter(p=>p.active)??[],requests=data.manage?.requests??[];
 return <>
  <Section title="Suggestions from members">{requests.length?<ul className="pr-plain">{requests.map(r=><li key={r.id} className="pr-place pr-place-manage">
   <span><strong>{r.label}</strong><small>{[r.from,r.region,r.address,r.note].filter(Boolean).join(' · ')}</small></span>
   <span className="pr-actions"><button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onAdd(r)}>Add</button>
    <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onDecline(r)}>Decline</button></span>
  </li>)}</ul>:<Empty>No suggestions waiting.</Empty>}</Section>
  {!list.length?<EmptyState icon={<MapPin/>} title="No places yet">Add the first place members can choose.</EmptyState>:
  <Section title="Places on the list"><ul className="pr-plain">{list.map(p=><li key={p.id} className="pr-place pr-place-manage">
   <span><strong>{p.label}</strong><small>{[p.region,kindLabel(p.kind),p.teamLimit?'Up to '+p.teamLimit:''].filter(Boolean).join(' · ')}</small></span>
   <span className="pr-actions"><button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onEdit(p.id)}>Change</button>
    <button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>{if(window.confirm('Remove '+p.label+' from the list? Sessions already planned keep it.'))void send('place.retire',{id:p.id,expected:p.version});}}>Remove</button></span>
  </li>)}</ul></Section>}
 </>;
}
