import 'server-only';
import { createHmac } from 'node:crypto';
import { authAdminClient } from './supabase';
import { settings } from './config';
const WAIT='Too many people are trying from this network right now. Wait 15 minutes, or switch from Wi-Fi to your phone’s own data.';
const DAY='This email has had several links today. Open the newest one, or try again tomorrow.';
const CROWD='Many people are signing in right now. Wait a minute, then tap the button again.';
/** The sign-in service limits each of our servers, not each person. Nothing was used up, so the same try works a little later. */
export function crowded(error:{status?:number}|null){return error?.status===429?new BusyError(CROWD):null;}
/** Too many tries from one network or for one address. Safe to show: it says nothing about any account. */
export class BusyError extends Error {
 constructor(message=WAIT){super(message);}
}
function keys(request:Request,identifier:string,channel:string) {
 const c=settings();
 // Vercel overwrites x-vercel-forwarded-for. Never trust caller-supplied X-Forwarded-For.
 const ip=process.env.VERCEL==='1' ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() : 'isolated-local';
 if(!ip || !c.rateSecret) throw new Error('Rate limiting unavailable.');
 const hash=(value:string)=>createHmac('sha256',c.rateSecret!).update(value).digest('hex');
 const prefix=channel==='login'?'':channel+':';
 return {p_ip_hash:hash(`${prefix}ip:${ip}`),p_identifier_hash:hash(`${prefix}identifier:${identifier}`)};
}
/** Passwords and emailed links count separately, so a full church can ask for links on one Wi-Fi. */
export async function consumeLoginLimit(request:Request,identifier:string,channel='login') {
 const admin=authAdminClient();
 const {data,error}=await admin.rpc(channel==='link'?'consume_link_limits':'consume_auth_limits',keys(request,identifier,channel));
 if(error) throw new Error('Rate limiting unavailable.');
 if(data==='day') throw new BusyError(DAY);
 if(data!==true&&data!=='ok') throw new BusyError();
 return admin;
}
/** A correct password gives back the try it used. Failing to give it back never fails the sign-in. */
export async function releaseLoginLimit(request:Request,identifier:string) {
 try { await authAdminClient().rpc('release_auth_attempt',keys(request,identifier,'login')); } catch {/* The try stays counted. */}
}
