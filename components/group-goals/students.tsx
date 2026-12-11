'use client';
import {useEffect,useState} from 'react';
import {CardAction,Empty,Section,Sheet} from '../gospel-planning/shared';
import {BookOpen,Plus,Search} from '../home-icons';
import {IconBox,Row,SearchField,StatGrid,StatTile,Tag,initialsOf} from '../ui-kit';
import {STAGES,dayLabel,stageLabel,type Stage,type Student} from '../../lib/group-goals/contract';
import type {Props} from './shared';

type Filter='open'|Stage|'all';
type Form={studentId:string|null;expectedVersion:number|null;contactId:string;name:string;stage:Stage;lessons:string;nextStep:string;nextOn:string;note:string};
const OPEN:Stage[]=['met','studying','preparing','caring'];

export default function Students({data,send,busy}:Props){
 const hub=data.hub,me=data.me;
 const [filter,setFilter]=useState<Filter>('open'),[mineOnly,setMineOnly]=useState(false),[search,setSearch]=useState('');
 const [open,setOpen]=useState<Student|null>(null),[form,setForm]=useState<Form|null>(null);
 // A form belongs to the placement it was opened in: if the group or unit changes, close it unsaved.
 useEffect(()=>{setForm(null);setOpen(null);},[me.groupId,me.unitId]);
 const count=(f:Filter)=>hub.students.filter(s=>f==='all'||(f==='open'?OPEN.includes(s.stage):s.stage===f)).length;
 const list=hub.students.filter(s=>(filter==='all'||(filter==='open'?OPEN.includes(s.stage):s.stage===filter))&&(!mineOnly||s.mine)
  &&(!search.trim()||s.name.toLowerCase().includes(search.trim().toLowerCase())||s.teacherName.toLowerCase().includes(search.trim().toLowerCase())));
 const unitName=(id:string|null)=>data.units.find(u=>u.id===id)?.name;
 const segments:[Filter,string][]=[['open','Open'],['studying','Studying'],['preparing','Preparing'],['baptized','Baptized'],['all','All']];

 function start(){setForm({studentId:null,expectedVersion:null,contactId:'',name:'',stage:'studying',lessons:'0',nextStep:'',nextOn:'',note:''});}
 function edit(s:Student){setOpen(null);setForm({studentId:s.id,expectedVersion:s.version,contactId:'',name:s.name,stage:s.stage,lessons:String(s.lessons),nextStep:s.nextStep??'',nextOn:s.nextOn??'',note:s.note??''});}
 const editing=form?.studentId?hub.students.find(s=>s.id===form.studentId):null;
 async function save(){
  if(!form)return;
  // On an edit, no contact keeps the existing link; the server checks the teacher owns any new one.
  const ok=await send('student.save',{studentId:form.studentId,expectedVersion:form.expectedVersion,
   contactId:form.contactId||null,name:form.name,stage:form.stage,lessons:Number(form.lessons||0),
   nextStep:form.nextStep.trim()||null,nextOn:form.nextOn||null,note:form.note.trim()||null});
  if(ok)setForm(null);
 }
 const invalid=!form||form.name.trim().length<2||!/^\d{1,3}$/.test(form.lessons||'0');

 return <div className="gp-tab-body">
  <StatGrid label="Student counts">
   <StatTile label="Studying" value={count('studying')+count('preparing')} note="Including preparing" onClick={()=>setFilter('studying')}/>
   <StatTile label="Baptized" value={count('baptized')} note="Fruits" tone="accent" onClick={()=>setFilter('baptized')}/>
  </StatGrid>
  <SearchField label="Search students or teachers" placeholder="Search names" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/>
  <div className="ui-segmented gg-scroll" role="group" aria-label="Show students by stage">
   {segments.map(([k,v])=><button key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(k)}>{v} <span className="gg-count">{count(k)}</span></button>)}
  </div>
  <label className="gp-check"><input type="checkbox" checked={mineOnly} onChange={e=>setMineOnly(e.target.checked)}/> Only my students</label>
  <Section title="Bible study students" note="Everyone in the group can see these names and stages.">
   {list.length?<ul className="ui-list">{list.map(s=><li key={s.id}>
    <Row onClick={()=>setOpen(s)} lead={<IconBox round>{initialsOf(s.name)}</IconBox>} title={s.name}
     detail={[s.mine?'Your student':s.teacherName,s.lessons?s.lessons+(s.lessons===1?' lesson':' lessons'):null,s.nextStep&&(s.nextStep+(s.nextOn?' · '+dayLabel(s.nextOn):''))].filter(Boolean).join(' · ')}
     end={<Tag tone={s.stage==='baptized'?'success':s.stage==='paused'?undefined:undefined}>{stageLabel(s.stage)}</Tag>}/>
   </li>)}</ul>:<Empty icon={hub.students.length?<Search/>:<BookOpen/>} title={hub.students.length?'No students match':'No students yet'}>
    {hub.students.length?'Change the search or stage.':'Add the people you study the Bible with so the group can support them.'}</Empty>}
  </Section>
  {me.canLog&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={start}><Plus size={20}/>Add student</button></div>}

  <Sheet open={open!==null} title={open?.name??'Student'} onClose={()=>setOpen(null)}>
   {open&&<div className="gg-detail">
    <Tag tone={open.stage==='baptized'?'success':undefined}>{stageLabel(open.stage)}</Tag>
    <dl className="ui-pairs">
     <dt>Teacher</dt><dd>{open.mine?'You':open.teacherName}</dd>
     {unitName(open.unitId)&&<><dt>Unit</dt><dd>{unitName(open.unitId)}</dd></>}
     <dt>Lessons</dt><dd>{open.lessons}</dd>
     <dt>Next step</dt><dd>{open.nextStep?open.nextStep+(open.nextOn?' · '+dayLabel(open.nextOn):''):'None set'}</dd>
     {open.note&&<><dt>Note</dt><dd className="gg-pre">{open.note}</dd></>}
    </dl>
    {open.contactLinked&&<a className="ui-button ui-button-secondary" href="/modules/contacts">Open in Contacts</a>}
    {open.canEdit&&<div className="gp-actions"><CardAction onClick={()=>edit(open)}>Edit</CardAction>
     <CardAction onClick={()=>{if(window.confirm('Remove '+open.name+' from the list? Their history is kept.'))void send('student.archive',{studentId:open.id,expectedVersion:open.version}).then(ok=>{if(ok)setOpen(null);});}}>Remove from list</CardAction></div>}
   </div>}
  </Sheet>

  <Sheet open={form!==null} title={form?.studentId?'Edit student':'Add student'} onClose={()=>setForm(null)}>
   {form&&<form className="gp-form" onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
    {(!form.studentId||editing?.mine)&&hub.myContacts.length>0&&<label className="ui-field">{editing?.contactLinked?'Linked contact (leave as is to keep it)':'From my Contacts (optional)'}
     <select className="ui-input" value={form.contactId} onChange={e=>{const c=hub.myContacts.find(x=>x.id===e.target.value);setForm({...form,contactId:e.target.value,name:c&&!form.name?c.name:form.name});}}>
      <option value="">{editing?.contactLinked?'Keep the current link':'Not linked'}</option>
      {hub.myContacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    <label className="ui-field">Name<input className="ui-input" required maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
    <label className="ui-field">Stage<select className="ui-input" value={form.stage} onChange={e=>setForm({...form,stage:e.target.value as Stage})}>
     {STAGES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
    <label className="ui-field">Lessons so far<input className="ui-input" inputMode="numeric" value={form.lessons} onChange={e=>setForm({...form,lessons:e.target.value})}/></label>
    <label className="ui-field">Next step (optional)<input className="ui-input" maxLength={200} value={form.nextStep} placeholder="Next lesson, Passover, visit…" onChange={e=>setForm({...form,nextStep:e.target.value})}/></label>
    <label className="ui-field">Next step date (optional)<input className="ui-input" type="date" value={form.nextOn} onChange={e=>setForm({...form,nextOn:e.target.value})}/></label>
    <label className="ui-field">Note for the group (optional)<textarea className="ui-input" maxLength={500} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
    <p className="ui-hint">Everyone in the group sees the name, stage and note. Phone numbers stay in Contacts.</p>
    <button type="submit" className="ui-button" disabled={busy||invalid}>{form.studentId?'Save changes':'Add student'}</button>
   </form>}
  </Sheet>
 </div>;
}
