'use client';
import {useState} from 'react';
import {validDate,vegasInstant,vegasToday} from '../../lib/morning-prayer/time';
import {CalendarDays,ClipboardList,FileText,Plus,ShieldCheck,UsersRound} from '../home-icons';
import {EmptyState,IconBox,PageHeading,SectionHeader,Segmented,Tag} from '../ui-kit';
import styles from './morning-prayer.module.css';
import Picker from '../picker';
import MorningPrayerOperations from './MorningPrayerOperations';
import {PwpImport,ScheduleImport} from './ImportPanels';
import {CardSummary} from './parts';
import {MONTH_PATTERN,ZONE,dayLabel,lines,monthLabel,pwpPeriod,statusTag} from './shared';
import type {Kind,ManageArea,Occurrence,Workspace} from './shared';
import type {Screen} from './MorningPrayerLive';
const AREA_LABELS:Record<ManageArea,string>={schedule:'Schedule',materials:'Materials',people:'People'};
const AREA_HEADINGS:Record<ManageArea,[string,string?]>={
 schedule:['Manage schedule'],
 materials:['Manage materials','Check drafts against an approved source before publishing.'],
 people:['Manage access','Only the app owner can change access.']
};

// Form state lives in the shell so drafts survive tab switches and month reloads.
export function useGatheringForm(){
 const [form,setForm]=useState(()=>({date:'',start:'07:00',end:'07:30',kind:'gathering' as Kind}));
 return {...form,set:(patch:Partial<typeof form>)=>setForm(f=>({...f,...patch}))};
}
type MaterialFields={kind:'pwp'|'reading';month:string;week:number;readingKey:string;title:string;summary:string;items:string;sourceLabel:string;sourceChecked:boolean};
export function useMaterialForm(){
 const [form,setForm]=useState<MaterialFields>(()=>({kind:'pwp',month:vegasToday().slice(0,7),week:1,readingKey:'',title:'',summary:'',items:'',sourceLabel:'',sourceChecked:false}));
 return {
  ...form,
  /** Any content edit clears the source attestation. */
  edit:(patch:Partial<MaterialFields>)=>setForm(f=>({...f,...patch,sourceChecked:false})),
  set:(patch:Partial<MaterialFields>)=>setForm(f=>({...f,...patch})),
  clear:()=>setForm(f=>({...f,readingKey:'',title:'',summary:'',items:'',sourceLabel:'',sourceChecked:false}))
 };
}

/** Choose the host of one confirmed date: a member who may host, a name only, or nobody (open). */
function HostAssign({o,hosts,busy,post}:{o:Occurrence;hosts:Workspace['eligibleHosts'];busy:boolean;post:Screen['post']}){
 const [member,setMember]=useState(''),[name,setName]=useState('');
 const field='ui-field',input='ui-input';
 return <div className={styles.hostAssign}>
  <div className={styles.actions}>
   <Picker label="Host" value={member} placeholder="Choose a member" onChange={setMember}
    options={hosts.map(h=>({value:h.id,label:h.name+(h.canSignIn===false?' (cannot sign in yet)':'')}))}/>
   <button type="button" className="ui-button ui-button-secondary" disabled={!member||busy} onClick={()=>void post({type:'assign',occurrenceId:o.id,memberId:member}).then(ok=>{if(ok)setMember('');})}>Assign host</button>
  </div>
  <div className={styles.actions}>
   <label className={field}>Or a name only, for someone not in LV Zion<input className={input} value={name} maxLength={60} onChange={e=>setName(e.target.value)}/></label>
   <button type="button" className="ui-button ui-button-secondary" disabled={!name.trim()||busy} onClick={()=>void post({type:'assign',occurrenceId:o.id,hostName:name.trim()}).then(ok=>{if(ok)setName('');})}>Assign name</button>
  </div>
  {o.host!=='Host needed'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void post({type:'unassign',occurrenceId:o.id})}>Make the date open</button>}
 </div>;
}

