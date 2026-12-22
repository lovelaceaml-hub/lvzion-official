'use client';
/**
 * Announcements (one app plan, Announcements tab): Pinned, then Latest, then (for the people who look after
 * them) notices that start later. Members see only notices aimed at them; the database decides that on every
 * read. Managers post to anyone; group leaders post to their own group and its units. Public and TV are
 * separate switches, never pre-ticked, for notices to everyone.
 */
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {FrameControls} from '../app-frame';
import {Bell,Plus,X} from '../home-icons';
import Picker from '../picker';
import {EmptyState,PageHeading,Tag} from '../ui-kit';
import {needsHold} from '../../lib/public-kit/hold';
import {audienceLabel,audienceOptions,isLink,newRequestId,parseWorkspace,type AudienceKind,type Item,type Workspace} from '../../lib/announcements/contract';
import './announcements.css';

type Form={title:string;body:string;link:string;to:string;public:boolean;onTv:boolean;pinned:boolean;startsOn:string;endsOn:string;requestId:string};
async function readJSON(response:Response){
 let data:unknown;try{data=await response.json();}catch{throw Error('The server response could not be read. Refresh and try again.');}
 if(!response.ok){const p=data as {error?:unknown};throw Error(typeof p?.error==='string'?p.error:'The request could not be completed.');}
 return data;
}
function day(value:string,opts:Intl.DateTimeFormatOptions={weekday:'short',month:'short',day:'numeric'}){
 return new Intl.DateTimeFormat(undefined,{...opts,timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
}
function posted(value:string){
 const d=new Date(value);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'America/Los_Angeles'}).format(d);
}
const split=(to:string)=>{const [kind,id]=to.split(':');return {kind:kind as AudienceKind,id:id||null};};

function Sheet({open,title,busy,onClose,children}:{open:boolean;title:string;busy:boolean;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const node=ref.current;
  if(open&&node&&!node.open){
   node.showModal();
   node.querySelector<HTMLElement>('[data-an-initial-focus]')?.focus();
  }
  if(!open&&node?.open)node.close();
 },[open]);
 return <dialog ref={ref} className="ui-sheet an-sheet" aria-label={title} onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>{if(open)onClose();}}>
  {open&&<div className="ui-sheet-body">
   <header className="an-sheet-head"><h2>{title}</h2><button type="button" className="an-close" aria-label={'Close '+title.toLowerCase()} disabled={busy} onClick={onClose}><X size={20}/></button></header>
   {children}
  </div>}
 </dialog>;
}

function Notice({item,today,manager,busy,acknowledging,ackError,onAcknowledge,onPin,onRemove,onRelease}:{
 item:Item;today:string;manager:boolean;busy:boolean;acknowledging:boolean;ackError:string;
 onAcknowledge:(item:Item)=>void;onPin:(item:Item)=>void;onRemove:(item:Item)=>void;onRelease:(item:Item)=>void;
}){
 const later=Boolean(item.startsOn&&item.startsOn>today);
 const titleId='notice-title-'+item.id;
 return <li className="an-item" id={'notice-'+item.id} tabIndex={-1}>
  <strong className="an-title" id={titleId}>{item.title}</strong>
  <div className="an-meta">
   <span>{audienceLabel({...item,public:item.public&&!later&&!item.held})}</span>
   <time dateTime={item.createdAt}>{posted(item.createdAt)}</time>
   {later&&<span>Starts {day(item.startsOn!)}</span>}
   {item.endsOn&&<span>Until {day(item.endsOn)}</span>}
   {manager&&item.onTv&&!item.held&&<Tag>{later?'TV scheduled':'On the TV'}</Tag>}
   {item.held&&<Tag tone="warning">Held for review</Tag>}
  </div>
  {item.body&&<p className="an-body">{item.body}</p>}
  {(item.link||item.canAcknowledge||item.canPin||item.canRemove||(manager&&item.acknowledgmentCount!==undefined))&&<div className="an-footer">
   {item.link&&<a className="ui-link an-link" href={item.link} target="_blank" rel="noopener noreferrer" aria-describedby={titleId}>Open link</a>}
   {item.canAcknowledge&&<button type="button" className={`ui-button ${item.acknowledged?'ui-button-quiet':'ui-button-secondary'} an-action`}
    aria-disabled={busy||item.acknowledged||undefined} aria-describedby={titleId}
    onClick={()=>{if(!item.acknowledged)onAcknowledge(item);}}>{item.acknowledged?'Acknowledged':acknowledging?'Saving…':'Got it'}</button>}
   {manager&&item.acknowledgmentCount!==undefined&&<span className="an-ack-status">
    {item.acknowledgmentCount} {item.acknowledgmentCount===1?'acknowledgment':'acknowledgments'}
   </span>}
   {(item.canPin||item.canRemove)&&<span className="an-actions">
    {manager&&item.held&&<button type="button" className="ui-button ui-button-quiet an-action" disabled={busy} onClick={()=>onRelease(item)}>Release</button>}
    {item.canPin&&<button type="button" className="ui-button ui-button-quiet an-action" disabled={busy} aria-pressed={item.pinned} onClick={()=>onPin(item)}>{item.pinned?'Unpin':'Pin'}</button>}
    {item.canRemove&&<button type="button" className="ui-button ui-button-quiet an-action" disabled={busy} onClick={()=>onRemove(item)}>Remove</button>}
   </span>}
  </div>}
  {item.canAcknowledge&&<span role="status" className={ackError&&!item.acknowledged?'an-ack-status':'ui-visually-hidden'}>
   {item.acknowledged?'Acknowledgment saved.':ackError}
  </span>}
 </li>;
}

