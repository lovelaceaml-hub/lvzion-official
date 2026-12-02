'use client';
import {useEffect,useState} from 'react';
import {CardAction,DateBlock,Empty,Section,Sheet} from '../gospel-planning/shared';
import {CalendarDays,Check,MapPin,Plus} from '../home-icons';
import {Segmented,Tag} from '../ui-kit';
import {EVENT_KINDS,dayLabel,timeLabel,type Attendance,type EventKind,type GroupEvent,type Rsvp,type Service} from '../../lib/group-goals/contract';
import type {Props} from './shared';

type Form={eventId:string|null;expectedVersion:number|null;unitId:string;kind:EventKind;title:string;date:string;startTime:string;endTime:string;place:string;details:string};
const kindLabel=(k:EventKind)=>EVENT_KINDS.find(e=>e.key===k)!.label;
const STATUS:[Attendance,string][]=[['present','Here'],['absent','Absent'],['excused','Excused']];

export default function Calendar({data,send,busy}:Props){
 const hub=data.hub,me=data.me;
 const [form,setForm]=useState<Form|null>(null),[roster,setRoster]=useState<Service|null>(null),[newService,setNewService]=useState<{date:string;title:string}|null>(null);
 useEffect(()=>{setForm(null);setRoster(null);setNewService(null);},[me.groupId,me.unitId]);
 // A form belongs to the group it was opened in: if the group changes (a move or the group switcher), close it unsaved.
 const upcoming=hub.events.filter(e=>e.date>=data.today),recent=hub.events.filter(e=>e.date<data.today).reverse();
 const chatUnits=data.units.filter(u=>u.canChat);
 const leads=(unitId:string|null)=>me.groupLeader||Boolean(unitId&&data.units.find(u=>u.id===unitId)?.leader);
 const rosterNow=roster?hub.services.find(s=>s.id===roster.id)??roster:null;

 function start(){setForm({eventId:null,expectedVersion:null,unitId:'',kind:'preaching',title:'',date:data.today,startTime:'',endTime:'',place:'',details:''});}
 function edit(e:GroupEvent){setForm({eventId:e.id,expectedVersion:e.version,unitId:e.unitId??'',kind:e.kind,title:e.title,date:e.date,startTime:e.startTime??'',endTime:e.endTime??'',place:e.place??'',details:e.details??''});}
 async function save(){
  if(!form||!me.groupId)return;
  if(await send('event.save',{eventId:form.eventId,expectedVersion:form.expectedVersion,groupId:me.groupId,unitId:form.unitId||null,kind:form.kind,title:form.title,date:form.date,
   startTime:form.startTime||null,endTime:form.endTime||null,place:form.place.trim()||null,details:form.details.trim()||null}))setForm(null);
 }
 const invalid=!form||form.title.trim().length<2||!form.date||(Boolean(form.endTime)&&(!form.startTime||form.endTime<=form.startTime));

 function EventCard({e}:{e:GroupEvent}){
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
     <button type="button" className="ui-text-action" onClick={()=>{if(window.confirm('Cancel '+e.title+'?'))void send('event.cancel',{eventId:e.id,expectedVersion:e.version});}}>Cancel event</button></div>}
   </div>
  </li>;
 }

 return <div className="gp-tab-body">
  {me.groupId&&<button type="button" className="ui-button" disabled={busy} onClick={start}>Add event <Plus size={20}/></button>}
  <Section title="Coming up" note="Preaching outings, meetings, studies and fellowship.">
   {upcoming.length?<ul className="gg-feed">{upcoming.map(e=><EventCard key={e.id} e={e}/>)}</ul>
    :<Empty icon={<CalendarDays/>} title="Nothing scheduled">Add the next preaching outing or meeting so everyone can plan.</Empty>}
  </Section>
  {recent.length>0&&<Section title="This past week"><ul className="gg-feed">{recent.map(e=><EventCard key={e.id} e={e}/>)}</ul></Section>}

  <Section title="Attendance" note={hub.canManageServices?'Add a service, then mark who came.':'Leaders record attendance. Check yourself in on the day.'}
   action={hub.canManageServices?<CardAction onClick={()=>setNewService({date:data.today,title:''})}>Add service</CardAction>:undefined}>
   {hub.services.length?<ul className="ui-list">{hub.services.map(s=><li key={s.id} className="gg-service">
    <div className="gg-entry-head"><DateBlock day={s.date} small/>
     <div><strong>{s.title}</strong><small>{s.present} here · {s.absent} absent{s.excused?' · '+s.excused+' excused':''}</small></div>
     {s.mine&&<Tag tone={s.mine==='present'?'success':undefined}>{s.mine==='present'?'You were here':s.mine==='absent'?'Marked absent':'Excused'}</Tag>}
    </div>
    <div className="gp-actions">
     {s.date===data.today&&me.inGroup&&s.mine!=='present'&&<CardAction onClick={()=>{if(me.groupId)void send('attendance.mark',{serviceId:s.id,memberId:me.id,status:'present'});}}><Check size={18}/> I&apos;m here</CardAction>}
     {(me.groupLeader||data.units.some(u=>u.leader))&&<CardAction onClick={()=>setRoster(s)}>Take attendance</CardAction>}
     {hub.canManageServices&&<CardAction onClick={()=>{if(window.confirm('Remove '+s.title+'?'))void send('service.cancel',{serviceId:s.id});}}>Remove</CardAction>}
    </div>
   </li>)}</ul>:<Empty icon={<Check/>} title="No services recorded">{hub.canManageServices?'Add a service to start taking attendance.':'Your group leader adds services here.'}</Empty>}
  </Section>

  <Sheet open={newService!==null} title="Add service" onClose={()=>setNewService(null)}>
   {newService&&<form className="gp-form" onSubmit={e=>{e.preventDefault();if(me.groupId&&newService.title.trim().length>=2)void send('service.create',{groupId:me.groupId,date:newService.date,title:newService.title}).then(ok=>{if(ok)setNewService(null);});}}>
    <label className="ui-field">Date<input className="ui-input" type="date" required value={newService.date} onChange={e=>setNewService({...newService,date:e.target.value})}/></label>
    <label className="ui-field">Service<input className="ui-input" required maxLength={80} placeholder="Sabbath morning service" value={newService.title} onChange={e=>setNewService({...newService,title:e.target.value})}/></label>
    <button type="submit" className="ui-button" disabled={busy||newService.title.trim().length<2}>Add service</button>
   </form>}
  </Sheet>

  <Sheet open={rosterNow!==null} title="Take attendance" onClose={()=>setRoster(null)}>
   {rosterNow&&<div className="gg-detail">
    <p className="ui-hint">{rosterNow.title} · {dayLabel(rosterNow.date)}. Tap again to clear.</p>
    <ul className="ui-list">{data.members.filter(m=>leads(m.unitId)).map(m=>{const mark=rosterNow.roster.find(r=>r.memberId===m.id)?.status??'';
     return <li key={m.id} className="gg-roster"><strong>{m.name}</strong>
      <Segmented label={'Attendance for '+m.name} value={mark} onChange={v=>{void send('attendance.mark',{serviceId:rosterNow.id,memberId:m.id,status:v===mark?null:v as Attendance},true);}} options={STATUS}/>
     </li>;})}</ul>
   </div>}
  </Sheet>

  <Sheet open={form!==null} title={form?.eventId?'Edit event':'Add event'} onClose={()=>setForm(null)}>
   {form&&<form className="gp-form" onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
    <label className="ui-field">Title<input className="ui-input" required maxLength={80} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <label className="ui-field">Type<select className="ui-input" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as EventKind})}>
     {EVENT_KINDS.map(k=><option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
    {!form.eventId&&chatUnits.length>0&&<label className="ui-field">For<select className="ui-input" value={form.unitId} onChange={e=>setForm({...form,unitId:e.target.value})}>
     <option value="">Whole group</option>{chatUnits.map(u=><option key={u.id} value={u.id}>{u.name} only</option>)}</select></label>}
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
