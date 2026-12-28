'use client';
import {useMemo,useState,type FormEvent} from 'react';
import {
 assetCategoryLabel,driveEmbedUrl,driveLink,formatBytes,parseBrandPalette,
 type AssetCategory,type AssetSource,type MediaAsset,type MediaEvent,type MediaKind,
} from '../../lib/media-team/model';
import type {MediaCommandData} from '../../lib/media-team/requests';
import {pacificDisplay} from '../../lib/media-team/time';
import Picker from '../picker';
import {ChevronRight} from '../home-icons';
import styles from './workspace.module.css';

type Save=(action:string,data:MediaCommandData,jump?:boolean)=>Promise<void>;

const CATEGORY_ORDER:readonly AssetCategory[]=[
 'planning','outline','script','brand','color','storyboard','media','export',
];

const CATEGORY_OPTIONS=CATEGORY_ORDER.map(value=>({value,label:assetCategoryLabel[value]}));
const SOURCE_OPTIONS=[
 {value:'upload',label:'Upload image or video'},
 {value:'drive',label:'Google Drive file or folder'},
 {value:'inline',label:'Write in app (script, outline, palette, storyboard)'},
];

function assetPreviewSrc(asset:MediaAsset){
 return `/api/media-team/assets/${encodeURIComponent(asset.id)}`;
}

function sourceBadge(asset:MediaAsset){
 if(asset.source==='upload'){
  return asset.media_kind==='video'?'Video':asset.media_kind==='image'?'Image':'File';
 }
 if(asset.source==='drive')return 'Drive';
 if(asset.media_kind==='palette')return 'Palette';
 if(asset.media_kind==='storyboard')return 'Storyboard';
 return 'Doc';
}

