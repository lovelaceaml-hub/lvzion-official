import 'server-only';
import {createHmac} from 'node:crypto';
import {settings} from '../server/config';
import {authAdminClient} from '../server/supabase';
import {verifyHuman} from '../server/bot-protection';

/**
 * Public-page kit, server half: keyed hashes (never a raw address or browser mark is stored),
 * per-minute limits in the shared limiter, and the bot check. Used by every page that works without
 * sign-in. The key is the existing LVZ_RATE_LIMIT_SECRET, so old unsalted hashes can never be matched.
 */
export class KitError extends Error{status:number;code:string;constructor(message:string,status=400,code='invalid'){super(message);this.status=status;this.code=code;}}
export function keyedHash(purpose:string,value:string):string{
 const secret=settings().rateSecret;
 if(!secret)throw new KitError('This page is unavailable right now.',503,'unavailable');
 return createHmac('sha256',secret).update(purpose+':'+value).digest('hex');
}
export function clientAddress(request:Request):string{
 const ip=process.env.VERCEL==='1'?request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim():'isolated-local';
 if(!ip)throw new KitError('This page is unavailable right now.',503,'unavailable');
 return ip;
}
/** Each limit is [scope, raw key, hits per minute]. The first one over its limit refuses the request. */
export async function takeLimits(limits:[string,string,number][]){
 const admin=authAdminClient();
 for(const [scope,raw,max] of limits){
  const {data,error}=await admin.rpc('public_rate_take',{p_scope:scope,p_key_hash:keyedHash(scope,raw),p_max:max});
  if(error)throw new KitError('This page is unavailable right now.',503,'unavailable');
  if(data!==true)throw new KitError('Too many tries. Please wait a minute and try again.',429,'limited');
 }
 return admin;
}
export async function requireHuman(){
 try{await verifyHuman();}catch{throw new KitError('We could not verify this request. Reload the page and try again.',403,'verification');}
}
