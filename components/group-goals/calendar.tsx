'use client';
import {useState} from 'react';
import Picker from '../picker';
import {CardAction,DateBlock,Empty,Section,Sheet,useConfirm} from './kit';
import {Check,MapPin,Plus} from '../home-icons';
import {Segmented,Tag} from '../ui-kit';
import {EVENT_KINDS,dayLabel,timeLabel,type Attendance,type EventKind,type GroupEvent,type Rsvp} from '../../lib/group-goals/contract';
import type {Props} from './shared';

type Form={eventId:string|null;expectedVersion:number|null;unitId:string;kind:EventKind;title:string;date:string;startTime:string;endTime:string;place:string;details:string};
const kindLabel=(k:EventKind)=>EVENT_KINDS.find(e=>e.key===k)!.label;
const STATUS:[Attendance,string][]=[['present','Here'],['absent','Absent'],['excused','Excused']];

export default function Calendar({data,send,busy}:Props){
 const hub=data.hub,me=data.me;
 const [form,setForm]=useState<Form|null>(null),[rosterId,setRosterId]=useState<string|null>(null),[newService,setNewService]=useState<{date:string;title:string;church:string}|null>(null);
 const upcoming=hub.events.filter(e=>e.date>=data.today),recent=hub.events.filter(e=>e.date<data.today).reverse();
 const chatUnits=data.units.filter(u=>u.canChat);
 const leads=(unitId:string|null)=>me.groupLeader||Boolean(unitId&&data.units.find(u=>u.id===unitId)?.leader);
 const rosterNow=hub.services.find(s=>s.id===rosterId);
 const confirm=useConfirm();

 function start(){setForm({eventId:null,expectedVersion:null,unitId:'',kind:'preaching',title:'',date:data.today,startTime:'',endTime:'',place:'',details:''});}
 function edit(e:GroupEvent){setForm({eventId:e.id,expectedVersion:e.version,unitId:e.unitId??'',kind:e.kind,title:e.title,date:e.date,startTime:e.startTime??'',endTime:e.endTime??'',place:e.place??'',details:e.details??''});}
 async function save(){
  if(!form||!me.groupId)return;
  if(await send('event.save',{eventId:form.eventId,expectedVersion:form.expectedVersion,groupId:me.groupId,unitId:form.unitId||null,kind:form.kind,title:form.title,date:form.date,
   startTime:form.startTime||null,endTime:form.endTime||null,place:form.place.trim()||null,details:form.details.trim()||null}))setForm(null);
 }
 const invalid=!form||form.title.trim().length<2||!form.date||(Boolean(form.endTime)&&(!form.startTime||form.endTime<=form.startTime));

 return <div className="gg-stack">
  {me.groupId&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={start}><Plus size={20}/>Add event</button></div>}
  <div className="gg-duo">
   <div className="gg-stack">
   <Section title="Coming up">
    {upcoming.length?<ul className="gg-feed">{upcoming.map(e=><EventCard key={e.id} e={e} data={data} send={send} edit={edit}/>)}</ul>
     :<Empty title="No upcoming events."/>}
   </Section>
   {recent.length>0&&<Section title="This past week"><ul className="gg-feed">{recent.map(e=><EventCard key={e.id} e={e} data={data} send={send} edit={edit}/>)}</ul></Section>}

   </div>
   <Section title="Attendance" note={hub.canManageServices?'Add a service, then mark who came.':'Leaders record attendance. Check yourself in on the day.'}
    action={hub.canManageServices?<CardAction onClick={()=>setNewService({date:data.today,title:'',church:''})}>Add service</CardAction>:undefined}>
    {hub.services.length?<ul className="ui-list">{hub.services.map(s=><li key={s.id} className="gg-service">
     <div className="gg-entry-head"><DateBlock day={s.date} small/>
      <div><strong>{s.title}</strong><small>{s.fromChurchList?'Church service · ':''}{s.present} here · {s.absent} absent{s.excused?' · '+s.excused+' excused':''}</small></div>
      {s.mine&&<Tag tone={s.mine==='present'?'success':undefined}>{s.mine==='present'?'You were here':s.mine==='absent'?'Marked absent':'Excused'}</Tag>}
     </div>
     <div className="gg-actions">
      {s.date===data.today&&me.inGroup&&s.mine!=='present'&&<CardAction onClick={()=>{if(me.groupId)void send('attendance.mark',{serviceId:s.id,memberId:me.id,status:'present'});}}><Check size={18}/> I&apos;m here</CardAction>}
      {(me.groupLeader||data.units.some(u=>u.leader))&&<CardAction onClick={()=>setRosterId(s.id)}>Take attendance</CardAction>}
      {hub.canManageServices&&<CardAction onClick={()=>confirm({title:'Remove '+s.title+'?',message:'Its attendance marks are removed with it.',action:'Remove',run:()=>{void send('service.cancel',{serviceId:s.id});}})}>Remove</CardAction>}
     </div>
    </li>)}</ul>:<Empty title={hub.canManageServices?'No services yet. Add one to start taking attendance.':'No services yet. Your group leader adds them here.'}/>}
   </Section>

  </div>
  <Sheet open={newService!==null} title="Add service" onClose={()=>setNewService(null)}>
   {newService&&<form className="gg-form" onSubmit={e=>{e.preventDefault();if(!me.groupId)return;
     const body=newService.church?{groupId:me.groupId,churchServiceId:newService.church}:{groupId:me.groupId,date:newService.date,title:newService.title};
     if(newService.church||newService.title.trim().length>=2)void send('service.create',body).then(ok=>{if(ok)setNewService(null);});}}>
    {(hub.churchServices?.length??0)>0&&<Picker label="From the church services list" value={newService.church} onChange={v=>setNewService({...newService,church:v})}
     options={[{value:'',label:'A group gathering (type it below)'},...(hub.churchServices??[]).map(c=>({value:c.id,label:dayLabel(c.date)+', '+c.title}))]}/>}
    {!newService.church&&<>
     <label className="ui-field">Date<input className="ui-input" type="date" required value={newService.date} onChange={e=>setNewService({...newService,date:e.target.value})}/></label>
     <label className="ui-field">Service<input className="ui-input" required maxLength={80} placeholder="Group prayer meeting" value={newService.title} onChange={e=>setNewService({...newService,title:e.target.value})}/></label>
    </>}
    <button type="submit" className="ui-button" disabled={busy||(!newService.church&&newService.title.trim().length<2)}>Add service</button>
   </form>}
  </Sheet>

  <Sheet open={!!rosterNow} title="Take attendance" onClose={()=>setRosterId(null)}>
   {rosterNow&&<div className="gg-detail">
    <p className="ui-hint">{rosterNow.title} · {dayLabel(rosterNow.date)}. Tap again to clear.</p>
    <ul className="ui-list">{data.members.filter(m=>leads(m.unitId)).map(m=>{const mark=rosterNow.roster.find(r=>r.memberId===m.id)?.status??'';
     return <li key={m.id} className="gg-roster"><strong>{m.name}</strong>
      <Segmented label={'Attendance for '+m.name} value={mark} onChange={v=>{void send('attendance.mark',{serviceId:rosterNow.id,memberId:m.id,status:v===mark?null:v as Attendance},true);}} options={STATUS}/>
     </li>;})}</ul>
   </div>}
  </Sheet>

  <Sheet open={form!==null} title={form?.eventId?'Edit event':'Add event'} onClose={()=>setForm(null)}>
   {form&&<form className="gg-form" onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
    <label className="ui-field">Title<input className="ui-input" required maxLength={80} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <Picker label="Type" value={form.kind} onChange={v=>setForm({...form,kind:v as EventKind})} options={EVENT_KINDS.map(k=>({value:k.key,label:k.label}))}/>
    {!form.eventId&&chatUnits.length>0&&<Picker label="For" value={form.unitId} onChange={v=>setForm({...form,unitId:v})}
     options={[{value:'',label:'Whole group'},...chatUnits.map(u=>({value:u.id,label:u.name+' only'}))]}/>}
    <label className="ui-field">Date<input className="ui-input" type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
    <div className="gg-number-grid">
     <label className="ui-field">Starts (optional)<input className="ui-input" type="time" value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})}/></label>
     <label className="ui-field">Ends (optional)<input className="ui-input" type="time" value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})}/></label>
    </div>
    <label className="ui-field">Place (optional)<input className="ui-input" maxLength={120} value={form.place} onChange={e=>setForm({...form,place:e.target.value})}/></label>
    <label className="ui-field">Details (optional)<textarea className="ui-input" maxLength={500} value={form.details} onChange={e=>setForm({...form,details:e.target.value})}/></label>
    <button type="submit" className="ui-button" disabled={busy||invalid}>Save event</button>
   </form>}
  </Sheet>
 </div>;
}

