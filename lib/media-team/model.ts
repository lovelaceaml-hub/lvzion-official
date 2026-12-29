export const mediaId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type TaskStage='todo'|'progress'|'review'|'approved'|'delivered';
export const taskStageLabel:Record<TaskStage,string>={todo:'To Do',progress:'In Progress',review:'In Review',approved:'Approved',delivered:'Delivered'};

export type AssetCategory='planning'|'outline'|'script'|'brand'|'color'|'storyboard'|'media'|'export';
export const assetCategoryLabel:Record<AssetCategory,string>={
 planning:'Planning',
 outline:'Outline',
 script:'Script & Story',
 brand:'Brand Design',
 color:'Coloring',
 storyboard:'Storyboard',
 media:'Images & Video',
 export:'Exports',
};

export type AssetSource='upload'|'drive'|'inline';
export type MediaKind='image'|'video'|'document'|'palette'|'storyboard'|'folder';
export type BrandSwatch={hex:string;name:string;role?:string};
export type AssetMetadata={
 colors?:BrandSwatch[];
 scene?:string;
 shot?:string;
 duration?:string;
 frame?:string;
 timecode?:string;
 breakdownLabel?:string;
 sectionCode?:string;
 compareGroup?:string;
 compareLabel?:string;
 notes?:string;
 [key:string]:unknown;
};

export type ResolveServerType=''|'blackmagic_cloud'|'project_server'|'local';
export type ResolveProxyMode='proxy_only'|'originals'|'mixed';
export const resolveServerLabel:Record<ResolveServerType,string>={
 '':'Not linked',
 blackmagic_cloud:'Blackmagic Cloud',
 project_server:'LAN Project Server',
 local:'Local workstation',
};
export const resolveProxyLabel:Record<ResolveProxyMode,string>={
 proxy_only:'Proxy-only',
 originals:'Originals',
 mixed:'Mixed',
};

export type AiModelHandle='claude'|'codex'|'gemini'|'gpt'|'little'|'resolve';
export type AiJobStatus='queued'|'running'|'completed'|'failed'|'cancelled';

export type Person={id:string;name:string;role?:'manager'|'participant';enabled?:boolean;can_sign_in?:boolean};
export type MediaEvent={
 id:string;title:string;brief:string;location:string;call_at:string;drive_url:string|null;
 slack_channel_name?:string;slack_channel_id?:string;slack_workspace_url?:string;slack_sync_enabled?:boolean;
 resolve_server_type?:ResolveServerType;resolve_cloud_url?:string;resolve_library_name?:string;resolve_project_name?:string;
 resolve_proxy_mode?:ResolveProxyMode;resolve_resolution?:string;resolve_frame_rate?:string;resolve_drp_url?:string|null;resolve_sync_notes?:string;
 asset_count?:number;open_ai_jobs?:number;
};
export type MediaTask={id:string;event_id:string;title:string;owner_id:string;backup_id:string|null;due_at:string;kind:'checklist'|'deliverable';state:TaskStage};
export type MediaVersion={task_id:string;version:number;drive_url:string;submitted_by:string;submitted_at:string;decision:'changes'|'approved'|null;note:string};
export type MediaNote={id:string;event_id:string;kind:'discussion'|'decision';author_name:string;body:string;created_at:string};
export type MediaAsset={
 id:string;event_id:string;category:AssetCategory;title:string;source:AssetSource;media_kind:MediaKind;
 storage_path:string|null;mime_type:string;file_size:number|null;drive_url:string|null;
 body:string;metadata:AssetMetadata;sort_order:number;created_by:string;author_name:string;created_at:string;updated_at:string;
};
export type MediaAiJob={
 id:string;event_id:string;note_id:string|null;requested_by:string|null;requester_name:string;
 source:'app'|'slack';model_handle:AiModelHandle;prompt:string;status:AiJobStatus;
 result_summary:string;result_asset_id:string|null;created_at:string;started_at:string|null;completed_at:string|null;
};
export type ProjectPerson=Person&{event_id:string;access_role?:'manager'|'participant'|null};
export type MediaView={
 actor:string;owner:boolean;role:'manager'|'participant';roster:Person[];events:MediaEvent[];
 people:ProjectPerson[];tasks:MediaTask[];versions:MediaVersion[];notes:MediaNote[];
 assets?:MediaAsset[];ai_jobs?:MediaAiJob[];
};

