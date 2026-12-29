'use client';
import {useMemo,useState,type FormEvent} from 'react';
import {
 assetCategoryLabel,driveEmbedUrl,driveLink,formatBytes,parseBrandPalette,
 resolveProxyLabel,resolveServerLabel,
 type AssetCategory,type AssetSource,type MediaAsset,type MediaEvent,type MediaKind,
} from '../../lib/media-team/model';
import type {MediaCommandData} from '../../lib/media-team/requests';
import {pacificDisplay} from '../../lib/media-team/time';
import Picker from '../picker';
import {ChevronRight} from '../home-icons';
import {Segmented} from '../ui-kit';
import styles from './workspace.module.css';

type Save=(action:string,data:MediaCommandData,jump?:boolean)=>Promise<void>;
type AssetsMode='breakdown'|'compare'|'list';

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

function metaString(asset:MediaAsset,key:string):string{
 const v=asset.metadata?.[key];
 return typeof v==='string'?v.trim():'';
}

function frameStamp(asset:MediaAsset,index:number):string{
 const frame=metaString(asset,'frame');
 if(frame)return frame;
 const tc=metaString(asset,'timecode');
 if(tc)return tc;
 const scene=metaString(asset,'scene');
 if(scene)return scene;
 return String(index+1).padStart(2,'0');
}

function AssetThumbnail({asset}:{asset:MediaAsset}){
 const swatches=Array.isArray(asset.metadata?.colors)?asset.metadata.colors:[];
 if(asset.source==='upload'&&asset.media_kind==='image'){
  return <div className={styles.frameThumb}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={assetPreviewSrc(asset)} alt={asset.title} loading="lazy"/>
   <span className={styles.frameBadge}>{sourceBadge(asset)}</span>
  </div>;
 }
 if(asset.source==='upload'&&asset.media_kind==='video'){
  return <div className={styles.frameThumb}>
   <video muted playsInline preload="metadata" src={assetPreviewSrc(asset)}/>
   <span className={styles.frameBadge}>Video</span>
  </div>;
 }
 if(swatches.length>0){
  return <div className={styles.frameThumb}>
   <div className={styles.frameSwatchStrip} aria-hidden="true">
    {swatches.slice(0,6).map(sw=><span key={sw.hex+sw.name} style={{backgroundColor:sw.hex}}/>)}
   </div>
   <span className={styles.frameBadge}>{swatches.length} colors</span>
  </div>;
 }
 return <div className={styles.frameThumb}>
  <div className={styles.framePlaceholder}>
   <strong>{assetCategoryLabel[asset.category]}</strong>
   <span>{asset.body?asset.body.slice(0,72)+(asset.body.length>72?'…':''):sourceBadge(asset)}</span>
  </div>
  <span className={styles.frameBadge}>{sourceBadge(asset)}</span>
 </div>;
}

