'use client';
import {useState} from 'react';
import {CardAction,Empty,Section,Sheet,useConfirm} from './kit';
import {Pencil,Plus} from '../home-icons';
import {Hero,Row,Segmented,initialsOf,IconBox} from '../ui-kit';
import {dayLabel,entrySummary,metricInfo,periodLabel,type Entry} from '../../lib/group-goals/contract';
import {ProgressBar,Reactions,TotalsRow,type Props} from './shared';

type Form={logId:string|null;expectedVersion:number|null;date:string;preachingTimes:string;hours:string;peoplePreached:string;studies:string;fruits:string;note:string};
const blank=(date:string):Form=>({logId:null,expectedVersion:null,date,preachingTimes:'',hours:'',peoplePreached:'',studies:'',fruits:'',note:''});
const num=(v:string)=>v.trim()===''?0:Number(v);

export default function Progress({data,send,busy}:Props){
 const [span,setSpan]=useState<'week'|'month'>('week');
 const [form,setForm]=useState<Form|null>(null);
 const me=data.me;
 const confirm=useConfirm();
 const mine=data.goals.filter(g=>g.scope==='personal'&&g.memberId===me.id&&g.status==='active');
 const shared=data.goals.filter(g=>g.scope!=='personal'&&g.status==='active');
 const range=span==='week'?dayLabel(data.weekStart,false)+' to '+dayLabel(data.weekEnd,false):new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(data.monthStart+'T12:00:00Z'));

 function edit(e:Entry){setForm({logId:e.id,expectedVersion:e.version,date:e.date,preachingTimes:e.preachingTimes?String(e.preachingTimes):'',
  hours:e.preachingMinutes?String(Math.round(e.preachingMinutes/6)/10):'',peoplePreached:e.peoplePreached?String(e.peoplePreached):'',
  studies:e.studies?String(e.studies):'',fruits:e.fruits?String(e.fruits):'',note:e.note??''});}
 async function save(){
  if(!form)return;
  const ok=await send('log.save',{logId:form.logId,expectedVersion:form.expectedVersion,date:form.date,preachingTimes:num(form.preachingTimes),
   preachingMinutes:Math.round(num(form.hours)*60),peoplePreached:num(form.peoplePreached),studies:num(form.studies),fruits:num(form.fruits),note:form.note.trim()||null});
  if(ok)setForm(null);
 }
 const invalid=!form||[form.preachingTimes,form.peoplePreached,form.studies,form.fruits].some(v=>v.trim()!==''&&!/^\d{1,3}$/.test(v.trim()))
  ||(form.hours.trim()!==''&&!(/^\d{1,2}(\.\d)?$/.test(form.hours.trim())&&num(form.hours)<=24))
  ||num(form.preachingTimes)+num(form.hours)+num(form.peoplePreached)+num(form.studies)+num(form.fruits)===0;

 return <div className="gg-stack">
  {me.canLog?<Hero className="gg-hero" tag="Today" title="Log your activity" titleId="gg-log-title"
   detail="Preaching, people you shared with, Bible studies and fruits. Every effort counts."
   action={<button type="button" className="ui-button gg-hero-button" onClick={()=>setForm(blank(data.today))}><Plus size={20}/> Log activity</button>}/>
   :<p className="ui-hint">You lead this group. Members log their own activity; their progress shows here.</p>}

  {(shared.length>0||mine.length>0)&&<Section title="Goals in progress">
   <ul className="gg-goal-list">{[...shared,...mine].map(g=><li key={g.id}>
    <div className="gg-goal-line"><strong>{g.title??metricInfo(g.metric).label}</strong><span>{g.scope==='group'?'Group':g.scope==='unit'?g.unitName:'Mine'} · {periodLabel(g)}</span></div>
    <div className="gg-goal-figure">{g.progress} / {g.target} <span>{metricInfo(g.metric).unit}</span></div>
    <ProgressBar progress={g.progress} target={g.target} label={(g.title??metricInfo(g.metric).label)+' progress'}/>
   </li>)}</ul>
  </Section>}

  <Segmented label="Show totals for" value={span} onChange={setSpan} options={[['week','This week'],['month','This month']] as const}/>
  <Section title={data.me.groupName??'Our group'} note={range}>
   {data.group&&<TotalsRow totals={data.group[span]} label="Group totals"/>}
  </Section>
  {data.units.length>0&&<div className="gg-unit-grid">{data.units.map(u=><Section key={u.id} title={u.name} className="gg-unit-card">
   <TotalsRow totals={u[span]} label={u.name+' totals'}/>
  </Section>)}</div>}

  <Section title="Everyone" note="Listed by name. Encourage one another!">
   {data.members.length?<ul className="ui-list">{data.members.map(m=><li key={m.id}>
    <Row lead={<IconBox round>{initialsOf(m.name)}</IconBox>} title={m.self?m.name+' (you)':m.name}
     detail={entrySummary(m[span])||'Nothing logged yet'}
     end={<span className="gg-member-unit">{data.units.find(u=>u.id===m.unitId)?.name??''}</span>}/>
   </li>)}</ul>:<Empty title="No members placed yet."/>}
  </Section>

  <Section title="Recent activity" note="The last 30 days.">
   {data.activity.length?<ul className="gg-feed">{data.activity.map(e=><li key={e.id} className="gg-entry">
    <div className="gg-entry-head"><IconBox round>{initialsOf(e.memberName)}</IconBox>
     <div><strong>{e.mine?'You':e.memberName}</strong><small>{dayLabel(e.date)}{e.fromPreaching?' · From Preaching':''}</small></div>
     {e.mine&&!e.fromPreaching&&<button type="button" className="gg-round" aria-label={'Edit entry from '+dayLabel(e.date)} onClick={()=>edit(e)}><Pencil size={18}/></button>}
    </div>
    <p className="gg-entry-summary">{entrySummary(e)}</p>
    {e.note&&<p className="gg-entry-note">{e.note}</p>}
    <Reactions type="log" id={e.id} reactions={e.reactions} send={send} label={(e.mine?'your':e.memberName+"'s")+' entry'}/>
   </li>)}</ul>:<Empty title="No activity yet. Logged preaching and Bible studies appear here for everyone in the group."/>}
  </Section>

  {data.myEntries.length>0&&<Section title="My entries" note="The last 60 days. Tap one to correct or remove it. Entries from Preaching change only when the session's results are corrected there.">
   <ul className="ui-list">{data.myEntries.map(e=><li key={e.id}>
    {e.fromPreaching?<Row title={dayLabel(e.date)+' · From Preaching'} detail={entrySummary(e)}/>
     :<Row onClick={()=>edit(e)} label={'Edit entry from '+dayLabel(e.date)} title={dayLabel(e.date)} detail={entrySummary(e)}/>}
   </li>)}</ul>
  </Section>}

  <Sheet open={form!==null} title={form?.logId?'Edit activity':'Log activity'} onClose={()=>setForm(null)}>
   {form&&<form className="gg-form" onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
    <label className="ui-field">Date<input className="ui-input" type="date" required value={form.date} max={data.today} onChange={e=>setForm({...form,date:e.target.value})}/></label>
    <div className="gg-number-grid">
     <label className="ui-field">Times preaching<input className="ui-input" inputMode="numeric" value={form.preachingTimes} onChange={e=>setForm({...form,preachingTimes:e.target.value})}/></label>
     <label className="ui-field">Hours preaching<input className="ui-input" inputMode="decimal" value={form.hours} placeholder="1.5" onChange={e=>setForm({...form,hours:e.target.value})}/></label>
     <label className="ui-field">People preached to<input className="ui-input" inputMode="numeric" value={form.peoplePreached} onChange={e=>setForm({...form,peoplePreached:e.target.value})}/></label>
     <label className="ui-field">Bible studies<input className="ui-input" inputMode="numeric" value={form.studies} onChange={e=>setForm({...form,studies:e.target.value})}/></label>
     <label className="ui-field">Fruits<input className="ui-input" inputMode="numeric" value={form.fruits} onChange={e=>setForm({...form,fruits:e.target.value})}/></label>
    </div>
    <label className="ui-field">Note for the group (optional)<textarea className="ui-input" maxLength={280} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/></label>
    <p className="ui-hint">Your group can see what you log. Keep names of the people you met out of the note.</p>
    <button type="submit" className="ui-button" disabled={busy||invalid}>{form.logId?'Save changes':'Save'}</button>
    {form.logId&&<div className="gg-actions"><CardAction onClick={()=>{const logId=form.logId,expectedVersion=form.expectedVersion;if(!logId||!expectedVersion)return;
     confirm({title:'Remove this entry?',message:'It no longer counts toward goals.',action:'Remove entry',run:()=>{void send('log.delete',{logId,expectedVersion}).then(ok=>{if(ok)setForm(null);});}});}}>Remove entry</CardAction></div>}
   </form>}
  </Sheet>
 </div>;
}
