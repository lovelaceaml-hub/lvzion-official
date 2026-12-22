'use client';
/** Contacts forms: add or edit a contact, log something, plan a next step, share, and the quiet-days reminder.
 * Each form only builds the command; the workspace sends it with a reusable request ID. */
import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import Picker from '../picker';
import {courses,courseByKey} from '../../lib/contacts/courses';
import type {CourseKey} from '../../lib/contacts/courses';
import {courseProgress,parseLessonInput} from '../../lib/contacts/ministry';
import type {ActivityKind,ContactCard,ContactRecord,FollowUp,NextKind,Outcome,PreferredMethod,StudyMode} from '../../lib/contacts/server-contract';
import {Choices} from './bits';
import {Plus,X} from '../home-icons';

export type Submit=(operation:string,data:Record<string,string>)=>void;
const preferredOptions=[{value:'unknown',label:'Not confirmed'},{value:'text',label:'Text'},{value:'phone',label:'Phone'},{value:'email',label:'Email'}];
const pad=(n:number)=>String(n).padStart(2,'0');
/** A datetime-local value for a Date, in the device's own time. */
export const localInput=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const todayIso=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date());
function DateTimeFields({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const [day,time]=value.split('T');
 return <div className="ct-date-time">
  <label className="ui-field">Date<input className="ui-input" type="date" value={day} onChange={e=>onChange(`${e.target.value}T${time}`)} required/></label>
  <label className="ui-field">Time<input className="ui-input" type="time" value={time} onChange={e=>onChange(`${day}T${e.target.value}`)} required/></label>
 </div>;
}

function Actions({busy,label,onCancel}:{busy:boolean;label:string;onCancel:()=>void}){
 return <div className="ct-form-actions"><button className="ui-button" type="submit" disabled={busy}>{busy?'Saving…':label}</button><button className="ui-button ui-button-secondary" type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>;
}

/** Add a contact (create) or change its details (edit, owner only). Edit sends only what changed. */
export function DetailsForm({record,busy,onSubmit,onCancel,error}:{record:ContactRecord|null;busy:boolean;onSubmit:Submit;onCancel:()=>void;error:(m:string)=>void}){
 const [name,setName]=useState(record?.name??''),[phone,setPhone]=useState(record?.phone??''),[preferred,setPreferred]=useState<PreferredMethod>(record?.preferred??'unknown');
 const [metAt,setMetAt]=useState(record?.metAt??''),[metWith,setMetWith]=useState(record?.metWith??''),[metOn,setMetOn]=useState(record?.metOn??'');
 function submit(e:FormEvent){
  e.preventDefault();
  if(phone.trim()&&phone.trim().length<3){error('Enter a full phone number, or leave it empty.');return;}
  const data:Record<string,string>={};
  const put=(key:string,value:string,old:string|null|undefined)=>{const v=value.trim();if(record){if(v!==(old??''))data[key]=v;}else if(v)data[key]=v;};
  put('name',name,record?.name);put('phone',phone,record?.phone);put('met_at',metAt,record?.metAt);put('met_with',metWith,record?.metWith);put('met_on',metOn,record?.metOn);
  if(!record||preferred!==record.preferred)data.preferred=preferred;
  if(record&&!Object.keys(data).length){onCancel();return;}
  onSubmit(record?'edit':'create',data);
 }
 return <form className="ct-form-card" onSubmit={submit}>
  <label className="ui-field">Name<input className="ui-input" value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="off"/></label>
  <label className="ui-field">Phone (optional)<input className="ui-input" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} autoComplete="off"/></label>
  {record?.phone&&<p className="ui-hint">The earlier number stays in the history.</p>}
  <Picker label="Preferred way to reach them" value={preferred} options={preferredOptions} onChange={v=>setPreferred(v as PreferredMethod)}/>
  <label className="ui-field">Where you met (optional)<input className="ui-input" value={metAt} onChange={e=>setMetAt(e.target.value)} maxLength={120} autoComplete="off"/></label>
  <label className="ui-field">Who was with you (optional)<input className="ui-input" value={metWith} onChange={e=>setMetWith(e.target.value)} maxLength={200} autoComplete="off"/></label>
  <label className="ui-field">Day you met (optional)<input className="ui-input" type="date" max={todayIso()} value={metOn} onChange={e=>setMetOn(e.target.value)}/></label>
  <p className="ui-hint">Record only what the person agreed to share. A preferred way is not permission to message them.</p>
  <Actions busy={busy} label={record?'Save changes':'Add contact'} onCancel={onCancel}/>
 </form>;
}

