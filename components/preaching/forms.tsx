'use client';
/** Preaching forms: plan or change a session, availability, the shared result, a rejection and a place. */
import {useMemo,useState} from 'react';
import Picker from '../picker';
import {Plus,X} from '../home-icons';
import {COUNT_GROUPS,MAX_PEOPLE,countTotal,WEEKDAYS,clockLabel,dayLabel,placeLoad,rangeLabel,sessionDay,vegasTime24,type Place,type PlaceKind,type PlaceRequest,type Range,type Session,type Workspace} from '../../lib/preaching/contract';
import type {Send} from './shared';

const blankTime=(from='10:00',to='12:00')=>({from,to});
/** Favorite places first, then places in favorite regions, then the rest; the order within each stays by region and name. */
export function orderPlaces(places:Place[],favorites?:{places:string[];regions:string[]}){
 const rank=(p:Place)=>favorites?.places.includes(p.id)?0:favorites?.regions.some(r=>r.toLowerCase()===p.region.toLowerCase())?1:2;
 return places.map((p,i)=>({p,i})).sort((a,b)=>rank(a.p)-rank(b.p)||a.i-b.i).map(x=>x.p);
}
const placeOptions=(places:Place[],favorites?:{places:string[];regions:string[]})=>orderPlaces(places,favorites).map(p=>({value:p.id,label:(favorites?.places.includes(p.id)?'♥ ':'')+(p.region?p.label+' · '+p.region:p.label)}));

