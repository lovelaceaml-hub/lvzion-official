'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {driveLink,type MediaAsset,type MediaEvent} from '../../lib/media-team/model';
import type {MediaCommandData} from '../../lib/media-team/requests';
import {GUIDE_MARKER,GUIDE_MAX_SOURCE,GUIDE_MAX_MOBILE,extractProductionGuide,readGuideSnapshot} from '../../lib/media-team/production-guide.mjs';
import styles from './workspace.module.css';

type Card={title:string;detail:string;time:string;image:string;imageKey?:string;imageRef?:string;beforeRef?:string;link:string};
type Snapshot={format:string;title:string;revision:string;sections:{title:string;cards:Card[]}[]};
type Save=(action:string,data:MediaCommandData,jump?:boolean)=>Promise<void>;
async function compactGuide(snapshot:Snapshot){
 // Work only on the publisher's machine; collaborators never process the original HTML.
 const originals=new Map<Card,string>();
 for(const section of snapshot.sections)for(const card of section.cards)if(card.image)originals.set(card,card.image);
 for(const [width,height,quality] of [[640,360,.78],[480,270,.72],[360,202,.65]]){
  for(const [card,source] of originals){
   const image=new Image();
   image.src=source;
   await image.decode();
   if(image.naturalWidth*image.naturalHeight>25000000)throw Error('Reference image too large.');
   const ratio=Math.min(1,width/image.naturalWidth,height/image.naturalHeight);
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
   canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
   const context=canvas.getContext('2d');
   if(!context)throw Error('Could not prepare thumbnails.');
   context.drawImage(image,0,0,canvas.width,canvas.height);
   card.image=canvas.toDataURL('image/jpeg',quality);
  }
  if(new TextEncoder().encode(JSON.stringify(snapshot)).length<=GUIDE_MAX_MOBILE)return snapshot;
 }
 throw Error('The guide exceeds the mobile viewing limit even after compacting reference stills.');
}
const isGuide=(a:MediaAsset)=>a.metadata?.guideFormat===GUIDE_MARKER&&a.source==='upload'&&a.mime_type==='text/plain';