const kinds:readonly (readonly [ActivityKind,string])[]=[['call','Called'],['text','Texted'],['study','Studied'],['visit','Met'],['church','Church']];
const callOutcomes:readonly (readonly [Outcome,string])[]=[['answered','Answered'],['no_answer','No answer'],['they_called','They called']];
const textOutcomes:readonly (readonly [Outcome,string])[]=[['replied','Replied'],['no_reply','No reply'],['they_texted','They texted']];
const modes:readonly (readonly [StudyMode,string])[]=[['in_person','In person'],['virtual','Online']];
const responses:readonly (readonly ['1'|'2'|'3'|'4'|'5',string])[]=[['1','1'],['2','2'],['3','3'],['4','4'],['5','5']];
const courseOptions=courses.map(c=>({value:c.key,label:`${c.name} (${c.lessons.length})`}));
/** The next lesson for a person in a course, as the starting value of the lesson field. */
const nextLesson=(record:ContactRecord|null,key:CourseKey)=>{const p=courseProgress(key,record?.progress[key]??[]);return p.next?String(p.next):'';};

/** Log a call, text, study, visit or church visit in four taps or fewer: kind, outcome, Save. */
export function LogForm({record,people,initialKind,study,busy,onSubmit,onCancel,onPick,error}:{record:ContactRecord|null;people:ContactCard[];initialKind?:ActivityKind;study?:FollowUp;busy:boolean;onSubmit:Submit;onCancel:()=>void;onPick:(id:string)=>void;error:(m:string)=>void}){
 const [kind,setKind]=useState<ActivityKind>(initialKind??'call'),[outcome,setOutcome]=useState<Outcome|null>(null),[mode,setMode]=useState<StudyMode>(study?.mode??'in_person');
 const startCourse=study?.course??(courses.find(c=>(record?.progress[c.key]?.length??0)>0)?.key??'ea') as CourseKey;
 const [course,setCourse]=useState<CourseKey>(startCourse),[lessons,setLessons]=useState(study?.course?study.lessons?.join(', ')??'':nextLesson(record,startCourse));
 const [response,setResponse]=useState<string|null>(null),[note,setNote]=useState(''),[at,setAt]=useState(localInput(new Date()));
 const choosable=people.filter(p=>!p.archived&&!p.doNotContact);
 function submit(e:FormEvent){
  e.preventDefault();
  if(!record){error('Choose a person first.');return;}
  if((kind==='call'||kind==='text')&&!outcome){error('Choose what happened.');return;}
  const when=new Date(at);
  if(!Number.isFinite(when.getTime())||when.getTime()>Date.now()+5*60000){error('Choose a time that is not in the future.');return;}
  const data:Record<string,string>={kind,at:when.toISOString()};
  if(outcome&&(kind==='call'||kind==='text'))data.outcome=outcome;
  if(kind==='study'){
   data.mode=mode;
   if(lessons.trim()){const list=parseLessonInput(course,lessons);if(!list){error(`Enter lesson numbers from 1 to ${courseByKey(course)?.lessons.length}, for example 4 or 4, 5.`);return;}data.course=course;data.lessons=list.join(',');}
  }
  if(response&&(kind==='study'||kind==='visit'))data.response=response;
  if(note.trim())data.text=note.trim();
  onSubmit('log',data);
 }
 return <form className="ct-form-card" onSubmit={submit}>
  {!record&&<Picker label="Person" value="" placeholder="Choose a person" options={choosable.map(p=>({value:p.id,label:p.name}))} onChange={onPick}/>}
  <Choices label="What happened" value={kind} options={kinds} onChange={k=>{setKind(k);setOutcome(null);}}/>
  {kind==='call'&&<Choices label="The call" value={outcome} options={callOutcomes} onChange={setOutcome}/>}
  {kind==='text'&&<Choices label="The text" value={outcome} options={textOutcomes} onChange={setOutcome}/>}
  {kind==='study'&&<>
   <Choices label="Where" value={mode} options={modes} onChange={setMode}/>
   <Picker label="Course" value={course} options={courseOptions} onChange={v=>{const next=v as CourseKey;setCourse(next);setLessons(nextLesson(record,next));}}/>
   <label className="ui-field">Lessons (optional)<input className="ui-input" inputMode="numeric" value={lessons} onChange={e=>setLessons(e.target.value)} maxLength={40} autoComplete="off" placeholder="4, or 4, 5"/></label>
   {lessons.trim()&&parseLessonInput(course,lessons)?.length===1&&<p className="ui-hint">{courseByKey(course)?.lessons[Number(lessons.trim())-1]}</p>}
  </>}
  {(kind==='study'||kind==='visit')&&<Choices label="Their response (optional)" value={response as '1'|'2'|'3'|'4'|'5'|null} options={responses} onChange={setResponse}/>}
  <label className="ui-field">Note (optional)<textarea className="ui-input ct-textarea-short" value={note} onChange={e=>setNote(e.target.value)} maxLength={500} rows={2} autoComplete="off"/></label>
  <DateTimeFields value={at} onChange={setAt}/>
  {record&&record.sharedCount>0&&<p className="ui-hint">Everyone this contact is shared with sees what you log.</p>}
  <Actions busy={busy} label="Save" onCancel={onCancel}/>
 </form>;
}