function EventCard({e,data,send,edit}:{e:GroupEvent;data:Props['data'];send:Props['send'];edit:(e:GroupEvent)=>void}){
 const confirm=useConfirm();
 const when=[e.startTime&&timeLabel(e.startTime)+(e.endTime?' to '+timeLabel(e.endTime):''),e.unitId?data.units.find(u=>u.id===e.unitId)?.name:null].filter(Boolean).join(' · ');
 return <li className="ui-glass gg-post gg-event">
  <div className="gg-entry-head"><DateBlock day={e.date} small/>
   <div><strong>{e.title}</strong><small>{kindLabel(e.kind)}{when?' · '+when:''}</small></div></div>
  {e.place&&<p className="gg-place"><MapPin size={16}/> {e.place}</p>}
  {e.details&&<p className="gg-pre">{e.details}</p>}
  <p className="ui-hint">{e.going?e.going+' going: '+e.goingNames.join(', '):'No one has said yes yet'}{e.maybe?' · '+e.maybe+' maybe':''}</p>
  <div className="gg-post-foot">
   <Segmented label={'Are you going to '+e.title} value={e.mine??''} onChange={v=>{void send('rsvp',{eventId:e.id,answer:v===e.mine?null:v as Rsvp},true);}}
    options={[['going','Going'],['maybe','Maybe'],['no','No']] as const}/>
   {e.canEdit&&<div className="gg-post-actions"><button type="button" className="ui-text-action" onClick={()=>edit(e)}>Edit</button>
    <button type="button" className="ui-text-action" onClick={()=>confirm({title:'Cancel '+e.title+'?',message:'It is removed from the group calendar.',action:'Cancel event',run:()=>{void send('event.cancel',{eventId:e.id,expectedVersion:e.version});}})}>Cancel event</button></div>}
  </div>
 </li>;
}
