'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {FrameControls} from '../app-frame';
import {Bell,Plus,X} from '../home-icons';
import {EmptyState,PageHeading,Tag} from '../ui-kit';
import {isLink,parseWorkspace,type Item,type Workspace} from '../../lib/announcements/contract';
import './announcements.css';

type Form={title:string;body:string;link:string;public:boolean;endsOn:string;requestId:string};
const blank=():Form=>({title:'',body:'',link:'',public:true,endsOn:'',requestId:crypto.randomUUID()});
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

export default function AnnouncementsWorkspace(){
 const [data,setData]=useState<Workspace|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [form,setForm]=useState<Form|null>(null),[formError,setFormError]=useState('');
 const sheet=useRef<HTMLDialogElement>(null);
 const load=useCallback(async()=>{
  setError('');
  try{setData(parseWorkspace(await readJSON(await fetch('/api/announcements',{cache:'no-store'}))));}
  catch(e){setError(e instanceof Error?e.message:'Announcements could not be loaded.');}
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const node=sheet.current;if(form&&!node?.open)node?.showModal();if(!form&&node?.open)node.close();},[form]);

 async function send(input:Record<string,unknown>){
  setBusy(true);
  try{
   await readJSON(await fetch('/api/announcements/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),...input})}));
   await load();return true;
  }finally{setBusy(false);}
 }
 async function save(){
  if(!form)return;setFormError('');
  try{if(await send({op:'post',requestId:form.requestId,title:form.title,body:form.body||null,link:form.link||null,public:form.public,endsOn:form.endsOn||null}))setForm(null);}
  catch(e){setFormError(e instanceof Error?e.message:'The announcement could not be posted.');}
 }
 async function remove(item:Item){
  if(!window.confirm(`Remove "${item.title}"? Members will no longer see it.`))return;
  try{await send({op:'remove',id:item.id});}catch(e){setError(e instanceof Error?e.message:'The announcement could not be removed.');}
 }
 const controls=useMemo(()=>({left:{label:'Announcements',icon:'bell' as const,active:true},right:{label:'Refresh',icon:'clock' as const,disabled:busy,onClick:()=>void load()}}),[busy,load]);
 const edit=(patch:Partial<Form>)=>setForm(f=>f&&{...f,...patch,requestId:crypto.randomUUID()});
 const linkBad=Boolean(form?.link.trim())&&!isLink(form!.link.trim());
 const invalid=!form||!form.title.trim()||form.title.trim().length>120||form.body.length>1000||linkBad||(Boolean(form.endsOn)&&Boolean(data?.today)&&form.endsOn<data!.today);

 return <div className="ui-page an-page">
  <FrameControls title="Announcements" module="announcements" {...controls}/>
  <main className="ui-main ui-narrow">
   <PageHeading eyebrow="For every member" title="Announcements" lede="Church notices, newest first."/>
   {error&&<p className="ui-notice" data-tone="danger" role="alert">{error}</p>}
   {!data&&!error&&<p className="ui-hint" role="status">Loading announcements…</p>}
   {data&&(data.items.length?<>
    <h2 className="ui-section-title">Current</h2>
    <ul className="an-list">{data.items.map(item=><li key={item.id} className="an-item">
     <div className="an-head"><strong>{item.title}</strong><span>{posted(item.createdAt)}</span></div>
     {item.body&&<p className="an-body">{item.body}</p>}
     {item.link&&<a className="ui-link an-link" href={item.link} target="_blank" rel="noopener noreferrer">Open link</a>}
     <div className="an-meta">
      {item.endsOn&&<span>Until {day(item.endsOn)}</span>}
      {data.canPost&&(item.public?<Tag>On phone widgets</Tag>:<Tag>Members only</Tag>)}
      {item.canRemove&&<button type="button" className="ui-button ui-button-quiet an-remove" disabled={busy} onClick={()=>void remove(item)}>Remove</button>}
     </div>
    </li>)}</ul></>
    :<EmptyState icon={<Bell/>} title="No announcements">{data.canPost?'Post one and every member sees it here.':'New announcements will show here.'}</EmptyState>)}
  </main>
  {data?.canPost&&<div className="ui-primary-dock"><button type="button" className="ui-button" disabled={busy} onClick={()=>{setFormError('');setForm(blank());}}><Plus size={20}/>New announcement</button></div>}

  <dialog ref={sheet} className="ui-sheet an-sheet" aria-label="New announcement" onClose={()=>{if(!busy)setForm(null);}}>
   {form&&<div className="ui-sheet-body">
    <header className="an-sheet-head"><h2>New announcement</h2><button type="button" className="an-close" aria-label="Close new announcement" disabled={busy} onClick={()=>setForm(null)}><X size={20}/></button></header>
    {formError&&<p className="ui-notice" data-tone="danger" role="alert">{formError}</p>}
    <form onSubmit={e=>{e.preventDefault();if(!invalid)void save();}}>
     <label className="ui-field">Title<input className="ui-input" required maxLength={120} value={form.title} onChange={e=>edit({title:e.target.value})}/></label>
     <label className="ui-field">Message (optional)<textarea className="ui-input" rows={4} maxLength={1000} value={form.body} onChange={e=>edit({body:e.target.value})}/></label>
     <label className="ui-field">Link (optional)<input className="ui-input" type="url" inputMode="url" placeholder="https://" maxLength={500} value={form.link} onChange={e=>edit({link:e.target.value})}/>{linkBad&&<span className="ui-hint">Use a link that starts with https://</span>}</label>
     <label className="ui-field">Last day (optional)<input className="ui-input" type="date" min={data?.today} value={form.endsOn} onChange={e=>edit({endsOn:e.target.value})}/></label>
     <label className="an-check"><input type="checkbox" checked={form.public} onChange={e=>edit({public:e.target.checked})}/><span><strong>Show on phone widgets</strong><small>Anyone with the widget feed address can read it. Leave this off for members-only news.</small></span></label>
     <button type="submit" className="ui-button ui-button-block" disabled={busy||invalid}>{busy?'Posting…':'Post announcement'}</button>
    </form>
   </div>}
  </dialog>
 </div>;
}