/** Plan the one next step: a follow-up or a study (with mode, course and lessons), assigned to you. */
export function ScheduleForm({record,memberId,reschedule,busy,onSubmit,onCancel,error}:{record:ContactRecord;memberId:string;reschedule?:{id:string};busy:boolean;onSubmit:Submit;onCancel:()=>void;error:(m:string)=>void}){
 const [kind,setKind]=useState<NextKind>('study'),[text,setText]=useState('Bible study'),[mode,setMode]=useState<StudyMode>('in_person');
 const startCourse=(courses.find(c=>(record.progress[c.key]?.length??0)>0)?.key??'ea') as CourseKey;
 const [course,setCourse]=useState<CourseKey>(startCourse),[lessons,setLessons]=useState(nextLesson(record,startCourse));
 const tomorrow=new Date(Date.now()+86400000);tomorrow.setHours(19,0,0,0);
 const [due,setDue]=useState(localInput(tomorrow));
 useEffect(()=>{setLessons(nextLesson(record,course));},[record,course]);
 function submit(e:FormEvent){
  e.preventDefault();
  const when=new Date(due);
  if(!Number.isFinite(when.getTime())||when.getTime()<=Date.now()){error('Choose a future date and time.');return;}
  if(reschedule){onSubmit('reschedule',{target:reschedule.id,due:when.toISOString()});return;}
  const data:Record<string,string>={target:memberId,due:when.toISOString(),text:text.trim(),kind};
  if(kind==='study'){
   data.mode=mode;
   if(lessons.trim()){const list=parseLessonInput(course,lessons);if(!list){error(`Enter lesson numbers from 1 to ${courseByKey(course)?.lessons.length}.`);return;}data.course=course;data.lessons=list.join(',');}
  }
  onSubmit('schedule',data);
 }
 return <form className="ct-form-card" onSubmit={submit}>
  {!reschedule&&<>
   <Choices label="Next step" value={kind} options={[['study','Study'],['follow_up','Follow-up']] as const} onChange={k=>{setKind(k);setText(k==='study'?'Bible study':'');}}/>
   <label className="ui-field">What is the next step?<input className="ui-input" value={text} onChange={e=>setText(e.target.value)} required maxLength={160} autoComplete="off"/></label>
   {kind==='study'&&<>
    <Choices label="Where" value={mode} options={modes} onChange={setMode}/>
    <Picker label="Course" value={course} options={courseOptions} onChange={v=>setCourse(v as CourseKey)}/>
    <label className="ui-field">Lessons (optional)<input className="ui-input" inputMode="numeric" value={lessons} onChange={e=>setLessons(e.target.value)} maxLength={40} autoComplete="off"/></label>
   </>}
  </>}
  <DateTimeFields value={due} onChange={setDue}/>
  <p className="ui-hint">Enter your local time. My Week shows your step in Las Vegas time.</p>
  <Actions busy={busy} label="Save" onCancel={onCancel}/>
 </form>;
}