export default function ProductionGuidePanel({event,assets,manager,save}:{event:MediaEvent;assets:MediaAsset[];manager:boolean;save:Save}){
 const versions=assets.filter(a=>a.event_id===event.id&&isGuide(a)).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
 const [selected,setSelected]=useState('');
 const active=versions.find(a=>a.id===selected)??versions[0];
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [loadedId,setLoadedId]=useState('');
 const [section,setSection]=useState(0);
 const [file,setFile]=useState<File|null>(null);
 const [source,setSource]=useState('');
 const [revision,setRevision]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{setSnapshot(null);setLoadedId('');setSection(0);},[active?.id]);
 async function openGuide(){
  if(!active)return;
  setBusy(true);setFailed(false);setStatus('Loading private guide…');
  try{
   const response=await fetch('/api/media-team/assets/'+encodeURIComponent(active.id),{cache:'no-store',referrerPolicy:'no-referrer'});
   const guide=await readGuideSnapshot(response,active.metadata.guideSnapshotDigest) as Snapshot;
   setSnapshot(guide);setLoadedId(active.id);setSection(0);setStatus('');
  }catch{setFailed(true);setStatus('The private guide could not be loaded. Check access and retry.');}
  finally{setBusy(false);}
 }
 async function publish(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!manager||busy)return;
  const safe=driveLink(source);
  if(!file||file.size>GUIDE_MAX_SOURCE||!safe||!safe.includes('/file/d/')||!revision.trim()||!confirmed){setFailed(true);setStatus('Choose the current guide, exact Drive file link, revision, and confirm the project.');return;}
  setBusy(true);setFailed(false);setStatus('Checking guide data…');
  try{
   const sourceBytes=await file.arrayBuffer();
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',sourceBytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(versions.some(v=>v.metadata?.guideDigest===digest)){setStatus('This exact guide source revision is already published.');return;}
   const snapshot=await compactGuide(extractProductionGuide(new TextDecoder().decode(sourceBytes)) as Snapshot);
   const data=JSON.stringify(snapshot);
   const bytes=new TextEncoder().encode(data);
   if(bytes.length>GUIDE_MAX_MOBILE)throw Error('The viewing snapshot exceeds 5 MB. Reduce reference stills.');
   const snapshotDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   const up=await fetch('/api/media-team/assets/upload-url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event:event.id,filename:'production-guide.txt',mimeType:'text/plain',fileSize:bytes.length,guide:true})});
   const target=await up.json().catch(()=>null) as {signedUrl?:string;storagePath?:string}|null;
   if(!up.ok||!target?.signedUrl||!target.storagePath)throw Error('Could not create a private upload target.');
   setStatus('Uploading private guide snapshot…');
   const put=await fetch(target.signedUrl,{method:'PUT',headers:{'Content-Type':'text/plain'},body:new Blob([bytes],{type:'text/plain'})});
   if(!put.ok)throw Error('Private guide upload failed.');
   await save('asset',{event:event.id,category:'planning',title:'Production guide · '+revision.trim().slice(0,100),source:'upload',mediaKind:'document',storagePath:target.storagePath,mimeType:'text/plain',fileSize:bytes.length,metadata:{guideFormat:GUIDE_MARKER,guideDigest:digest,guideSnapshotDigest:snapshotDigest,guideSource:safe,guideRevision:revision.trim().slice(0,100)}});
   setSelected('');setFile(null);setConfirmed(false);setStatus('Guide revision published. Prior versions remain in history.');
  }catch{setFailed(true);setStatus('Guide could not be published. Check the supported source format and project access.');}
  finally{setBusy(false);}
 }
 const view=loadedId===active?.id?snapshot:null;
 const images=new Map(view?.sections.flatMap(s=>s.cards.filter(c=>c.imageKey&&c.image).map(c=>[c.imageKey!,c.image] as const))??[]);
 const current=active?.id===versions[0]?.id;
 return <div className={styles.stack}>
  <section className={styles.section} aria-label="Production guide">
   <h2>Production guide</h2>
   <p className={styles.hint}>Current published source, visual directions and history. Project tasks and updates remain in their shared app tabs.</p>
   {versions.length===0?<p className={styles.empty}>No guide revision has been published to this project yet.</p>:<>
    <label>Revision<select disabled={busy} value={active?.id??''} onChange={e=>setSelected(e.target.value)}>{versions.map((v,i)=><option key={v.id} value={v.id}>{i===0?'Current · ':'History · '}{typeof v.metadata.guideRevision==='string'?v.metadata.guideRevision:v.title}</option>)}</select></label>
    <p className={styles.metaLine}>{current?'Current published snapshot':'Historical snapshot'} · <time dateTime={active?.created_at}>{active?new Date(active.created_at).toLocaleDateString('en-US',{timeZone:'America/Los_Angeles'}):''}</time>. Drive changes after publication may not be reflected. Last published:</p>
    {active&&typeof active.metadata.guideSource==='string'&&driveLink(active.metadata.guideSource)&&<a className="ui-link" href={driveLink(active.metadata.guideSource)!} target="_blank" rel="noreferrer">Open source in Drive</a>}
    {!view&&<button className="ui-button" type="button" disabled={busy} onClick={()=>void openGuide()}>{busy?'Loading…':'Open in app'}</button>}
   </>}
  </section>
  {view&&<section className={styles.section} aria-label="Guide sections">
   <h2>{view.title||'Working guide'}</h2>
   <div className={styles.filterStrip} role="group" aria-label="Guide sections">{view.sections.map((s,i)=><button key={i} className={styles.chip} aria-pressed={i===section} onClick={()=>setSection(i)}>{s.title} ({s.cards.length})</button>)}</div>
   <div className={styles.guideGrid}>{view.sections[section]?.cards.map((c,i)=>{
    const image=c.image||images.get(c.imageRef??'');
    const before=images.get(c.beforeRef??'');
    return <article className={styles.guideCard} key={i}>
     {before&&image?<div className={styles.pairGrid}><div><small>Before reference</small><div className={styles.guideThumb}><img src={before} alt={'Before '+c.title} loading="lazy"/></div></div><div><small>After reference</small><div className={styles.guideThumb}><img src={image} alt={'After '+c.title} loading="lazy"/></div></div></div>:image&&<div className={styles.guideThumb}><img src={image} alt={c.title} loading="lazy"/></div>}
     <div className={styles.guideCaption}><span className={styles.frameCode}>{c.time}</span><strong>{c.title}</strong></div>
     <p className={styles.prose}>{c.detail}</p>
     {c.link&&<a href={c.link} className="ui-link" target="_blank" rel="noreferrer">Open source</a>}
    </article>;
   })}</div>
  </section>}
  {manager&&<details className={styles.section}>
   <summary>Publish current guide revision</summary>
   <p>Choose the existing project's current guide. Only recognized data and raster reference stills are published; the source HTML and executable scripts are never uploaded or run. Confirm the source is authorized for this project's members.</p>
   <form className={styles.form} onSubmit={publish}><fieldset disabled={busy}>
    <label>Current guide HTML<input type="file" accept=".html,.htm,text/html" required onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
    <label>Exact source Drive file URL<input type="url" value={source} onChange={e=>setSource(e.target.value)} required/></label>
    <label>Current revision<input value={revision} maxLength={100} onChange={e=>setRevision(e.target.value)} required/></label>
    <label className={styles.checkRow}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/> This is the current guide for {event.title}, and its content is approved for this project's members.</label>
    <button type="submit" className="ui-button">Publish revision</button>
   </fieldset></form>
  </details>}
  {status&&<p role={failed?'alert':'status'}>{status}</p>}
 </div>;
}
