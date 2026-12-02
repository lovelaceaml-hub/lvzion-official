'use client';
import {useEffect,useState} from 'react';
import {CardAction,Empty,Section,Sheet} from '../gospel-planning/shared';
import {Heart,Plus,ShieldCheck} from '../home-icons';
import {Row,IconBox,Segmented,Tag,initialsOf} from '../ui-kit';
import {CARE_KINDS,type CareItem,type CareKind} from '../../lib/group-goals/contract';
import {whenPosted,type Props} from './shared';

type Form={careId:string|null;expectedVersion:number|null;kind:CareKind;aboutMemberId:string;title:string;details:string;visibility:'group'|'leaders'};
const kindLabel=(k:CareKind)=>CARE_KINDS.find(c=>c.key===k)!.label;

export default function Care({data,send,busy}:Props){
 const hub=data.hub,me=data.me;
 const [show,setShow]=useState<'open'|'done'>('open'),[form,setForm]=useState<Form|null>(null);
 const list=hub.care.filter(c=>c.status===show);
 // A form belongs to the group it was opened in: if the group changes (a move or the group switcher), close it unsaved.
 useEffect(()=>{setForm(null);},[me.groupId,me.unitId]);
 const others=data.members.filter(m=>!m.self);

 function start(kind:CareKind){setForm({careId:null,expectedVersion:null,kind,aboutMemberId:'',title:'',details:'',visibility:kind==='prayer'?'group':'leaders'});}
 function edit(c:CareItem){setForm({careId:c.id,expectedVersion:c.version,kind:c.kind,aboutMemberId:c.aboutMemberId??'',title:c.title,details:c.details??'',visibility:c.visibility});}
 async function save(){
  if(!form||!me.groupId)return;
  if(await send('care.save',{careId:form.careId,expectedVersion:form.expectedVersion,groupId:me.groupId,kind:form.kind,aboutMemberId:form.aboutMemberId||null,
   title:form.title,details:form.details.trim()||null,visibility:form.visibility}))setForm(null);
 }

 return <div className="gp-tab-body">
  <div className="gp-actions">
   <button type="button" className="ui-button" disabled={busy} onClick={()=>start('prayer')}>Prayer request <Plus size={20}/></button>
   <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>start('visit')}>Care need <Plus size={20}/></button>
  </div>
  {hub.missedRecently.length>0&&<Section title="Missed the last two services" note="Only you and other leaders over them see this.">
   <ul className="ui-list">{hub.missedRecently.map(m=><li key={m.memberId}>
    <Row lead={<IconBox round>{initialsOf(m.name)}</IconBox>} title={m.name} detail="Consider a call or visit"
     end={<button type="button" className="ui-text-action" onClick={()=>setForm({careId:null,expectedVersion:null,kind:'call',aboutMemberId:m.memberId,title:'Check in with '+m.name,details:'',visibility:'leaders'})}>Add care need</button>}/>
   </li>)}</ul>
  </Section>}
  <Segmented label="Show" value={show} onChange={setShow} options={[['open','Open'],['done','Done']] as const}/>
  {list.length?<ul className="gg-feed gg-posts">{list.map(c=><li key={c.id} className="ui-glass gg-post" data-kind={c.kind}>
   <div className="gg-entry-head">
    <IconBox round>{c.kind==='prayer'?<Heart size={18}/>:initialsOf(c.aboutName??c.createdByName)}</IconBox>
    <div><strong>{c.title}</strong><small>{kindLabel(c.kind)} · {c.createdById===me.id?'You':c.createdByName} · {whenPosted(c.createdAt)}</small></div>
    {c.visibility==='leaders'&&<Tag>Leaders only</Tag>}
   </div>
   {c.aboutName&&<p className="gg-entry-summary">About {c.aboutName}</p>}
   {c.details&&<p className="gg-pre">{c.details}</p>}
   {c.kind!=='prayer'&&<p className="ui-hint">{c.assigneeName?'Following up: '+(c.assigneeId===me.id?'you':c.assigneeName):'No one assigned yet'}</p>}
   <div className="gg-post-foot">
    {c.kind==='prayer'?<div className="gg-reactions"><button type="button" aria-pressed={c.praying.mine.includes('amen')}
     onClick={()=>{void send('care.pray',{careId:c.id,on:!c.praying.mine.includes('amen')},true);}} aria-label={'Praying, '+c.praying.amen}>
     <span aria-hidden="true">Praying</span><span>{c.praying.amen||''}</span></button></div>:<span/>}
    <div className="gg-post-actions">
     {c.canAssign&&c.kind!=='prayer'&&<label className="gg-assign"><span className="ui-visually-hidden">Assign {c.title}</span>
      <select className="ui-input" value={c.assigneeId??''} onChange={e=>{void send('care.assign',{careId:c.id,expectedVersion:c.version,assigneeId:e.target.value||null});}}>
       <option value="">Assign…</option>{data.members.map(m=><option key={m.id} value={m.id}>{m.self?'Me':m.name}</option>)}</select></label>}
     {c.canComplete&&<button type="button" className="ui-text-action" onClick={()=>{void send('care.status',{careId:c.id,expectedVersion:c.version,status:c.status==='open'?'done':'open'});}}>{c.status==='open'?(c.kind==='prayer'?'Answered':'Done'):'Reopen'}</button>}
     {c.canEdit&&<button type="button" className="ui-text-action" onClick={()=>edit(c)}>Edit</button>}
     {c.canEdit&&<button type="button" className="ui-text-action" onClick={()=>{if(window.confirm('Remove this?'))void send('care.remove',{careId:c.id,expectedVersion:c.version});}}>Remove</button>}
    </div>
   </div>
  </li>)}</ul>:<div className="ui-glass gp-card"><Empty icon={<ShieldCheck/>} title={show==='open'?'Nothing open':'Nothing finished in the last 30 days'}>
   {show==='open'?'Share a prayer request, or let leaders know someone needs a visit or a call.':''}</Empty></div>}

  <Sheet open={form!==null} title={form?.careId?'Edit':form?.kind==='prayer'?'Prayer request':'Care need'} onClose={()=>setForm(null)}>
   {form&&<form className="gp-form" onSubmit={e=>{e.preventDefault();if(form.title.trim().length>=2)void save();}}>
    <label className="ui-field">Type<select className="ui-input" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as CareKind})}>
     {CARE_KINDS.map(k=><option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
    <label className="ui-field">About a member (optional)<select className="ui-input" value={form.aboutMemberId} onChange={e=>setForm({...form,aboutMemberId:e.target.value})}>
     <option value="">No one in particular</option>{others.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    <label className="ui-field">Title<input className="ui-input" required maxLength={120} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <label className="ui-field">Details (optional)<textarea className="ui-input" maxLength={500} value={form.details} onChange={e=>setForm({...form,details:e.target.value})}/></label>
    <label className="ui-field">Who can see it<select className="ui-input" value={form.visibility} onChange={e=>setForm({...form,visibility:e.target.value as 'group'|'leaders'})}>
     <option value="group">Everyone in the group</option><option value="leaders">Only leaders (and anyone assigned)</option></select></label>
    <button type="submit" className="ui-button" disabled={busy||form.title.trim().length<2}>Save</button>
    {form.careId&&<div className="gp-actions"><CardAction onClick={()=>setForm(null)}>Cancel</CardAction></div>}
   </form>}
  </Sheet>
 </div>;
}
