import 'server-only';
import {timingSafeEqual} from 'node:crypto';
import {authAdminClient} from './supabase';
export const TALK_BUCKET='talk-files';
/** Talk files (docs/talk/README.md). The bucket is private; the database decides who may upload or open a file. */
export async function talkUploadUrl(object:string):Promise<string|null>{
 const {data,error}=await authAdminClient().storage.from(TALK_BUCKET).createSignedUploadUrl(object);
 return error||!data?.signedUrl?null:data.signedUrl;
}
/** A short link (5 minutes), asked for each time a member opens a picture, so a removed file stops opening soon. */
export async function talkFileUrl(object:string,name:string,download:boolean):Promise<string|null>{
 const {data,error}=await authAdminClient().storage.from(TALK_BUCKET).createSignedUrl(object,300,download?{download:name}:undefined);
 return error||!data?.signedUrl?null:data.signedUrl;
}
export async function removeTalkObjects(objects:string[]):Promise<boolean>{
 if(!objects.length)return true;
 const {error}=await authAdminClient().storage.from(TALK_BUCKET).remove(objects);
 return !error;
}
/** Vercel Cron sends Authorization: Bearer CRON_SECRET. */
export function cronAuthorized(header:string|null):boolean{
 const secret=process.env.CRON_SECRET;
 if(!secret||secret.length<32||!header)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