const drive=/^https:\/\/drive\.google\.com\/(?:drive\/folders\/[A-Za-z0-9_-]{8,150}|file\/d\/[A-Za-z0-9_-]{8,150}(?:\/view)?)$/;
export function driveLink(input:string){
 try{
  const u=new URL(input.trim());
  if(u.origin!=='https://drive.google.com'||u.username||u.password)return null;
  // Existing restricted file access rules still apply. Do not preserve share/resource keys.
  u.search='';u.hash='';
  u.pathname=u.pathname.replace(/^\/drive\/u\/\d+\/folders\//,'/drive/folders/').replace(/\/$/,'');
  return drive.test(u.href)?u.href:null;
 }catch{return null;}
}

/** Convert a validated Google Drive file link into an embeddable preview URL for real images, videos & docs. */
export function driveEmbedUrl(input:string|null|undefined):string|null{
 if(!input)return null;
 const safe=driveLink(input);
 if(!safe)return null;
 const fileMatch=/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{8,150})(?:\/view)?$/.exec(safe);
 if(fileMatch)return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
 return null;
}

/** Validate a Blackmagic Cloud project, library, or presentation HTTPS link. */
export function resolveCloudLink(input:string):string|null{
 const trimmed=input.trim();
 if(!trimmed)return '';
 try{
  const u=new URL(trimmed);
  if(u.protocol!=='https:'||u.username||u.password)return null;
  if(!/^([a-z0-9-]+\.)?blackmagicdesign\.com$/i.test(u.hostname))return null;
  u.hash='';
  return u.href.replace(/\/+$/,'');
 }catch{return null;}
}

/** Normalize a human project title or channel name into a valid Slack channel slug. */
export function slackChannelSlug(input:string):string{
 return input
  .trim()
  .toLowerCase()
  .replace(/^#+/,'')
  .replace(/[^a-z0-9_-]+/g,'-')
  .replace(/-+/g,'-')
  .replace(/^[-_]+|[-_]+$/g,'')
  .slice(0,80);
}

/** Build a safe HTTPS Slack channel link when workspace URL and channel ID/name are present. */
export function slackChannelHref(event:Pick<MediaEvent,'slack_workspace_url'|'slack_channel_id'|'slack_channel_name'>):string|null{
 const base=event.slack_workspace_url?.trim().replace(/\/+$/,'')??'';
 if(!base||!/^https:\/\/[a-z0-9-]+\.slack\.com$/.test(base))return null;
 if(event.slack_channel_id&&/^[CG][A-Z0-9]{6,20}$/.test(event.slack_channel_id)){
  return `${base}/archives/${event.slack_channel_id}`;
 }
 if(event.slack_channel_name){
  return `${base}/channels/${encodeURIComponent(event.slack_channel_name)}`;
 }
 return null;
}

/** Parse comma/newline-separated hex color lines ("#111113 Primary Ink") into BrandSwatch items. */
export function parseBrandPalette(raw:string):BrandSwatch[]{
 const swatches:BrandSwatch[]=[];
 for(const line of raw.split(/[\n,;]+/)){
  const trimmed=line.trim();
  if(!trimmed)continue;
  const match=/^(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})(?:\s+(.+))?$/.exec(trimmed);
  if(!match)continue;
  swatches.push({hex:match[1].toUpperCase(),name:(match[2]??match[1]).trim().slice(0,48)});
  if(swatches.length>=16)break;
 }
 return swatches;
}

export function formatBytes(bytes:number|null|undefined):string{
 if(bytes===null||bytes===undefined||!Number.isFinite(bytes)||bytes<0)return '';
 if(bytes<1024)return `${bytes} B`;
 if(bytes<1024*1024)return `${(bytes/1024).toFixed(1)} KB`;
 return `${(bytes/(1024*1024)).toFixed(1)} MB`;
}
