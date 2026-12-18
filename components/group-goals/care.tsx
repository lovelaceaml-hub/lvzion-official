'use client';
/**
 * Prayer, care and follow-ups. Since the group merge (og-d02 b) the old Gospel Planning Member Updates are
 * follow-ups here: a leaders-only follow-up is seen only by the group's leaders over it and the person
 * assigned, and only such a leader may be assigned to it.
 */
import {useRef,useState} from 'react';
import Picker from '../picker';
import {CardAction,Empty,Section,Sheet,useConfirm} from './kit';
import {Heart,Plus} from '../home-icons';
import {Row,IconBox,Segmented,Tag,initialsOf} from '../ui-kit';
import {CARE_KINDS,type CareItem,type CareKind} from '../../lib/group-goals/contract';
import {whenPosted,type Props} from './shared';
import {PrayerTopicPanel} from './prayer-topic';

type Form={careId:string|null;expectedVersion:number|null;kind:CareKind;aboutMemberId:string;title:string;details:string;visibility:'group'|'leaders'};
const kindLabel=(k:CareKind)=>CARE_KINDS.find(c=>c.key===k)!.label;

export default function Care({data,send,busy,prayersEnabled=false}:Props&{prayersEnabled?:boolean}){
 const hub=data.hub,me=data.me;
 const [show,setShow]=useState<'open'|'done'>('open'),[form,setForm]=useState<Form|null>(null);
 const [prayer,setPrayer]=useState<{id:string;version:number;mode:'counts'|'replies'}|null>(null);
 const list=hub.care.filter(c=>c.status===show);
 const opener=useRef<HTMLButtonElement|null>(null);
 const canReply=me.inGroup||me.groupLeader;
 const selected=prayersEnabled&&prayer&&(prayer.mode!=='replies'||canReply)?
  list.find(c=>c.id===prayer.id&&c.version===prayer.version&&c.kind==='prayer'&&c.visibility==='group'):undefined;
 const selectedMode=selected&&prayer?prayer.mode:null;
 function closePrayer(){setPrayer(null);opener.current?.focus();}
 const others=data.members.filter(m=>!m.self);
 const confirm=useConfirm();

 function start(kind:CareKind){setForm({careId:null,expectedVersion:null,kind,aboutMemberId:'',title:'',details:'',visibility:kind==='prayer'?'group':'leaders'});}
 function edit(c:CareItem){setForm({careId:c.id,expectedVersion:c.version,kind:c.kind,aboutMemberId:c.aboutMemberId??'',title:c.title,details:c.details??'',visibility:c.visibility});}
 async function save(){
  if(!form||!me.groupId)return;
  if(await send('care.save',{careId:form.careId,expectedVersion:form.expectedVersion,groupId:me.groupId,kind:form.kind,aboutMemberId:form.aboutMemberId||null,
   title:form.title,details:form.details.trim()||null,visibility:form.visibility}))setForm(null);
 }

 return <div className="gg-stack">
  <div className="gg-actions">
   <button type="button" className="ui-button" disabled={busy} onClick={()=>start('prayer')}>{prayersEnabled?'Set a prayer topic':'Prayer request'} <Plus size={20}/></button>
   <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>start('visit')}>Follow-up <Plus size={20}/></button>
  </div>
  {hub.missedRecently.length>0&&<Section title="Missed the last two services" note="Only you and other leaders over them see this.">
   <ul className="ui-list">{hub.missedRecently.map(m=><li key={m.memberId}>
    <Row lead={<IconBox round>{initialsOf(m.name)}</IconBox>} title={m.name} detail="Consider a call or visit"
     end={<button type="button" className="ui-text-action" onClick={()=>setForm({careId:null,expectedVersion:null,kind:'call',aboutMemberId:m.memberId,title:'Check in with '+m.name,details:'',visibility:'leaders'})}>Add follow-up</button>}/>
   </li>)}</ul>
  </Section>}
  <Segmented label="Show" value={show} onChange={view=>{setShow(view);setPrayer(null);}} options={[['open','Open'],['done','Done']] as const}/>
  {list.length?<div className="gg-prayer-layout" data-prayer-open={selected?'true':undefined}>
   <ul className="gg-feed gg-posts" role="list">{list.map((c,index)=>{
   const sharedPrayer=prayersEnabled&&c.kind==='prayer'&&c.visibility==='group';
   const active=selected?.id===c.id?selectedMode:null;
   function toggle(mode:'counts'|'replies',button:HTMLButtonElement){
    opener.current=button;
    setPrayer(active===mode?null:{id:c.id,version:c.version,mode});
   }
   return <li key={c.id} className="ui-glass gg-post" data-kind={c.kind} style={selected?{order:index*2}:undefined}>
   <div className="gg-entry-head">
    <IconBox round>{c.kind==='prayer'?<Heart size={18}/>:initialsOf(c.aboutName??c.createdByName)}</IconBox>
    <div><strong>{c.title}</strong><small>{sharedPrayer?'Prayer topic':kindLabel(c.kind)} · {c.createdById===me.id?'You':c.createdByName} · {whenPosted(c.createdAt)}</small></div>
    {c.visibility==='leaders'&&<Tag>Leaders only</Tag>}
    {sharedPrayer&&c.status==='done'&&<Tag tone="success">Answered</Tag>}
   </div>
   {c.aboutName&&<p className="gg-entry-summary">About {c.aboutName}</p>}
   {c.details&&<p className="gg-pre">{c.details}</p>}
   {c.kind!=='prayer'&&<p className="ui-hint">{c.assigneeName?'Following up: '+(c.assigneeId===me.id?'you':c.assigneeName):'No one assigned yet'}</p>}
   <div className="gg-post-foot">
    {sharedPrayer?<div className="gg-prayer-actions">
     <button className="ui-button ui-button-secondary gg-small-action" type="button" aria-expanded={active==='counts'}
      aria-controls={active?'prayer-panel-'+c.id:undefined} onClick={event=>toggle('counts',event.currentTarget)}>Prayer counts</button>
     {canReply&&<button className="ui-text-action" type="button" aria-expanded={active==='replies'}
      aria-controls={active?'prayer-panel-'+c.id:undefined} onClick={event=>toggle('replies',event.currentTarget)}>Reply</button>}
    </div>:c.kind==='prayer'?<div className="gg-reactions"><button type="button" aria-pressed={c.praying.mine.includes('amen')}
     onClick={()=>{void send('care.pray',{careId:c.id,on:!c.praying.mine.includes('amen')},true);}} aria-label={'Praying, '+c.praying.amen}>
     <span aria-hidden="true">Praying</span><span>{c.praying.amen||''}</span></button></div>:<span/>}
    <div className="gg-post-actions">
     {c.canAssign&&c.kind!=='prayer'&&<div className="gg-assign"><Picker label={'Assign '+c.title} hideLabel value={c.assigneeId??''} placeholder="Assign…"
      onChange={v=>{void send('care.assign',{careId:c.id,expectedVersion:c.version,assigneeId:v||null});}}
      options={[{value:'',label:'No one'},...(c.visibility==='leaders'?(c.leaders??[]).map(m=>({value:m.id,label:m.id===me.id?'Me':m.name})):data.members.map(m=>({value:m.id,label:m.self?'Me':m.name})))]}/></div>}
     {c.canComplete&&<button type="button" className="ui-text-action" onClick={()=>{void send('care.status',{careId:c.id,expectedVersion:c.version,status:c.status==='open'?'done':'open'});}}>{c.status==='open'?(c.kind==='prayer'?'Answered':'Done'):'Reopen'}</button>}
     {c.canEdit&&<button type="button" className="ui-text-action" onClick={()=>edit(c)}>Edit</button>}
     {c.canEdit&&<button type="button" className="ui-text-action" onClick={()=>confirm({title:'Remove this?',message:'It will no longer show for your group.',action:'Remove',run:()=>{void send('care.remove',{careId:c.id,expectedVersion:c.version});}})}>Remove</button>}
    </div>
   </div>
  </li>;})}</ul>
  {selected&&selectedMode&&<PrayerTopicPanel key={[me.id,me.groupId,me.unitId,me.inGroup,me.groupLeader,selected.id,selected.version,selectedMode].join('/')}
   topic={selected} mode={selectedMode} order={list.indexOf(selected)*2+1} close={closePrayer}/>}
  </div>:<Empty title={show==='open'?'Nothing open. Share a prayer request, or add a follow-up when someone needs a visit or a call.':'Nothing finished in the last 30 days.'}/>}

  <Sheet open={form!==null} title={form?.careId?'Edit':form?.kind==='prayer'?'Prayer request':'Follow-up'} onClose={()=>setForm(null)}>
   {form&&<form className="gg-form" onSubmit={e=>{e.preventDefault();if(form.title.trim().length>=2)void save();}}>
    <Picker label="Type" value={form.kind} onChange={v=>setForm({...form,kind:v as CareKind})} options={CARE_KINDS.map(k=>({value:k.key,label:k.label}))}/>
    <Picker label="About a member (optional)" value={form.aboutMemberId} onChange={v=>setForm({...form,aboutMemberId:v})}
     options={[{value:'',label:'No one in particular'},...others.map(m=>({value:m.id,label:m.name}))]}/>
    <label className="ui-field">Title<input className="ui-input" required maxLength={120} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    <label className="ui-field">Details (optional)<textarea className="ui-input" maxLength={500} value={form.details} onChange={e=>setForm({...form,details:e.target.value})}/></label>
    <Picker label="Who can see it" value={form.visibility} onChange={v=>setForm({...form,visibility:v as 'group'|'leaders'})}
     options={[{value:'group',label:'Everyone in the group'},{value:'leaders',label:'Only leaders (and the leader assigned)'}]}/>
    {form.visibility==='leaders'&&<p className="ui-hint">Keep private details here, not in the Gospel plan. Only leaders over this person see it.</p>}
    <button type="submit" className="ui-button" disabled={busy||form.title.trim().length<2}>Save</button>
    {form.careId&&<div className="gg-actions"><CardAction onClick={()=>setForm(null)}>Cancel</CardAction></div>}
   </form>}
  </Sheet>
 </div>;
}