/** Plan a session, or change one. A partner who did not plan it changes only the place, with a reason. */
/** A suggested team (Suggest teams or Cast lots) fills a leader's plan for members they lead. */
export type PlanStart={date:string;from:string;to:string;members:string[]};
export function PlanForm({data,session,initial,send,busy,onDone,placeOnly}:{data:Workspace;session?:Session;initial?:PlanStart;send:Send;busy:boolean;onDone:()=>void;placeOnly?:boolean}){
 const me=data.me;
 const start=session?{date:sessionDay(session),from:vegasTime24(session.start),to:vegasTime24(session.end)}:initial?{date:initial.date,from:initial.from,to:initial.to}:{date:data.today>data.week?data.today:data.week,...blankTime()};
 const [date,setDate]=useState(start.date),[from,setFrom]=useState(start.from),[to,setTo]=useState(start.to);
 const [place,setPlace]=useState(session?.place?.id??''),[reason,setReason]=useState('');
 // Versions are taken with the fields being edited, so a change made elsewhere is refused, never overwritten.
 const [expected]=useState(session?.version??0);
 const existing=session?.participants.filter(p=>!p.self)??[];
 // A leader who is not placed plans only for members they lead.
 const [self,setSelf]=useState(session?session.mine:initial?false:me.placed);
 const [partners,setPartners]=useState<string[]>(initial?initial.members:existing.length?existing.map(p=>p.id):['']);
 const [needs,setNeeds]=useState(session?.needsPartner??false);
 // A leader can keep existing partners from other groups when editing, and add members they lead.
 const pool=self?data.members.filter(m=>!m.self):[
  ...data.led,...existing.filter(p=>!data.led.some(m=>m.id===p.id)),
 ];
 const chosen=partners.filter(Boolean);
 const participants=self?[me.id,...chosen]:chosen;
 const selected=data.places.find(p=>p.id===place&&p.active);
 const retiredPlace=place&&place===session?.place?.id&&!selected?session.place:null;
 const locations=placeOptions(data.places,data.favorites);
 const locationOptions=retiredPlace?[{value:retiredPlace.id,label:retiredPlace.label+' (retired)',disabled:true},...locations]:locations;
 const load=useMemo(()=>{
  if(!selected?.teamLimit||!date||!from||!to)return 0;
  const toIso=(t:string)=>new Date(date+'T'+t+':00'+offset(date)).toISOString();
  return placeLoad(data.placeLoad??data.schedule,selected.id,toIso(from),toIso(to),session?.id);
 },[selected,date,from,to,data.placeLoad,data.schedule,session?.id]);
 // A Partner needed session may keep its one member when a leader changes only its time or place.
 const keepsAlone=!!session?.needsPartner&&chosen.length===1&&session.participants.length===1&&chosen[0]===session.participants[0].id;
 const valid=date&&from&&to&&to>from&&selected&&(placeOnly?reason.trim()&&place!==session?.place?.id:
  (self?(chosen.length>=1||needs):(chosen.length>=2||keepsAlone)))&&new Set(chosen).size===chosen.length;
 async function submit(){
  const payload:Record<string,unknown>={date,from,to,placeId:place,participants};
  if(session){payload.id=session.id;payload.expected=expected;if(reason.trim())payload.reason=reason.trim();}
  else if(self&&needs&&chosen.length===0)payload.needsPartner=true;
  if(await send(session?'session.revise':'session.create',payload))onDone();
 }
 return <form className="pr-form" aria-busy={busy} onSubmit={e=>{e.preventDefault();if(valid&&!busy)void submit();}}>
  {!placeOnly&&<>
   {me.leader&&me.placed&&!session&&<label className="pr-check"><input type="checkbox" checked={self} onChange={e=>{setSelf(e.target.checked);setPartners(['']);setNeeds(false);}}/>
    <span><strong>I am taking part</strong><small>Turn off to propose a plan for members you lead.</small></span></label>}
   <label className="ui-field">Day<input className="ui-input" type="date" required min={data.today} value={date} onChange={e=>setDate(e.target.value)}/></label>
   <div className="pr-two">
    <label className="ui-field">From<input className="ui-input" type="time" step={300} required value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="ui-field">To<input className="ui-input" type="time" step={300} required value={to} onChange={e=>setTo(e.target.value)}/></label>
   </div>
  </>}
  <Picker label="Place" value={place} placeholder={data.places.length?'Choose a place':'No places yet'} options={locationOptions} onChange={setPlace} disabled={!data.places.length}/>
  {retiredPlace&&data.places.length>0&&<p className="ui-hint">Choose an active place to save this change.</p>}
  {!data.places.length&&<p className="ui-hint">A manager adds the places first.</p>}
  {load>0&&selected?.teamLimit&&load>=selected.teamLimit&&<p className="ui-notice" data-tone="warning" role="status">Expected to be full: {load} {load===1?'team':'teams'} scheduled (limit {selected.teamLimit}).</p>}
  {placeOnly&&<label className="ui-field">Why the place changes<textarea className="ui-input" rows={2} maxLength={600} required value={reason} onChange={e=>setReason(e.target.value)}/></label>}
  {!placeOnly&&<>
   {(self?[0,1]:[0,1,2]).map(i=>i===0||partners[i-1]?<div key={i} className="pr-partner">
    <Picker label={self?(i===0?'Partner':'Second partner (optional)'):(i===0?'First member':i===1?'Second member':'Third member (optional)')} value={partners[i]??''}
     placeholder="Choose someone" options={pool.filter(m=>m.id===partners[i]||!partners.includes(m.id)).map(m=>({value:m.id,label:m.name}))}
     onChange={v=>setPartners(list=>{const next=[...list];next[i]=v;return next;})}/>
    {partners[i]&&<button type="button" className="pr-round" aria-label="Remove" onClick={()=>setPartners(list=>list.filter((_,j)=>j!==i).concat(list.length===1?['']:[]))}><X size={18}/></button>}
   </div>:null)}
   {self&&!session&&chosen.length===0&&<label className="pr-check"><input type="checkbox" checked={needs} onChange={e=>setNeeds(e.target.checked)}/>
    <span><strong>Partner needed</strong><small>Post the time and place on your group schedule so someone can join you.</small></span></label>}
   {session&&<label className="ui-field">What changed (optional)<input className="ui-input" maxLength={600} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
  </>}
  <p className="ui-hint">{session?'Everyone confirms the new version.':self?'Your plan is posted now. Partners confirm and leaders can review it.':'Partners are notified when you publish.'}</p>
  <button type="submit" className="ui-button ui-button-block" disabled={busy||!valid}>{busy?'Saving…':session?'Save change':self?'Plan it':'Propose it'}</button>
 </form>;
}
/** The Las Vegas UTC offset on that day, for the full-place hint only (the database decides the real instant). */
function offset(day:string){
 const noon=new Date(day+'T12:00:00Z');
 const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',hourCycle:'h23'}).format(noon));
 const diff=hour-12;return (diff<0?'-':'+')+String(Math.abs(diff)).padStart(2,'0')+':00';
}

/** Your own availability, or (for a leader) a member you lead, with how they told you and why. */
export function AvailabilityForm({data,member,send,busy,onDone}:{data:Workspace;member?:Workspace['led'][number];send:Send;busy:boolean;onDone:()=>void}){
 const source=member?member.availability??{version:0,ranges:[]}:data.availability;
 // The version is taken with the ranges being edited, so a change made elsewhere meanwhile is never overwritten.
 const [ranges,setRanges]=useState<Range[]>(source.ranges),[expected]=useState(source.version);
 const [method,setMethod]=useState('in-person'),[why,setWhy]=useState('');
 const [kind,setKind]=useState<'weekly'|'date'>('weekly'),[weekday,setWeekday]=useState('6'),[date,setDate]=useState(data.today),[time,setTime]=useState(blankTime());
 const add=()=>{if(time.to<=time.from)return;setRanges(r=>[...r,kind==='weekly'?{kind:'weekly',weekday:Number(weekday),...time}:{kind:'date',date,...time}]);};
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(!busy&&await send('availability.save',member?{expected,ranges,memberId:member.id,method,reason:why}:{expected,ranges}))onDone();}}>
  {ranges.length?<ul className="pr-ranges">{ranges.map((r,i)=><li key={i}><span>{rangeLabel(r)}</span>
   <button type="button" className="pr-round" aria-label={'Remove '+rangeLabel(r)} onClick={()=>setRanges(list=>list.filter((_,j)=>j!==i))}><X size={18}/></button></li>)}</ul>
   :<p className="pr-empty">No times yet. Add when you can usually go preaching.</p>}
  <fieldset className="pr-add">
   <legend className="ui-section-title">Add a time</legend>
   <div className="ui-segmented" role="group" aria-label="Kind of time">
    <button type="button" aria-pressed={kind==='weekly'} onClick={()=>setKind('weekly')}>Every week</button>
    <button type="button" aria-pressed={kind==='date'} onClick={()=>setKind('date')}>One day</button>
   </div>
   {kind==='weekly'?<Picker label="Day of the week" value={weekday} options={WEEKDAYS.map((d,i)=>({value:String(i+1),label:d}))} onChange={setWeekday}/>
    :<label className="ui-field">Day<input className="ui-input" type="date" min={data.today} value={date} onChange={e=>setDate(e.target.value)}/></label>}
   <div className="pr-two">
    <label className="ui-field">From<input className="ui-input" type="time" step={300} value={time.from} onChange={e=>setTime(t=>({...t,from:e.target.value}))}/></label>
    <label className="ui-field">To<input className="ui-input" type="time" step={300} value={time.to} onChange={e=>setTime(t=>({...t,to:e.target.value}))}/></label>
   </div>
   <button type="button" className="ui-button ui-button-secondary" disabled={ranges.length>=21||!time.from||!time.to||time.to<=time.from} onClick={add}><Plus size={18}/>Add</button>
  </fieldset>
  {member&&<>
   <Picker label="How they told you" value={method} options={[{value:'in-person',label:'In person'},{value:'phone',label:'Phone'},{value:'message',label:'Message'},{value:'other',label:'Other'}]} onChange={setMethod}/>
   <label className="ui-field">Why you are entering it<input className="ui-input" maxLength={300} required value={why} onChange={e=>setWhy(e.target.value)}/></label>
  </>}
  <p className="ui-hint">{member?member.name+' is told that you entered it.':'Weekly times repeat until you change them. Only you and your leaders see them.'}</p>
  <button type="submit" className="ui-button ui-button-block" disabled={busy||Boolean(member&&!why.trim())}>{busy?'Saving…':'Save availability'}</button>
 </form>;
}