/** A date's event label and reading (reference, chapter title, watv.org link). Empty fields clear. */
function DateDetails({o,busy,post}:{o:Occurrence;busy:boolean;post:Screen['post']}){
 const [event,setEvent]=useState(o.eventLabel||''),[ref,setRef]=useState(o.readingRef||'');
 const [title,setTitle]=useState(o.readingTitle||''),[url,setUrl]=useState(o.readingUrl||'');
 const field='ui-field',input='ui-input';
 return <div className={styles.hostAssign} data-testid="wm-date-details">
  <label className={field}>Event (optional)<input className={input} value={event} maxLength={80} onChange={e=>setEvent(e.target.value)}/></label>
  <label className={field}>Reading<input className={input} value={ref} maxLength={120} placeholder="Book and chapters" onChange={e=>setRef(e.target.value)}/></label>
  <label className={field}>Chapter title<input className={input} value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/></label>
  <label className={field}>Reading link (watv.org)<input className={input} type="url" value={url} maxLength={300} placeholder="https://watv.org/..." onChange={e=>setUrl(e.target.value)}/></label>
  <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void post({type:'date_details',occurrenceId:o.id,eventLabel:event.trim(),readingRef:ref.trim(),readingTitle:title.trim(),readingUrl:url.trim()})}>Save event and reading</button>
 </div>;
}

/** The days one PWP week covers, so Home opens on the current week. */
function PwpDates({pwp,busy,post}:{pwp:Workspace['materials'];busy:boolean;post:Screen['post']}){
 const weeks=(pwp||[]).filter(x=>x.kind==='pwp');
 const [key,setKey]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState('');
 if(!weeks.length)return null;
 const field='ui-field',input='ui-input';
 const choose=(value:string)=>{const w=weeks.find(x=>x.key===value);setKey(value);setStart(w?.startsOn||'');setEnd(w?.endsOn||'');};
 return <details className={styles.disclosure} data-testid="wm-pwp-dates"><CardSummary icon={<CalendarDays size={22}/>} title="PWP week dates"/><div className={styles.disclosureBody}>
  <p className={styles.quiet}>Home shows the PWP week whose days hold today.</p>
  <Picker label="PWP week" value={key} placeholder="Choose a PWP week" onChange={choose}
   options={weeks.map(w=>{const p=pwpPeriod(w.key);return {value:w.key,label:p?monthLabel(p.month)+', week '+p.week:w.body.title};})}/>
  <div className={styles.two}>
   <label className={field}>First day<input className={input} type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
   <label className={field}>Last day<input className={input} type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
  </div>
  <button type="button" className="ui-button ui-button-secondary" disabled={busy||!key||!start||!end} onClick={()=>void post({type:'pwp_dates',key,startsOn:start,endsOn:end})}>Save week dates</button>
 </div></details>;
}

/**
 * Atlas mission-manage in Liquid Opal: pill Schedule/Materials/People control and
 * glass form cards. Each form stays closed until opened; every capability gate is unchanged.
 */