export default function AnnouncementsWorkspace(){
 const [data,setData]=useState<Workspace|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [form,setForm]=useState<Form|null>(null),[formError,setFormError]=useState('');
 const [removeError,setRemoveError]=useState('');
 const [removing,setRemoving]=useState<Item|null>(null),[removeRequest,setRemoveRequest]=useState('');
 const [acknowledging,setAcknowledging]=useState<string|null>(null);
 const [ackError,setAckError]=useState<{id:string;message:string}|null>(null);
 const [missingNotice,setMissingNotice]=useState(false);
 const loadVersion=useRef(0);
 const noticeTarget=useRef('');
 useEffect(()=>{
  if(!data)return;
  const open=()=>{
   const id=window.location.hash.toLowerCase();
   const noticeLink=/^#notice-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
   const target=noticeLink?document.getElementById(id.slice(1)):null;
   setMissingNotice(noticeLink&&!target);
   if(!target){noticeTarget.current='';return;}
   if(noticeTarget.current===id)return;
   noticeTarget.current=id;
   target.focus({preventScroll:true});
   target.scrollIntoView({block:'start'});
  };
  open();
  window.addEventListener('hashchange',open);
  return()=>window.removeEventListener('hashchange',open);
 },[data]);
 const clearWorkspace=useCallback(()=>{
  loadVersion.current++;
  setData(null);
  setForm(null);
  setRemoving(null);
 },[]);
 const load=useCallback(async(feedback='')=>{
  const version=++loadVersion.current;
  setError('');
  try{
   const response=await fetch('/api/announcements',{cache:'no-store',headers:{'X-LVZ-Announcements-Acknowledgments':'1'}});
   if(version!==loadVersion.current)return;
   if(response.status===401||response.status===403){
    clearWorkspace();
    setError('Announcements are not available for this account.');
    return;
   }
   const next=parseWorkspace(await readJSON(response));
   if(version!==loadVersion.current)return;
   setData(next);
   if(feedback)setError(feedback);
   if(!next.canPost)setForm(null);
   setRemoving(open=>open?next.items.find(item=>item.id===open.id&&item.canRemove)??null:null);
  }catch(e){
   if(version===loadVersion.current)setError(e instanceof Error?e.message:'Announcements could not be loaded.');
  }
 },[clearWorkspace]);
 useEffect(()=>{
  const refresh=()=>{void load();};
  refresh();
  window.addEventListener('focus',refresh);
  return ()=>{
   loadVersion.current++;
   window.removeEventListener('focus',refresh);
  };
 },[load]);

 async function send(input:Record<string,unknown>){
  setBusy(true);
  try{
   await readJSON(await fetch('/api/announcements/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:newRequestId(),...input})}));
   await load();return true;
  }finally{setBusy(false);}
 }
 async function acknowledge(item:Item){
  if(busy||!item.canAcknowledge||item.acknowledged)return;
  setBusy(true);
  setAcknowledging(item.id);
  setAckError(null);
  try{
   const response=await fetch('/api/announcements/command',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({op:'acknowledge',id:item.id})});
   if(response.status===401||response.status===403){
    clearWorkspace();
    setError('Announcements are not available for this account.');
    return;
   }
   if(response.status===404){
    loadVersion.current++;
    setData(current=>current?{...current,items:current.items.filter(notice=>notice.id!==item.id)}:current);
    await load('That announcement is no longer available for acknowledgment.');
    return;
   }
   const receipt=await readJSON(response) as {ok?:boolean;id?:string}|null;
   if(receipt?.ok!==true||receipt.id!==item.id)throw Error('The acknowledgment could not be confirmed.');
   setData(current=>current?{...current,items:current.items.map(notice=>
    notice.id===item.id&&notice.canAcknowledge?{...notice,acknowledged:true}:notice)}:current);
   await load();
  }catch{
   setAckError({id:item.id,message:'Could not confirm. Tap Got it to retry.'});
  }finally{
   setBusy(false);
   setAcknowledging(null);
  }
 }
 const options=useMemo(()=>data?audienceOptions(data):[],[data]);
 const wide=form?.to==='everyone:';
 async function save(){
  if(!form)return;setFormError('');
  try{
   if(await send({op:'post',requestId:form.requestId,title:form.title,body:form.body||null,link:form.link||null,audience:split(form.to),
    public:wide&&form.public,onTv:wide&&form.onTv,pinned:form.pinned,startsOn:form.startsOn||null,endsOn:form.endsOn||null}))setForm(null);
  }catch(e){setFormError(e instanceof Error?e.message:'The announcement could not be posted.');}
 }
 async function release(item:Item){
  try{await send({op:'release',id:item.id});}catch(e){setError(e instanceof Error?e.message:'The announcement could not be released.');}
 }
 async function pin(item:Item){
  try{await send({op:'pin',id:item.id,pinned:!item.pinned});}catch(e){setError(e instanceof Error?e.message:'The announcement could not be changed.');}
 }
 async function remove(){
  if(!removing)return;
  setRemoveError('');
  try{await send({op:'remove',requestId:removeRequest,id:removing.id});setRemoving(null);}
  catch(e){setRemoveError(e instanceof Error?e.message:'Could not remove this announcement. Try again.');}
 }
 const controls=useMemo(()=>({left:{label:'Announcements',icon:'bell' as const,active:true},right:{label:'Refresh',icon:'clock' as const,disabled:busy,onClick:()=>void load()}}),[busy,load]);
 const edit=(patch:Partial<Form>)=>setForm(f=>f&&{...f,...patch,requestId:newRequestId()});
 const linkBad=Boolean(form?.link.trim())&&!isLink(form!.link.trim());
 const today=data?.today??'';
 const datesBad=Boolean(form)&&((Boolean(form!.startsOn)&&form!.startsOn<today)||(Boolean(form!.endsOn)&&form!.endsOn<(form!.startsOn||today)));
 const invalid=!form||!form.title.trim()||form.title.trim().length>120||form.body.length>1000||linkBad||datesBad||!options.some(o=>o.value===form.to);
 const manager=Boolean(data?.canPostEveryone);
 const later=data?.items.filter(i=>i.startsOn&&i.startsOn>today)??[];
 const current=data?.items.filter(i=>!later.includes(i))??[];
 const pinned=current.filter(i=>i.pinned),latest=current.filter(i=>!i.pinned);
 const list=(title:string,items:Item[])=>items.length>0&&<section className="an-section" aria-label={title}>
  <h2 className="ui-section-title">{title}</h2>
  <ul className="an-list">{items.map(item=><Notice key={item.id} item={item} today={today} manager={manager} busy={busy}
    acknowledging={acknowledging===item.id} ackError={ackError?.id===item.id?ackError.message:''}
    onAcknowledge={i=>void acknowledge(i)} onPin={i=>void pin(i)} onRelease={i=>void release(i)} onRemove={i=>{setRemoveError('');setRemoveRequest(newRequestId());setRemoving(i);}}/>)}</ul>
 </section>;

 return <div className="ui-page an-page">
  <FrameControls title="Announcements" module="announcements" {...controls}/>
  <main className="ui-main ui-narrow">
   <PageHeading title="Announcements"/>
   {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
   {data&&!error&&missingNotice&&<p className="ui-notice" role="status">This announcement is no longer available.</p>}
   {!data&&!error&&<p className="ui-hint" role="status">Loading announcements…</p>}
   {data&&(data.items.length?<div className="an-notices">
    {current.length>0&&<div className="an-current" data-paired={pinned.length>0&&latest.length>0||undefined}>
     {list('Pinned',pinned)}{list('Latest',latest)}
    </div>}
    {list('Starting later',later)}
   </div>:<EmptyState icon={<Bell/>} title="No announcements"/>)}
  </main>
  {data?.canPost&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={()=>{setFormError('');
   setForm({title:'',body:'',link:'',to:options[0]?.value??'',public:false,onTv:false,pinned:false,startsOn:'',endsOn:'',requestId:newRequestId()});}}><Plus size={20}/>New announcement</button></div>}

  <Sheet open={Boolean(form)} title="New announcement" busy={busy} onClose={()=>{if(!busy)setForm(null);}}>
   {form&&<>
    <form className="an-form" aria-busy={busy} onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
     <fieldset disabled={busy}>
      <label className="ui-field">Title<input data-an-initial-focus className="ui-input" required maxLength={120} value={form.title} onChange={e=>edit({title:e.target.value})}/></label>
      <label className="ui-field">Message (optional)<textarea className="ui-input" rows={3} maxLength={1000} value={form.body} onChange={e=>edit({body:e.target.value})}/></label>
      <label className="ui-field">Link (optional)<input className="ui-input" type="url" inputMode="url" aria-invalid={linkBad||undefined} aria-describedby={linkBad?'an-link-error':undefined} maxLength={500} value={form.link} onChange={e=>edit({link:e.target.value})}/>{linkBad&&<span id="an-link-error" className="ui-hint">Use an https:// link.</span>}</label>
      <Picker label="Who is it for" disabled={busy} value={form.to} options={options} onChange={to=>edit({to,...(to==='everyone:'?{}:{public:false,onTv:false})})}/>
      <div className="an-dates">
       <label className="ui-field">First day (optional)<input className="ui-input" type="date" aria-describedby={datesBad?'an-date-error':undefined} min={today} value={form.startsOn} onChange={e=>edit({startsOn:e.target.value})}/></label>
       <label className="ui-field">Last day (optional)<input className="ui-input" type="date" aria-describedby={datesBad?'an-date-error':undefined} min={form.startsOn||today} value={form.endsOn} onChange={e=>edit({endsOn:e.target.value})}/></label>
      </div>
      {datesBad&&<p id="an-date-error" className="ui-hint">Start today or later. End on or after the first day.</p>}
      <div className="an-delivery">
       <label className="an-check"><input type="checkbox" checked={form.pinned} onChange={e=>edit({pinned:e.target.checked})}/><span><strong>Pin to the top</strong></span></label>
       {manager&&wide&&<>
        <label className="an-check"><input type="checkbox" checked={form.public} onChange={e=>edit({public:e.target.checked})}/><span><strong>Also show publicly</strong><small>Anyone with the widget feed link can read it.</small></span></label>
        <label className="an-check"><input type="checkbox" checked={form.onTv} onChange={e=>edit({onTv:e.target.checked})}/><span><strong>Show on the church TV</strong><small>Visitors can see it in the lobby.</small></span></label>
       </>}
      </div>
      {manager&&wide&&(form.public||form.onTv)&&needsHold(form.title,form.body,form.link)&&<p className="ui-notice" data-tone="warning" role="status">Members can still read this notice. A manager must release it before it can appear in the public feed or on the TV.</p>}
     </fieldset>
     {formError&&<p className="ui-notice" data-tone="danger" role="alert">{formError}</p>}
     <button type="submit" className="ui-button ui-button-block" disabled={busy||invalid}>{busy?'Posting…':'Post announcement'}</button>
    </form>
   </>}
  </Sheet>

  <Sheet open={Boolean(removing)} title="Remove announcement" busy={busy} onClose={()=>{if(!busy)setRemoving(null);}}>
   {removing&&<div className="an-confirm">
    <p className="an-remove-title">“{removing.title}”</p>
    <p>This notice will disappear for its audience{removing.public?', and phone widgets will drop it within a minute':''}.</p>
    {removeError&&<p className="ui-notice" data-tone="danger" role="alert">{removeError}</p>}
    <div className="an-confirm-actions">
     <button type="button" data-an-initial-focus className="ui-button ui-button-secondary" disabled={busy} onClick={()=>setRemoving(null)}>Keep it</button>
     <button type="button" className="ui-button" data-tone="danger" disabled={busy} onClick={()=>void remove()}>{busy?'Removing…':'Remove'}</button>
    </div>
   </div>}
  </Sheet>
 </div>;
}