export function ResultForm({session,send,busy,onDone}:{session:Session;send:Send;busy:boolean;onDone:()=>void}){
 const prior=session.report;
 const [outcome,setOutcome]=useState<'completed'|'not-held'>(prior?.outcome??'completed'),[note,setNote]=useState(prior?.note??''),[reason,setReason]=useState('');
 const [counts,setCounts]=useState<Record<string,number>>(prior?.counts??{});
 const setCount=(k:string,v:string)=>setCounts(c=>{const n=Math.max(0,Math.min(99,Number(v)||0));const next={...c};if(n)next[k]=n;else delete next[k];return next;});
 const correcting=Boolean(prior),tooMany=outcome==='completed'&&countTotal(counts)>MAX_PEOPLE;
 const [versions]=useState({session:session.version,report:prior?.version??0});
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(busy||tooMany||(correcting&&!reason.trim()))return;
  const payload:Record<string,unknown>={id:session.id,expected:versions.session,expectedReport:versions.report,outcome,note};
  if(correcting)payload.reason=reason;
  if(outcome==='completed')payload.counts=counts;
  if(await send('report.save',payload))onDone();}}>
  <div className="ui-segmented" role="group" aria-label="What happened">
   <button type="button" aria-pressed={outcome==='completed'} onClick={()=>setOutcome('completed')}>We went</button>
   <button type="button" aria-pressed={outcome==='not-held'} onClick={()=>setOutcome('not-held')}>Not held</button>
  </div>
  {outcome==='completed'&&<fieldset className="pr-counts"><legend>People you preached to <small>{countTotal(counts)} in all</small></legend>
   {tooMany&&<p className="ui-hint" role="alert">At most {MAX_PEOPLE} people in all.</p>}
   {COUNT_GROUPS.map(g=><div key={g.label} className="pr-count-group"><span className="pr-count-head">{g.label}</span>
    <div className="pr-count-grid">{g.items.map(([k,label])=><label key={k} className="pr-count">
     <span>{label}</span><input className="ui-input" type="number" inputMode="numeric" min={0} max={99} aria-label={g.label+', '+label} value={counts[k]??''} placeholder="0" onChange={e=>setCount(k,e.target.value)}/></label>)}</div></div>)}
  </fieldset>}
  <label className="ui-field">Note (optional)<textarea className="ui-input" rows={3} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)}/></label>
  {correcting&&<label className="ui-field">Why it changes<input className="ui-input" maxLength={600} required value={reason} onChange={e=>setReason(e.target.value)}/></label>}
  <p className="ui-hint">Everyone in the session sees this result. {correcting?'The earlier version is kept.':''}</p>
  <button type="submit" className="ui-button ui-button-block" disabled={busy||tooMany||(correcting&&!reason.trim())}>{busy?'Saving…':correcting?'Save correction':'Save result'}</button>
 </form>;
}