function FullMediaDisplay({asset}:{asset:MediaAsset}){
 const drivePreview=asset.source==='drive'?driveEmbedUrl(asset.drive_url):null;
 const swatches=Array.isArray(asset.metadata?.colors)?asset.metadata.colors:[];
 return <>
  {asset.source==='upload'&&asset.media_kind==='image'&&<a href={assetPreviewSrc(asset)} target="_blank" rel="noreferrer" className={styles.mediaFrame}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={assetPreviewSrc(asset)} alt={asset.title} loading="lazy"/>
  </a>}
  {asset.source==='upload'&&asset.media_kind==='video'&&<div className={styles.mediaFrame}>
   <video controls playsInline preload="metadata" src={assetPreviewSrc(asset)}/>
  </div>}
  {asset.source==='upload'&&asset.media_kind==='document'&&<a className="ui-link" href={assetPreviewSrc(asset)} target="_blank" rel="noreferrer">Open uploaded file</a>}
  {asset.source==='drive'&&drivePreview&&<div className={styles.mediaFrame}>
   <iframe title={asset.title} src={drivePreview} allow="autoplay" sandbox="allow-scripts allow-same-origin allow-popups"/>
  </div>}
  {asset.source==='drive'&&!drivePreview&&asset.drive_url&&<div className={styles.frameThumb}>
   <div className={styles.framePlaceholder}><strong>Google Drive</strong><span>Open folder or file in Drive</span></div>
  </div>}
  {swatches.length>0&&<div className={styles.frameSwatchStrip} style={{height:'2.25rem',borderRadius:'6px',overflow:'hidden'}} aria-hidden="true">
   {swatches.slice(0,8).map(sw=><span key={sw.hex+sw.name} style={{backgroundColor:sw.hex}}/>)}
  </div>}
 </>;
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
 const [viewMode,setViewMode]=useState<AssetsMode>('breakdown');
 const [categoryFilter,setCategoryFilter]=useState<'all'|AssetCategory>('all');
 const [selectedId,setSelectedId]=useState<string|null>(assets[0]?.id??null);
 const [leftCompareId,setLeftCompareId]=useState<string>(assets[0]?.id??'');
 const [rightCompareId,setRightCompareId]=useState<string>(assets[1]?.id??assets[0]?.id??'');
 const [copiedHex,setCopiedHex]=useState<string|null>(null);

 // Add-asset form state
 const [addSource,setAddSource]=useState<AssetSource>('upload');
 const [addCategory,setAddCategory]=useState<AssetCategory>('storyboard');
 const [title,setTitle]=useState('');
 const [driveInput,setDriveInput]=useState('');
 const [body,setBody]=useState('');
 const [paletteText,setPaletteText]=useState('');
 const [scene,setScene]=useState('');
 const [shot,setShot]=useState('');
 const [duration,setDuration]=useState('');
 const [frame,setFrame]=useState('');
 const [timecode,setTimecode]=useState('');
 const [breakdownLabel,setBreakdownLabel]=useState('');
 const [compareGroup,setCompareGroup]=useState('');
 const [compareLabel,setCompareLabel]=useState('');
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

 const grouped=useMemo(()=>{
  const groups:{category:AssetCategory;index:number;items:MediaAsset[]}[]=[];
  let idx=1;
  for(const cat of CATEGORY_ORDER){
   const items=filtered.filter(a=>a.category===cat);
   if(items.length>0){
    groups.push({category:cat,index:idx,items});
    idx+=1;
   }
  }
  return groups;
 },[filtered]);

 const comparePairs=useMemo(()=>{
  const map=new Map<string,MediaAsset[]>();
  for(const a of assets){
   const grp=metaString(a,'compareGroup')||metaString(a,'scene');
   if(!grp)continue;
   const arr=map.get(grp)??[];
   arr.push(a);
   map.set(grp,arr);
  }
  return Array.from(map.entries())
   .filter(([,items])=>items.length>=2)
   .map(([group,items])=>({group,left:items[0],right:items[1]}));
 },[assets]);

 const leftAsset=useMemo(
  ()=>assets.find(a=>a.id===leftCompareId)??comparePairs[0]?.left??assets[0]??null,
  [assets,comparePairs,leftCompareId],
 );
 const rightAsset=useMemo(
  ()=>assets.find(a=>a.id===rightCompareId)??comparePairs[0]?.right??assets[1]??assets[0]??null,
  [assets,comparePairs,rightCompareId],
 );

 const compareOptions=useMemo(()=>assets.map((a,i)=>({
  value:a.id,
  label:`${frameStamp(a,i)} · ${a.title}${metaString(a,'compareLabel')?` (${metaString(a,'compareLabel')})`:''}`,
 })),[assets]);

 const projectSpecs=useMemo(()=>{
  const parts:string[]=[];
  if(event.resolve_resolution)parts.push(event.resolve_resolution);
  if(event.resolve_frame_rate)parts.push(event.resolve_frame_rate);
  if(event.resolve_server_type)parts.push(resolveServerLabel[event.resolve_server_type]);
  if(event.resolve_library_name)parts.push(event.resolve_library_name);
  if(event.resolve_server_type&&event.resolve_proxy_mode)parts.push(resolveProxyLabel[event.resolve_proxy_mode]);
  parts.push(`${assets.length} ${assets.length===1?'frame':'frames'}`);
  return parts;
 },[assets.length,event.resolve_frame_rate,event.resolve_library_name,event.resolve_proxy_mode,event.resolve_resolution,event.resolve_server_type]);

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
   if(scene.trim())metadata.scene=scene.trim().slice(0,40);
   if(shot.trim())metadata.shot=shot.trim().slice(0,60);
   if(duration.trim())metadata.duration=duration.trim().slice(0,30);
   if(frame.trim())metadata.frame=frame.trim().slice(0,24);
   if(timecode.trim())metadata.timecode=timecode.trim().slice(0,24);
   if(breakdownLabel.trim())metadata.breakdownLabel=breakdownLabel.trim().slice(0,60);
   if(compareGroup.trim())metadata.compareGroup=compareGroup.trim().slice(0,48);
   if(compareLabel.trim())metadata.compareLabel=compareLabel.trim().slice(0,32);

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
   setFrame('');
   setTimecode('');
   setBreakdownLabel('');
   setCompareGroup('');
   setCompareLabel('');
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
 const selectedLabel=selected?metaString(selected,'breakdownLabel'):'';
 const selectedFrame=selected?metaString(selected,'frame'):'';
 const selectedTimecode=selected?metaString(selected,'timecode'):'';

 return <div className={styles.stack}>
  <div className={styles.specsBar} aria-label="Project visual specifications">
   <strong>Visual guide</strong>
   {projectSpecs.map(part=><span key={part}><span className={styles.specsSep} aria-hidden="true">/ </span>{part}</span>)}
   {event.drive_url&&<a className="ui-link" style={{marginInlineStart:'auto',minHeight:'32px'}} href={event.drive_url} target="_blank" rel="noreferrer">Open Drive folder</a>}
  </div>

  <div className={styles.assetsToolbar}>
   <Segmented label="Assets view" className={styles.views} value={viewMode} onChange={setViewMode} options={[
    ['breakdown','Breakdown'],
    ['compare','Compare'],
    ['list','List'],
   ]}/>
  </div>

  {viewMode!=='compare'&&<div className={styles.filterStrip} role="group" aria-label="Asset categories">
   <button type="button" className={styles.chip} aria-pressed={categoryFilter==='all'} onClick={()=>setCategoryFilter('all')}>
    All ({assets.length})
   </button>
   {CATEGORY_ORDER.map(cat=>{
    const count=assets.filter(a=>a.category===cat).length;
    return <button key={cat} type="button" className={styles.chip} aria-pressed={categoryFilter===cat} onClick={()=>setCategoryFilter(cat)}>
     {assetCategoryLabel[cat]}{count>0?` (${count})`:''}
    </button>;
   })}
  </div>}

  {viewMode==='compare'&&(
   <section className={styles.section} aria-labelledby="media-compare-heading">
    <h2 id="media-compare-heading">Before &amp; After comparison</h2>
    {assets.length<2?<p className={styles.empty}>Add at least two visual assets (for example, Before and After grade or v1 and v2 framing) to compare them side by side.</p>
     :<>
      {comparePairs.length>0&&<div className={styles.filterStrip} role="group" aria-label="Saved comparison pairs">
       {comparePairs.map(pair=><button key={pair.group} type="button" className={styles.chip}
        aria-pressed={leftAsset?.id===pair.left.id&&rightAsset?.id===pair.right.id}
        onClick={()=>{setLeftCompareId(pair.left.id);setRightCompareId(pair.right.id);}}>
        {pair.group}
       </button>)}
      </div>}
      <div className={styles.pairGrid}>
       <Picker label="Left frame" value={leftAsset?.id??''} options={compareOptions} onChange={setLeftCompareId}/>
       <Picker label="Right frame" value={rightAsset?.id??''} options={compareOptions} onChange={setRightCompareId}/>
      </div>
      <div className={styles.compareGrid}>
       {[leftAsset,rightAsset].map((item,slot)=>item&&<article key={slot+':'+item.id} className={styles.comparePane}>
        <FullMediaDisplay asset={item}/>
        <div className={styles.frameCaption}>
         <span className={styles.frameCode}>{frameStamp(item,slot)}</span>
         <strong>{metaString(item,'compareLabel')?`${metaString(item,'compareLabel')} / ${item.title}`:item.title}</strong>
        </div>
        {(metaString(item,'breakdownLabel')||item.body)&&<div className={styles.calloutBox}>
         {metaString(item,'breakdownLabel')&&<span className={styles.calloutLabel}>{metaString(item,'breakdownLabel')}</span>}
         {item.body&&<p className={styles.prose}>{item.body}</p>}
        </div>}
       </article>)}
      </div>
     </>}
   </section>
  )}

  {viewMode==='breakdown'&&(
   <div className={styles.stack}>
    {grouped.length===0?<p className={styles.empty}>No visual breakdowns yet. Upload reference stills, video cuts, Drive previews, color palettes, or storyboard frames below to build this project&apos;s illustrated guide.</p>
     :<div className={styles.breakdownList}>
      {grouped.map(group=><section key={group.category} className={styles.breakdownGroup} aria-label={assetCategoryLabel[group.category]}>
       <div className={styles.breakdownHead}>
        <span className={styles.breakdownKicker}>{String(group.index).padStart(2,'0')} / {assetCategoryLabel[group.category]}</span>
        <span className={styles.metaLine}>{group.items.length} {group.items.length===1?'item':'items'}</span>
       </div>
       <div className={styles.contactGrid}>
        {group.items.map((asset,idx)=>{
         const active=selected?.id===asset.id;
         const cue=metaString(asset,'breakdownLabel');
         return <button key={asset.id} type="button" className={styles.frameCard} aria-current={active?'true':undefined} onClick={()=>setSelectedId(asset.id)}>
          <AssetThumbnail asset={asset}/>
          <div className={styles.frameCaption}>
           <span className={styles.frameCode}>{frameStamp(asset,idx)}</span>
           <strong>{asset.title}</strong>
          </div>
          {cue&&<span className={styles.calloutLabel}>{cue}</span>}
          {asset.body&&<span className={styles.frameNote}>{asset.body}</span>}
         </button>;
        })}
       </div>
      </section>)}
     </div>}
   </div>
  )}

  {viewMode!=='compare'&&<div className={styles.panes}>
   <div className={styles.pane}>
    {viewMode==='list'&&<section className={styles.section} aria-labelledby="media-assets-list">
     <h2 id="media-assets-list">Production assets</h2>
     {filtered.length===0?<p className={styles.empty}>No assets in this section yet. Upload real images/videos, link Drive files, or add a script, palette, or storyboard below.</p>
      :<ul className={styles.rows}>{filtered.map((asset,idx)=>{
       const active=selected?.id===asset.id;
       return <li key={asset.id}>
        <button type="button" className={styles.assetRow} aria-current={active?'true':undefined} onClick={()=>setSelectedId(asset.id)}>
         <div className={styles.rowText}>
          <strong>{frameStamp(asset,idx)} · {asset.title}</strong>
          <span>{[assetCategoryLabel[asset.category],sourceBadge(asset),metaString(asset,'breakdownLabel')||null,asset.file_size?formatBytes(asset.file_size):null].filter(Boolean).join(' · ')}</span>
         </div>
         <ChevronRight size={16}/>
        </button>
       </li>;
      })}</ul>}
    </section>}

    <details className={styles.section} open={assets.length===0}>
     <summary>Add visual frame, breakdown, or asset</summary>
     <form className={styles.form} onSubmit={handleCreate}>
      <fieldset disabled={busy} aria-busy={busy}>
       <Picker label="Source" value={addSource} options={SOURCE_OPTIONS} onChange={v=>setAddSource(v as AssetSource)}/>
       <Picker label="Section" value={addCategory} options={CATEGORY_OPTIONS} onChange={v=>setAddCategory(v as AssetCategory)}/>
       <label>Title<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={140} placeholder="e.g. Opening skyline, Brand Palette, Grade v2"/></label>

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

       <div className={styles.pairGrid}>
        <label>Frame or Timecode<input value={frame} onChange={e=>setFrame(e.target.value)} maxLength={24} placeholder="0105 or 00:42"/></label>
        <label>Breakdown cue<input value={breakdownLabel} onChange={e=>setBreakdownLabel(e.target.value)} maxLength={60} placeholder="01 / FRAMING"/></label>
       </div>

       <div className={styles.pairGrid}>
        <label>Scene<input value={scene} onChange={e=>setScene(e.target.value)} maxLength={40} placeholder="Scene 01"/></label>
        <label>Shot / Duration<input value={shot} onChange={e=>setShot(e.target.value)} maxLength={60} placeholder="Wide · 4s"/></label>
       </div>

       <div className={styles.pairGrid}>
        <label>Compare group (optional)<input value={compareGroup} onChange={e=>setCompareGroup(e.target.value)} maxLength={48} placeholder="Scene 04 Grade"/></label>
        <label>Compare label (optional)<input value={compareLabel} onChange={e=>setCompareLabel(e.target.value)} maxLength={32} placeholder="Before or After"/></label>
       </div>

       <label>
        {addCategory==='script'?'Script / Story':addCategory==='outline'?'Outline':'Breakdown notes & production decision'}
        <textarea rows={addSource==='inline'?5:3} value={body} onChange={e=>setBody(e.target.value)} maxLength={20000} placeholder="Note framing, light direction, timing cues, or color targets for editors."/>
       </label>

       <button type="submit" className="ui-button">{busy?'Saving…':'Save asset'}</button>
      </fieldset>
      {status&&<p role={failed?'alert':'status'}>{status}</p>}
     </form>
    </details>
   </div>

   <div className={styles.pane}>
    <section className={styles.section} aria-labelledby="media-asset-viewer">
     <h2 id="media-asset-viewer">Frame viewer &amp; breakdown</h2>
     {!selected?<p className={styles.empty}>Select any frame to inspect it at full size, read its breakdown cues, copy brand hex codes, or open it in Drive.</p>
      :<article className={styles.viewer}>
       <div className={styles.taskHead}>
        <h3>{selected.title}</h3>
        <span className={styles.tag}>{assetCategoryLabel[selected.category]}</span>
       </div>
       <p className={styles.metaLine}>
        {selectedFrame?`Frame ${selectedFrame} · `:''}
        {selectedTimecode?`${selectedTimecode} · `:''}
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

       {(selected.metadata?.scene||selected.metadata?.shot||selected.metadata?.duration||selected.metadata?.compareLabel)&&<dl className={styles.facts}>
        {typeof selected.metadata.scene==='string'&&selected.metadata.scene&&<div><dt>Scene</dt><dd>{selected.metadata.scene}</dd></div>}
        {typeof selected.metadata.shot==='string'&&selected.metadata.shot&&<div><dt>Shot</dt><dd>{selected.metadata.shot}</dd></div>}
        {typeof selected.metadata.duration==='string'&&selected.metadata.duration&&<div><dt>Duration</dt><dd>{selected.metadata.duration}</dd></div>}
        {typeof selected.metadata.compareLabel==='string'&&selected.metadata.compareLabel&&<div><dt>Pass</dt><dd>{selected.metadata.compareLabel}</dd></div>}
       </dl>}

       {(selectedLabel||selected.body)&&<div className={styles.calloutBox}>
        {selectedLabel&&<span className={styles.calloutLabel}>{selectedLabel}</span>}
        {selected.body&&<p className={styles.prose}>{selected.body}</p>}
       </div>}

       {(manager||selected.created_by===actor)&&<div className={styles.actions}>
        {assets.length>=2&&<button type="button" className="ui-button ui-button-secondary" onClick={()=>{
         setLeftCompareId(selected.id);
         setViewMode('compare');
        }}>Compare side by side</button>}
        {manager&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void handleDelete(selected)}>Remove asset</button>}
       </div>}
      </article>}
    </section>
   </div>
  </div>}
 </div>;
}
