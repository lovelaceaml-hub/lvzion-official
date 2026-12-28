import 'server-only';
import {randomUUID} from 'node:crypto';
import {authAdminClient} from './supabase';

export const MEDIA_DEPT_BUCKET='media-dept-assets';
export const MAX_MEDIA_ASSET_BYTES=250*1024*1024; // 250 MB

const ALLOWED_MIME_PREFIXES=['image/','video/','audio/'];
const ALLOWED_EXACT_MIMES=new Set([
 'application/pdf',
 'text/plain',
 'text/markdown',
]);

export function isAllowedMediaMime(mime:string):boolean{
 const clean=mime.trim().toLowerCase();
 if(!clean)return false;
 if(ALLOWED_EXACT_MIMES.has(clean))return true;
 return ALLOWED_MIME_PREFIXES.some(prefix=>clean.startsWith(prefix));
}

export function mediaKindFromMime(mime:string):'image'|'video'|'document'{
 const clean=mime.trim().toLowerCase();
 if(clean.startsWith('image/'))return 'image';
 if(clean.startsWith('video/'))return 'video';
 return 'document';
}

function safeExtension(filename:string,mime:string):string{
 const rawExt=/\.([a-z0-9]{1,8})$/i.exec(filename.trim())?.[1]?.toLowerCase();
 if(rawExt&&/^[a-z0-9]{1,8}$/.test(rawExt))return rawExt;
 if(mime.includes('png'))return 'png';
 if(mime.includes('webp'))return 'webp';
 if(mime.includes('jpeg')||mime.includes('jpg'))return 'jpg';
 if(mime.includes('mp4'))return 'mp4';
 if(mime.includes('quicktime'))return 'mov';
 if(mime.includes('webm'))return 'webm';
 if(mime.includes('pdf'))return 'pdf';
 return 'bin';
}

export async function createMediaUploadTarget(eventId:string,filename:string,mimeType:string){
 const ext=safeExtension(filename,mimeType);
 const storagePath=`${eventId}/${randomUUID()}.${ext}`;
 const {data,error}=await authAdminClient().storage.from(MEDIA_DEPT_BUCKET).createSignedUploadUrl(storagePath);
 if(error||!data?.signedUrl)return null;
 return {
  storagePath,
  signedUrl:data.signedUrl,
  token:data.token,
 };
}

export async function createMediaReadUrl(storagePath:string):Promise<string|null>{
 const {data,error}=await authAdminClient().storage.from(MEDIA_DEPT_BUCKET).createSignedUrl(storagePath,1800);
 if(error||!data?.signedUrl)return null;
 return data.signedUrl;
}