export function RejectForm({session,send,busy,onDone}:{session:Session;send:Send;busy:boolean;onDone:()=>void}){
 const [reason,setReason]=useState(''),[expected]=useState(session.version);
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(!busy&&reason.trim()&&await send('session.reject',{id:session.id,expected,reason}))onDone();}}>
  <p>{dayLabel(sessionDay(session),'long')}, {session.participants.map(p=>p.name).join(', ')}.</p>
  <label className="ui-field">Reason the partners will see<textarea className="ui-input" rows={3} maxLength={600} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
  <button type="submit" className="ui-button ui-button-block ui-button-danger" disabled={busy||!reason.trim()}>{busy?'Saving…':'Do not approve'}</button>
 </form>;
}

const KINDS:[PlaceKind,string][]=[['grocery','Grocery'],['discount','Discount store'],['big-box','Big store'],['home-improvement','Home improvement'],['mall','Mall'],
 ['shopping-center','Shopping center'],['library','Library'],['international-market','International market'],['campus','Campus'],['strip','Strip'],['community','Community'],['other','Other']];
export const kindLabel=(k:PlaceKind)=>KINDS.find(x=>x[0]===k)?.[1]??'Other';
export function PlaceForm({place,request,send,busy,onDone}:{place?:Place;request?:PlaceRequest;send:Send;busy:boolean;onDone:()=>void}){
 const from=place??request;
 const [f,setF]=useState({label:from?.label??'',region:from?.region??'',area:from?.area??'',address:from?.address??'',kind:place?.kind??'other' as PlaceKind,teamLimit:place?.teamLimit?String(place.teamLimit):''});
 const [expected]=useState(place?.version??request?.version??0);
 const set=(patch:Partial<typeof f>)=>setF(x=>({...x,...patch}));
 const limit=f.teamLimit?Number(f.teamLimit):null,valid=f.label.trim().length>=2&&(limit===null||(Number.isInteger(limit)&&limit>=1&&limit<=20));
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(busy||!valid)return;
  const payload={label:f.label,region:f.region,area:f.area,address:f.address,kind:f.kind,teamLimit:limit};
  if(await send(request?'request.decide':place?'place.edit':'place.add',request?{id:request.id,expected,decision:'add',...payload}:place?{id:place.id,expected,...payload}:payload))onDone();}}>
  {request&&<p className="pr-quiet">Suggested by {request.from??'a member'}{request.note?': '+request.note:'.'}</p>}
  <label className="ui-field">Name<input className="ui-input" required maxLength={120} value={f.label} onChange={e=>set({label:e.target.value})}/></label>
  <div className="pr-two">
   <label className="ui-field">Region<input className="ui-input" maxLength={60} value={f.region} onChange={e=>set({region:e.target.value})}/></label>
   <label className="ui-field">Area<input className="ui-input" maxLength={80} value={f.area} onChange={e=>set({area:e.target.value})}/></label>
  </div>
  <label className="ui-field">Address (optional)<input className="ui-input" maxLength={200} value={f.address} onChange={e=>set({address:e.target.value})}/></label>
  <Picker label="Kind" value={f.kind} options={KINDS.map(([value,label])=>({value,label}))} onChange={v=>set({kind:v as PlaceKind})}/>
  <label className="ui-field">Teams at once (optional)<input className="ui-input" inputMode="numeric" maxLength={2} value={f.teamLimit} onChange={e=>set({teamLimit:e.target.value.replace(/\D/g,'')})}/></label>
  <p className="ui-hint">Capacity warnings never block a plan.</p>
  <button type="submit" className="ui-button ui-button-block" disabled={busy||!valid}>{busy?'Saving…':place?'Save place':'Add place'}</button>
 </form>;
}
export {clockLabel};

