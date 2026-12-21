'use client';
import {useState} from 'react';
import Picker from '../picker';
import {CardAction,Empty,Section,Sheet,useConfirm} from './kit';
import {Plus} from '../home-icons';
import {Tag} from '../ui-kit';
import {METRICS,dayLabel,metricInfo,periodLabel,type Goal,type Metric,type Period,type Scope} from '../../lib/group-goals/contract';
import {ProgressBar,type Props} from './shared';

type Form={goalId:string|null;expectedVersion:number|null;scope:Scope;unitId:string;metric:Metric;target:string;period:Period;startsOn:string;endsOn:string;title:string};

export default function Goals({data,send,busy}:Props){
 const [form,setForm]=useState<Form|null>(null);
 const me=data.me;
 const confirm=useConfirm();
 const ledUnits=data.units.filter(u=>u.canSetGoals);
 const scopes:[Scope,string][]=[...(me.groupLeader?[['group','Whole group'] as [Scope,string]]:[]),...(ledUnits.length?[['unit','A unit'] as [Scope,string]]:[]),...(me.inGroup?[['personal','Just me'] as [Scope,string]]:[])];
 const groups:[Scope,string,Goal[]][]=[
  ['group','Group goals',data.goals.filter(g=>g.scope==='group')],
  ['unit','Unit goals',data.goals.filter(g=>g.scope==='unit')],
  ['personal','Personal goals',data.goals.filter(g=>g.scope==='personal')]];

 function start(){if(!scopes.length)return;setForm({goalId:null,expectedVersion:null,scope:scopes[0][0],unitId:ledUnits[0]?.id??'',metric:'studies',target:'',period:'week',startsOn:data.today,endsOn:'',title:''});}
 function edit(g:Goal){setForm({goalId:g.id,expectedVersion:g.version,scope:g.scope,unitId:g.unitId??'',metric:g.metric,target:String(g.target),period:g.period,startsOn:g.startsOn,endsOn:g.endsOn??'',title:g.title??''});}
 async function save(){
  if(!form||!me.groupId)return;
  const ok=await send('goal.save',{goalId:form.goalId,expectedVersion:form.expectedVersion,scope:form.scope,groupId:me.groupId,
   unitId:form.scope==='unit'?form.unitId:null,metric:form.metric,target:Number(form.target),period:form.period,startsOn:form.startsOn,
   endsOn:form.endsOn||null,title:form.title.trim()||null});
  if(ok)setForm(null);
 }
 const invalid=!form||!/^\d{1,6}$/.test(form.target)||Number(form.target)<1||(form.scope==='unit'&&!form.unitId)
  ||(form.period==='custom'&&!form.endsOn)||(Boolean(form.endsOn)&&form.endsOn<form.startsOn);

 const renderScope=([scope,title,list]:[Scope,string,Goal[]])=><Section key={scope} title={title}
   note={scope==='group'?'Group leaders set these.':scope==='unit'?'Unit leaders set these.':'Members set their own.'}>
   {list.length?<ul className="gg-goal-list">{list.map(g=><li key={g.id}>
    <div className="gg-goal-line"><strong>{g.title??metricInfo(g.metric).label}</strong>
     <span>{[g.scope==='unit'?g.unitName:g.scope==='personal'?g.memberName:null,periodLabel(g)].filter(Boolean).join(' · ')}</span></div>
    {g.status!=='active'&&<Tag tone={g.status==='finished'?'success':undefined}>{g.status==='finished'?'Finished':'Starts '+dayLabel(g.startsOn,false)}</Tag>}
    <div className="gg-goal-figure">{g.progress} / {g.target} <span>{metricInfo(g.metric).unit}</span></div>
    <ProgressBar progress={g.progress} target={g.target} label={(g.title??metricInfo(g.metric).label)+' progress'}/>
    {g.canEdit&&<div className="gg-actions gg-goal-actions"><CardAction disabled={busy} onClick={()=>edit(g)}>Edit</CardAction>
     <CardAction disabled={busy} onClick={()=>confirm({title:'End this goal?',message:'It will no longer show.',action:'End goal',run:()=>{void send('goal.end',{goalId:g.id,expectedVersion:g.version});}})}>End goal</CardAction></div>}
   </li>)}</ul>:<Empty title={'No '+title.toLowerCase()+'.'}/>}
  </Section>;

 return <div className="gg-stack">
  {scopes.length>0&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={start}><Plus size={20}/>New goal</button></div>}
  <div className="gg-duo">
   <div className="gg-stack">{groups.slice(0,2).map(renderScope)}</div>
   {renderScope(groups[2])}
  </div>
  <Sheet open={form!==null} title={form?.goalId?'Edit goal':'New goal'} onClose={()=>setForm(null)}>
   {form&&<form className="gg-form" onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
    {!form.goalId&&scopes.length>1&&<Picker label="Goal for" value={form.scope} onChange={v=>setForm({...form,scope:v as Scope})} options={scopes.map(([k,v])=>({value:k,label:v}))}/>}
    {form.scope==='unit'&&!form.goalId&&<Picker label="Unit" value={form.unitId} onChange={v=>setForm({...form,unitId:v})} options={ledUnits.map(u=>({value:u.id,label:u.name}))}/>}
    <Picker label="What to count" value={form.metric} onChange={v=>setForm({...form,metric:v as Metric})} options={METRICS.map(m=>({value:m.key,label:m.label}))}/>
    <label className="ui-field">Goal ({metricInfo(form.metric).unit})<input className="ui-input" inputMode="numeric" required value={form.target} onChange={e=>setForm({...form,target:e.target.value})}/></label>
    <Picker label="How often" value={form.period} onChange={v=>setForm({...form,period:v as Period})}
     options={[{value:'week',label:'Every week (Sunday to Saturday)'},{value:'month',label:'Every month'},{value:'custom',label:'Custom dates'}]}/>
    <label className="ui-field">Starts<input className="ui-input" type="date" required value={form.startsOn} onChange={e=>setForm({...form,startsOn:e.target.value})}/></label>
    <label className="ui-field">{form.period==='custom'?'Ends':'Ends (optional)'}<input className="ui-input" type="date" required={form.period==='custom'} value={form.endsOn} min={form.startsOn} onChange={e=>setForm({...form,endsOn:e.target.value})}/></label>
    <label className="ui-field">Name (optional)<input className="ui-input" maxLength={80} value={form.title} placeholder={metricInfo(form.metric).label} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <button type="submit" className="ui-button" disabled={busy||invalid}>Save goal</button>
   </form>}
  </Sheet>
 </div>;
}