export default function ManageTab(props:Screen&{
 canManage:boolean;area:ManageArea;onArea:(area:ManageArea)=>void;ownerAccess:boolean;onOwnerAccess:(allowed:boolean)=>void;
 monthDraft:string;onMonthDraft:(value:string)=>void;onMonth:(month:string)=>void;
 gathering:ReturnType<typeof useGatheringForm>;material:ReturnType<typeof useMaterialForm>;
 hostSelection:string;onHostSelection:(id:string)=>void;readingSelection:string;onReadingSelection:(key:string)=>void;
 onReload:()=>Promise<boolean>;onNotice:(message:string)=>void;onCreatedDate:(date:string)=>void;
}){
 const {data,rows,today,published,busy,cap,post,canManage,ownerAccess,gathering:g,material:m}=props;
 if(!canManage)return <div className={styles.screen}>
  <PageHeading title="Manage"/>
  <div className={styles.state}><EmptyState icon={<ShieldCheck/>} title="You do not manage Morning Prayer">The app owner assigns management separately from group and department roles.</EmptyState></div>
 </div>;
 const areas:ManageArea[]=[
  ...(cap('manage_schedule')||cap('review_requests')?['schedule' as const]:[]),
  ...(cap('edit_materials')||cap('publish_materials')?['materials' as const]:[]),
  ...(ownerAccess?['people' as const]:[])
 ];
 const area=areas.includes(props.area)?props.area:areas[0];
 const readings=published.filter(x=>x.kind==='reading');
 const pending=(data.requests||[]).filter(r=>r.status==='pending');
 async function saveGathering(){
  if(!validDate(g.date)||g.date<today)return;
  try{
   const startsAt=vegasInstant(g.date,g.start),endsAt=vegasInstant(g.date,g.end);
   if(Date.parse(endsAt)<=Date.parse(startsAt))throw new Error('End time must follow start time.');
   const saved=await post({type:'create_occurrence',date:g.date,startsAt,endsAt,timezone:ZONE,kind:g.kind});
   if(saved){g.set({date:''});props.onCreatedDate(g.date);}
  }
  catch(e){props.onNotice(e instanceof Error?e.message:'Check the time.');}
 }
 function saveMaterial(){
  const key=m.kind==='pwp'?'pwp-'+m.month+'-week-'+m.week:m.readingKey||'reading-'+crypto.randomUUID();
  if(m.kind==='reading')m.set({readingKey:key});
  void post({type:'create_material',key,kind:m.kind,body:{title:m.title,summary:m.summary,items:lines(m.items),sourceLabel:m.sourceLabel},sourceChecked:m.sourceChecked},true)
   .then(saved=>{if(saved)m.clear();});
 }
 const field='ui-field',input='ui-input';
 const [heading,lede]=AREA_HEADINGS[area];
 return <div className={styles.screen+' '+styles.form}>
  <PageHeading title={heading} lede={lede}/>
  {areas.length>1&&<Segmented label="Manage sections" value={area} onChange={props.onArea} options={areas.map(x=>[x,AREA_LABELS[x]] as const)}/>}

  {area==='schedule'&&<label className={styles.monthRow}><span>Month</span><input className={input} type="month" value={props.monthDraft} placeholder="YYYY-MM" pattern="[0-9]{4}-(0[1-9]|1[0-2])" onChange={e=>{
   const value=e.target.value;props.onMonthDraft(value);
   if(MONTH_PATTERN.test(value))props.onMonth(value);
  }}/></label>}

  {area==='schedule'&&cap('manage_schedule')&&<details id="wm-add-gathering" className={styles.disclosure}><CardSummary icon={<Plus size={22}/>} title="Add a gathering"/><div className={styles.disclosureBody}>
   <label className={field}>Date<input className={input} type="date" min={today} disabled={busy} value={g.date} onChange={e=>g.set({date:e.target.value})}/></label>
   <div className={styles.two}>
    <label className={field}>Start (Las Vegas)<input className={input} type="time" disabled={busy} value={g.start} onChange={e=>g.set({start:e.target.value})}/></label>
    <label className={field}>End (Las Vegas)<input className={input} type="time" disabled={busy} value={g.end} onChange={e=>g.set({end:e.target.value})}/></label>
   </div>
   <Picker label="Type" value={g.kind} disabled={busy} onChange={value=>g.set({kind:value as Kind})}
    options={[{value:'gathering',label:'Live gathering'},{value:'app_day',label:'Pray Daily app day'},{value:'cancelled',label:'Cancelled occurrence'}]}/>
   <button type="button" disabled={busy||!validDate(g.date)||g.date<today} className="ui-button ui-button-block" onClick={()=>void saveGathering()}>Save gathering</button>
  </div></details>}

  {area==='schedule'&&cap('manage_schedule')&&<ScheduleImport requests={props.requests} busy={busy} version={data.version} onReload={props.onReload} onNotice={props.onNotice}/>}

  {area==='schedule'&&cap('review_requests')&&pending.length>0&&<section aria-labelledby="wm-requests-title">
   <SectionHeader id="wm-requests-title" title={<>Hosting requests <span className="ui-count">{pending.length}</span></>}/>
   <div className={styles.compactList}><ul className="ui-list">{pending.map(r=><li key={r.id} className={'ui-row '+styles.rowWrap}>
    <IconBox><UsersRound size={22}/></IconBox>
    <span className="ui-row-body">
     <strong>{r.requester}</strong>
     <small>{r.kind==='volunteer'?'Wants to host':'Asks for a change'} · {dayLabel(r.date||rows.find(o=>o.id===r.occurrenceId)?.date||today)}{r.note?' · Private note: '+r.note:''}</small>
    </span>
    <span className={styles.actions}>
     <button type="button" className="ui-button" disabled={busy} onClick={()=>void post({type:'review',requestId:r.id,decision:'approve'})}>Approve</button>
     <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void post({type:'review',requestId:r.id,decision:'decline'})}>Decline</button>
    </span>
   </li>)}</ul></div>
  </section>}

  {area==='schedule'&&cap('manage_schedule')&&rows.length>0&&<section aria-labelledby="wm-gatherings-title">
   <SectionHeader id="wm-gatherings-title" title="Gatherings this month"/>
   {rows.some(o=>o.date>=today)?<div className={styles.compactList}>{rows.filter(o=>o.date>=today).map(o=>{const tag=statusTag(o);return <details key={o.id} id={'wm-managed-'+o.date} className={styles.rowDisclosure}>
    <summary><IconBox><CalendarDays size={22}/></IconBox><span className="ui-row-body"><strong>{dayLabel(o.date)}</strong><small>{o.kind==='gathering'?o.host:o.kind==='app_day'?'Pray Daily app day':'Cancelled'}</small></span><Tag tone={tag.tone}>{o.kind==='gathering'&&!o.verified?'To confirm':tag.label}</Tag></summary>
    <div className={styles.disclosureBody}>
     <div className={styles.actions}>
      <button type="button" className="ui-button" disabled={busy||o.verified||o.kind!=='gathering'} onClick={()=>void post({type:'schedule',occurrenceId:o.id,mode:'verify'})}>Confirm date</button>
      <button type="button" className="ui-button ui-button-secondary" disabled={busy||o.kind!=='gathering'} onClick={()=>void post({type:'schedule',occurrenceId:o.id,mode:'app_day'})}>App day</button>
      <button type="button" className="ui-button ui-button-secondary" disabled={busy||o.kind!=='gathering'} onClick={()=>void post({type:'schedule',occurrenceId:o.id,mode:'cancel'})}>Cancel</button>
      {o.kind!=='gathering'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void post({type:'schedule',occurrenceId:o.id,mode:'restore'})}>Restore as unverified gathering</button>}
     </div>
     {o.verified&&o.kind==='gathering'&&<HostAssign o={o} hosts={data.eligibleHosts} busy={busy} post={post}/>}
     {o.kind==='gathering'&&<DateDetails key={o.id+':'+(o.eventLabel||'')+(o.readingRef||'')+(o.readingTitle||'')+(o.readingUrl||'')} o={o} busy={busy} post={post}/>}
     {readings.length>0&&<div className={styles.actions}>
      <Picker label="Reading for this date" value={props.readingSelection} disabled={busy} onChange={props.onReadingSelection}
       options={[{value:'',label:'Choose approved reading'},...readings.map(x=>({value:x.key,label:x.body.title}))]}/>
      <button type="button" className="ui-button ui-button-secondary" disabled={busy||!readings.some(reading=>reading.key===props.readingSelection)} onClick={()=>void post({type:'link_reading',occurrenceId:o.id,readingKey:props.readingSelection},true)}>Link reading</button>
     </div>}
    </div>
   </details>;})}</div>
   :<div className={styles.state}><EmptyState icon={<CalendarDays/>} title="No upcoming dates this month">Past dates stay in the schedule history.</EmptyState></div>}
  </section>}

  {area==='materials'&&cap('publish_materials')&&<section aria-labelledby="wm-publish-title">
   <SectionHeader id="wm-publish-title" title="Ready to publish" note={data.drafts.length?String(data.drafts.length):undefined}/>
   {data.drafts.length?<div className={styles.compactList}><ul className="ui-list">{data.drafts.map(d=><li key={d.id} className={styles.draft}>
    <div className="ui-row">
     <IconBox>{d.kind==='reading'?<ClipboardList size={22}/>:<FileText size={22}/>}</IconBox>
     <span className="ui-row-body"><strong>{d.body.title}</strong><small>{d.sourceState==='checked'?'Source checked':'Source needs checking before publishing'}</small></span>
     <Tag tone={d.sourceState==='checked'?'success':'warning'}>{d.kind==='reading'?'Reading':'PWP'}</Tag>
    </div>
    <details className={styles.review}><summary>Review draft</summary>
     <div className={styles.material}>
      <p>{d.body.summary}</p>
      <ul>{d.body.items.map((item,i)=><li key={i}>{item}</li>)}</ul>
      <p className={styles.quiet}>Source: {d.body.sourceLabel}</p>
     </div>
     <button type="button" className="ui-button" disabled={busy||d.sourceState!=='checked'} onClick={()=>void post({type:'material_publish',materialId:d.id})}>Publish</button>
    </details>
   </li>)}</ul></div>:<div className={styles.state}><EmptyState icon={<FileText/>} title="No drafts to publish"/></div>}
  </section>}

  {area==='materials'&&(cap('edit_materials')||cap('publish_materials'))&&<PwpImport requests={props.requests} busy={busy} version={data.version} onReload={props.onReload} onNotice={props.onNotice} canEdit={cap('edit_materials')} canPublish={cap('publish_materials')}/>}

  {area==='materials'&&cap('edit_materials')&&<PwpDates pwp={data.materialCatalog||published} busy={busy} post={post}/>}

  {area==='materials'&&cap('edit_materials')&&<details className={styles.disclosure}><CardSummary icon={<Plus size={22}/>} title="New reading or PWP"/>
   <form className={styles.disclosureBody} onSubmit={event=>{event.preventDefault();saveMaterial();}}>
    <p className={styles.quiet}>Copy the wording from an approved source. Publishing is a separate step.</p>
    <Picker label="Type" value={m.kind} disabled={busy} onChange={value=>m.edit({kind:value as typeof m.kind})}
     options={[{value:'pwp',label:'PWP'},{value:'reading',label:'Daily reading'}]}/>
    {m.kind==='pwp'&&<div className={styles.two}>
     <label className={field}>PWP month<input className={input} type="month" required name="month" placeholder="YYYY-MM" pattern="[0-9]{4}-(0[1-9]|1[0-2])" value={m.month} onChange={e=>m.edit({month:e.target.value})}/></label>
     <Picker label="Week" value={String(m.week)} disabled={busy} onChange={value=>m.edit({week:Number(value)})}
      options={[1,2,3,4,5].map(n=>({value:String(n),label:'Week '+n}))}/>
    </div>}
    <label className={field}>Title<input className={input} required name="title" maxLength={100} value={m.title} onChange={e=>m.edit({title:e.target.value})}/></label>
    <label className={field}>Summary<textarea className={input} required name="summary" maxLength={400} rows={3} value={m.summary} onChange={e=>m.edit({summary:e.target.value})}/></label>
    <label className={field}>Activities or points (one per line, up to five)<textarea className={input} required name="items" rows={4} value={m.items} onChange={e=>m.edit({items:e.target.value})}/></label>
    <label className={field}>Source<input className={input} required name="source" maxLength={100} value={m.sourceLabel} onChange={e=>m.edit({sourceLabel:e.target.value})}/></label>
    <label className={styles.check}><input type="checkbox" checked={m.sourceChecked} onChange={e=>m.set({sourceChecked:e.target.checked})}/> I have checked the content against the permitted source.</label>
    <button className="ui-button ui-button-block" disabled={busy} type="submit">Save draft</button>
   </form>
  </details>}

  <MorningPrayerOperations requests={props.requests} data={data} area={area} onOwnerAccess={props.onOwnerAccess} onReload={props.onReload} onNotice={props.onNotice}/>
 </div>;
}