export default function AssetsPanel({
 event,assets,actor,manager,save,
}:{
 event:MediaEvent;
 assets:MediaAsset[];
 actor:string;
 manager:boolean;
 save:Save;
}){
 const [categoryFilter,setCategoryFilter]=useState<'all'|AssetCategory>('all');
 const [selectedId,setSelectedId]=useState<string|null>(assets[0]?.id??null);
 const [copiedHex,setCopiedHex]=useState<string|null>(null);

 // Add-asset form state
 const [addSource,setAddSource]=useState<AssetSource>('upload');
 const [addCategory,setAddCategory]=useState<AssetCategory>('media');
 const [title,setTitle]=useState('');
 const [driveInput,setDriveInput]=useState('');
 const [body,setBody]=useState('');
 const [paletteText,setPaletteText]=useState('');
 const [scene,setScene]=useState('');
 const [shot,setShot]=useState('');
 const [duration,setDuration]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const [failed,setFailed]=useState(false);

 const filtered=useMemo(
  ()=>categoryFilter==='all'?assets:assets.filter(a=>a.category===categoryFilter),
  [assets,categoryFilter],
 );

 const selected=useMemo(
  ()=>filtered.find(a=>a.id===selectedId)??filtered[0]??null,
  [filtered,selectedId],
 );

 async function copyHex(hex:string){
  try{
   await navigator.clipboard.writeText(hex);
   setCopiedHex(hex);
   window.setTimeout(()=>setCopiedHex(curr=>curr===hex?null:curr),1500);
  }catch{
   setCopiedHex(null);
  }
 }

 async function handleCreate(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  const cleanTitle=title.trim();
  if(!cleanTitle){setFailed(true);setStatus('Enter an asset title.');return;}

  setBusy(true);setFailed(false);setStatus('');
  try{
   const metadata:Record<string,unknown>={};
   if(addCategory==='brand'||addCategory==='color'){
    const colors=parseBrandPalette(paletteText);
    if(colors.length>0)metadata.colors=colors;
   }
   if(addCategory==='storyboard'){
    if(scene.trim())metadata.scene=scene.trim().slice(0,40);
    if(shot.trim())metadata.shot=shot.trim().slice(0,60);
    if(duration.trim())metadata.duration=duration.trim().slice(0,30);
   }

   if(addSource==='upload'){
    if(!file)throw new Error('Choose an image, video, or PDF file to upload.');
    setStatus('Uploading file…');
    const upRes=await fetch('/api/media-team/assets/upload-url',{
     method:'POST',
     headers:{'Content-Type':'application/json'},
     body:JSON.stringify({
      event:event.id,
      filename:file.name,
      mimeType:file.type||'application/octet-stream',
      fileSize:file.size,
     }),
    });
    const upJson=await upRes.json().catch(()=>null) as {storagePath?:string;signedUrl?:string;mediaKind?:MediaKind;error?:string}|null;
    if(!upRes.ok||!upJson?.signedUrl||!upJson.storagePath){
     throw new Error(upJson?.error??'Could not start file upload.');
    }
    const putRes=await fetch(upJson.signedUrl,{
     method:'PUT',
     headers:{'Content-Type':file.type||'application/octet-stream'},
     body:file,
    });
    if(!putRes.ok)throw new Error('Upload failed. Check your connection and try again.');

    await save('asset',{
     event:event.id,
     category:addCategory,
     title:cleanTitle,
     source:'upload',
     mediaKind:upJson.mediaKind??'document',
     storagePath:upJson.storagePath,
     mimeType:file.type||'application/octet-stream',
     fileSize:file.size,
     body:body.trim(),
     metadata,
    });
   }else if(addSource==='drive'){
    const safe=driveLink(driveInput);
    if(!safe)throw new Error('Paste a Google Drive file or folder link.');
    const isFolder=safe.includes('/drive/folders/');
    await save('asset',{
     event:event.id,
     category:addCategory,
     title:cleanTitle,
     source:'drive',
     mediaKind:isFolder?'folder':'document',
     drive:safe,
     body:body.trim(),
     metadata,
    });
   }else{
    const mediaKind:MediaKind=(addCategory==='brand'||addCategory==='color')&&Array.isArray(metadata.colors)
     ?'palette'
     :addCategory==='storyboard'?'storyboard':'document';
    await save('asset',{
     event:event.id,
     category:addCategory,
     title:cleanTitle,
     source:'inline',
     mediaKind,
     body:body.trim(),
     metadata,
    });
   }

   setTitle('');
   setDriveInput('');
   setBody('');
   setPaletteText('');
   setScene('');
   setShot('');
   setDuration('');
   setFile(null);
   setStatus('Asset added.');
  }catch(err){
   setFailed(true);
   setStatus(err instanceof Error?err.message:'Could not save asset.');
  }finally{
   setBusy(false);
  }
 }

 async function handleDelete(asset:MediaAsset){
  if(!manager)return;
  setBusy(true);setFailed(false);setStatus('');
  try{
   await save('delete-asset',{event:event.id,asset:asset.id});
   setSelectedId(null);
  }catch(err){
   setFailed(true);
   setStatus(err instanceof Error?err.message:'Could not remove asset.');
  }finally{
   setBusy(false);
  }
 }

 const drivePreview=selected?.source==='drive'?driveEmbedUrl(selected.drive_url):null;
 const swatches=Array.isArray(selected?.metadata?.colors)?selected.metadata.colors:[];

 return <div className={styles.stack}>
  <div className={styles.filterStrip} role="group" aria-label="Asset categories">
   <button type="button" className={styles.chip} aria-pressed={categoryFilter==='all'} onClick={()=>setCategoryFilter('all')}>
    All ({assets.length})
   </button>
   {CATEGORY_ORDER.map(cat=>{
    const count=assets.filter(a=>a.category===cat).length;
    return <button key={cat} type="button" className={styles.chip} aria-pressed={categoryFilter===cat} onClick={()=>setCategoryFilter(cat)}>
     {assetCategoryLabel[cat]}{count>0?` (${count})`:''}
    </button>;
   })}
  </div>

  <div className={styles.panes}>
   <div className={styles.pane}>
    <section className={styles.section} aria-labelledby="media-assets-list">
     <h2 id="media-assets-list">Production assets</h2>
     {event.drive_url&&<a className="ui-link" href={event.drive_url} target="_blank" rel="noreferrer">Open project folder in Google Drive</a>}
     {filtered.length===0?<p className={styles.empty}>No assets in this section yet. Upload real images/videos, link Drive files, or add a script, palette, or storyboard below.</p>
      :<ul className={styles.rows}>{filtered.map(asset=>{
       const active=selected?.id===asset.id;
       return <li key={asset.id}>
        <button type="button" className={styles.assetRow} aria-current={active?'true':undefined} onClick={()=>setSelectedId(asset.id)}>
         <div className={styles.rowText}>
          <strong>{asset.title}</strong>
          <span>{[assetCategoryLabel[asset.category],sourceBadge(asset),asset.file_size?formatBytes(asset.file_size):null].filter(Boolean).join(' · ')}</span>
         </div>
         <ChevronRight size={16}/>
        </button>
       </li>;
      })}</ul>}
    </section>

    <details className={styles.section}>
     <summary>Add asset (upload, Drive, or doc)</summary>
     <form className={styles.form} onSubmit={handleCreate}>
      <fieldset disabled={busy} aria-busy={busy}>
       <Picker label="Source" value={addSource} options={SOURCE_OPTIONS} onChange={v=>setAddSource(v as AssetSource)}/>
       <Picker label="Section" value={addCategory} options={CATEGORY_OPTIONS} onChange={v=>setAddCategory(v as AssetCategory)}/>
       <label>Title<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={140} placeholder="e.g. Scene 1 Storyboard, Brand Palette, Hero Cut v2"/></label>

       {addSource==='upload'&&<label>
        Image, video, or PDF (up to 250 MB)
        <input type="file" accept="image/*,video/*,audio/*,application/pdf" onChange={e=>setFile(e.target.files?.[0]??null)} required/>
       </label>}

       {addSource==='drive'&&<label>
        Google Drive link
        <input type="url" value={driveInput} onChange={e=>setDriveInput(e.target.value)} required maxLength={320} placeholder="https://drive.google.com/file/d/.../view"/>
       </label>}

       {(addCategory==='brand'||addCategory==='color')&&<label>
        Color swatches (one per line: #HEX Name)
        <textarea rows={3} value={paletteText} onChange={e=>setPaletteText(e.target.value)} placeholder={'#111113 Primary Ink\n#D97706 Warm Gold\n#F7F7F8 Studio Ground'}/>
       </label>}

       {addCategory==='storyboard'&&<div className={styles.pairGrid}>
        <label>Scene<input value={scene} onChange={e=>setScene(e.target.value)} maxLength={40} placeholder="Scene 01"/></label>
        <label>Shot / Duration<input value={shot} onChange={e=>setShot(e.target.value)} maxLength={60} placeholder="Wide · 4s"/></label>
       </div>}

       <label>
        {addCategory==='script'?'Script / Story':addCategory==='outline'?'Outline':addCategory==='storyboard'?'Action / Dialogue notes':'Notes or content'}
        <textarea rows={addSource==='inline'?6:3} value={body} onChange={e=>setBody(e.target.value)} maxLength={20000}/>
       </label>

       <button type="submit" className="ui-button">{busy?'Saving…':'Save asset'}</button>
      </fieldset>
      {status&&<p role={failed?'alert':'status'}>{status}</p>}
     </form>
    </details>
   </div>

   <div className={styles.pane}>
    <section className={styles.section} aria-labelledby="media-asset-viewer">
     <h2 id="media-asset-viewer">Viewer</h2>
     {!selected?<p className={styles.empty}>Select an asset to view images, play videos, inspect color palettes, or read scripts and storyboards.</p>
      :<article className={styles.viewer}>
       <div className={styles.taskHead}>
        <h3>{selected.title}</h3>
        <span className={styles.tag}>{assetCategoryLabel[selected.category]}</span>
       </div>
       <p className={styles.metaLine}>
        Added by {selected.author_name} · <time dateTime={selected.created_at}>{pacificDisplay(selected.created_at)}</time>
        {selected.file_size?` · ${formatBytes(selected.file_size)}`:''}
       </p>

       {selected.source==='upload'&&selected.media_kind==='image'&&<a href={assetPreviewSrc(selected)} target="_blank" rel="noreferrer" className={styles.mediaFrame}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetPreviewSrc(selected)} alt={selected.title} loading="lazy"/>
       </a>}

       {selected.source==='upload'&&selected.media_kind==='video'&&<div className={styles.mediaFrame}>
        <video controls playsInline preload="metadata" src={assetPreviewSrc(selected)}/>
       </div>}

       {selected.source==='upload'&&selected.media_kind==='document'&&<a className="ui-link" href={assetPreviewSrc(selected)} target="_blank" rel="noreferrer">Open uploaded file</a>}

       {selected.source==='drive'&&drivePreview&&<div className={styles.mediaFrame}>
        <iframe title={selected.title} src={drivePreview} allow="autoplay" sandbox="allow-scripts allow-same-origin allow-popups"/>
       </div>}

       {selected.source==='drive'&&selected.drive_url&&<a className="ui-link" href={selected.drive_url} target="_blank" rel="noreferrer">Open in Google Drive</a>}

       {swatches.length>0&&<div className={styles.swatchGrid} aria-label="Color palette">
        {swatches.map(sw=><button key={sw.hex+sw.name} type="button" className={styles.swatch} onClick={()=>void copyHex(sw.hex)}>
         <span className={styles.swatchChip} style={{backgroundColor:sw.hex}} aria-hidden="true"/>
         <strong>{sw.name}</strong>
         <small>{copiedHex===sw.hex?'Copied':sw.hex}</small>
        </button>)}
       </div>}

       {selected.category==='storyboard'&&(selected.metadata?.scene||selected.metadata?.shot||selected.metadata?.duration)&&<dl className={styles.facts}>
        {typeof selected.metadata.scene==='string'&&selected.metadata.scene&&<div><dt>Scene</dt><dd>{selected.metadata.scene}</dd></div>}
        {typeof selected.metadata.shot==='string'&&selected.metadata.shot&&<div><dt>Shot</dt><dd>{selected.metadata.shot}</dd></div>}
        {typeof selected.metadata.duration==='string'&&selected.metadata.duration&&<div><dt>Duration</dt><dd>{selected.metadata.duration}</dd></div>}
       </dl>}

       {selected.body&&<div className={styles.docBody}><p className={styles.prose}>{selected.body}</p></div>}

       {(manager||selected.created_by===actor)&&<div className={styles.actions}>
        {manager&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void handleDelete(selected)}>Remove asset</button>}
       </div>}
      </article>}
    </section>
   </div>
  </div>
 </div>;
}