/** Share with chosen members (owner only). The member list carries names only, after two letters. */
export function ShareForm({record,busy,find,onShare,onRemove,onCancel}:{record:ContactRecord;busy:boolean;find:(query:string)=>Promise<{id:string;name:string}[]>;onShare:(member:{id:string;name:string})=>void;onRemove:(member:{member:string;name:string})=>void;onCancel:()=>void}){
 const [query,setQuery]=useState(''),[attempt,retry]=useState(0);
 const [search,setSearch]=useState<{query:string;attempt:number;members:{id:string;name:string}[]|null}|null>(null);
 const term=query.trim();
 useEffect(()=>{
  if(term.length<2)return;
  let live=true;
  const timer=setTimeout(()=>{
   void find(term).then(
    members=>{if(live)setSearch({query:term,attempt,members});},
    ()=>{if(live)setSearch({query:term,attempt,members:null});},
   );
  },300);
  return()=>{live=false;clearTimeout(timer);};
 },[term,attempt,find]);
 const result=term.length>=2&&search?.query===term&&search.attempt===attempt?search:null;
 const already=new Set(record.shares.map(s=>s.member));
 return <div className="ct-form-card">
  <p className="ct-panel-text">Shared members see the phone number, notes and history, and can add entries. Only you can manage sharing, edit details or close the contact.</p>
  <h3 className="ct-sub">Shared with</h3>
  {record.shares.length?<ul className="ui-list">{record.shares.map(s=><li key={s.member} className="ui-row ct-share-row"><span className="ui-row-body"><strong>{s.name}</strong></span><button type="button" className="ui-button ui-button-quiet" aria-label={`Remove ${s.name}`} disabled={busy} onClick={()=>onRemove(s)}><X size={18}/>Remove</button></li>)}</ul>:<p className="ct-panel-text">Only you can see this contact.</p>}
  <label className="ui-field ct-share-search">Find a member<input className="ui-input" type="search" value={query} onChange={e=>{const value=e.target.value;setQuery(value);if(value.trim()!==term)setSearch(null);}} maxLength={60} autoComplete="off" placeholder="Enter at least two letters"/></label>
  <div aria-busy={term.length>=2&&!result}>
   {result?.members?.length?<ul className="ui-list">{result.members.map(p=><li key={p.id} className="ui-row ct-share-row"><span className="ui-row-body"><strong>{p.name}</strong></span>{already.has(p.id)?<span className="ui-tag">Shared</span>:<button type="button" className="ui-button ui-button-secondary" aria-label={`Share with ${p.name}`} disabled={busy} onClick={()=>onShare(p)}><Plus size={18}/>Share</button>}</li>)}</ul>:null}
  </div>
  {term.length>=2&&!result&&<p className="ct-panel-text" role="status">Searching…</p>}
  {result?.members?.length===0&&<p className="ct-panel-text" role="status">No matching members.</p>}
  {result&&result.members===null&&<div className="ct-share-error"><p className="ct-panel-text" role="alert">Member search is unavailable.</p><button type="button" className="ui-button ui-button-secondary" onClick={()=>retry(n=>n+1)}>Retry search</button></div>}
  <div className="ct-form-actions"><button type="button" className="ui-button ui-button-secondary" onClick={onCancel}>Done</button></div>
 </div>;
}

export function QuietForm({value,busy,onSave}:{value:number;busy:boolean;onSave:(days:number)=>void}){
 const [days,setDays]=useState(String(value));
 useEffect(()=>setDays(String(value)),[value]);
 const n=Number(days),valid=Number.isInteger(n)&&n>=1&&n<=60;
 return <form className="ct-form-card" onSubmit={e=>{e.preventDefault();if(valid)onSave(n);}}>
  <label className="ui-field">Remind me after this many quiet days<input className="ui-input" type="number" inputMode="numeric" min={1} max={60} value={days} onChange={e=>setDays(e.target.value)} required/></label>
  <p className="ui-hint">After 1–60 days without a log, the person appears under Quiet on Today. This setting is private.</p>
  <div className="ct-form-actions"><button className="ui-button" type="submit" disabled={busy||!valid||n===value}>{busy?'Saving…':'Save'}</button></div>
 </form>;
}