/** A member suggests a place; a manager adds it or declines with a reason. */
export function RequestForm({send,busy,onDone}:{send:Send;busy:boolean;onDone:()=>void}){
 const [f,setF]=useState({label:'',region:'',area:'',address:'',note:''});
 const set=(patch:Partial<typeof f>)=>setF(x=>({...x,...patch}));
 const valid=f.label.trim().length>=2;
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(!busy&&valid&&await send('request.add',f))onDone();}}>
  <label className="ui-field">Name<input className="ui-input" required maxLength={120} value={f.label} onChange={e=>set({label:e.target.value})}/></label>
  <div className="pr-two">
   <label className="ui-field">Region (optional)<input className="ui-input" maxLength={60} value={f.region} onChange={e=>set({region:e.target.value})}/></label>
   <label className="ui-field">Area (optional)<input className="ui-input" maxLength={80} value={f.area} onChange={e=>set({area:e.target.value})}/></label>
  </div>
  <label className="ui-field">Address (optional)<input className="ui-input" maxLength={200} value={f.address} onChange={e=>set({address:e.target.value})}/></label>
  <label className="ui-field">Why it is a good place (optional)<textarea className="ui-input" rows={2} maxLength={600} value={f.note} onChange={e=>set({note:e.target.value})}/></label>
  <p className="ui-hint">A manager will review your suggestion.</p>
  <button type="submit" className="ui-button ui-button-block" disabled={busy||!valid}>{busy?'Sending…':'Send suggestion'}</button>
 </form>;
}
export function DeclineForm({request,send,busy,onDone}:{request:PlaceRequest;send:Send;busy:boolean;onDone:()=>void}){
 const [reason,setReason]=useState('');
 return <form className="pr-form" aria-busy={busy} onSubmit={async e=>{e.preventDefault();if(!busy&&reason.trim()&&await send('request.decide',{id:request.id,expected:request.version,decision:'decline',reason}))onDone();}}>
  <p>{request.label}{request.from?', suggested by '+request.from:''}.</p>
  <label className="ui-field">Reason the member will see<textarea className="ui-input" rows={3} maxLength={600} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
  <button type="submit" className="ui-button ui-button-block ui-button-danger" disabled={busy||!reason.trim()}>{busy?'Saving…':'Decline'}</button>
 </form>;
}
