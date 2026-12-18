import 'server-only';
import {handleContactsRequest} from '../contacts/http-service';
import {requireMember} from './supabase';
import {settings} from './config';

/** Contacts is on wherever the member system is configured (production, an isolated preview database or the
 * local stack). Whether members can use it is decided in the app itself: the SQL gate needs the module approved in
 * app_private.app_modules, a signed-in member allowed by app_private.module_allowed, and only records that member
 * owns or that were shared with them. Pausing Contacts = marking the module draft (plan step ct-p01, 2026-12-18).
 */
export function contactsReleaseEnabled():boolean{
 try{settings();return true;}catch{return false;}
}

export async function contactsRequest(request:Request):Promise<Response>{
 return handleContactsRequest(request,{
  released:contactsReleaseEnabled,
  trustedOrigin:()=>settings().origin,
  requireSession:async()=>{
   const client=await requireMember();
   return {rpc:async(name,args)=>{const result=await client.rpc(name,args);return {data:result.data,error:result.error?{code:result.error.code}:null};}};
  }
 });
}
