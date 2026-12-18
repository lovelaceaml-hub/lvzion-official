import 'server-only';
import {timingSafeEqual} from 'node:crypto';
import {sendNotification} from 'web-push';
import {isPushService} from '../notifications/contract';
import {authAdminClient} from './supabase';
import {settings} from './config';

/**
 * Phone notifications (docs/notifications/PRIVACY.md). Off unless LVZ_PUSH_ENABLED is true and both server keys
 * exist. The text was composed by the database under the privacy rules; this only encrypts and delivers it.
 */
export function pushKeys():{publicKey:string;privateKey:string}|null{
 const publicKey=process.env.LVZ_VAPID_PUBLIC_KEY,privateKey=process.env.LVZ_VAPID_PRIVATE_KEY;
 if(process.env.LVZ_PUSH_ENABLED!=='true'||!publicKey||!privateKey)return null;
 return {publicKey,privateKey};
}
export const calendarLinkEnabled=()=>process.env.LVZ_CALENDAR_LINK_ENABLED==='true';

/** The scheduler and Vercel send Authorization: Bearer CRON_SECRET. */
export function senderAuthorized(header:string|null):boolean{
 const secret=process.env.CRON_SECRET;
 if(!secret||secret.length<32||!header)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}

type Claimed={id:string;kind:string;title:string;body:string;url:string;subscriptions:{id:string;endpoint:string;p256dh:string;auth:string}[]};
type Outcome={id:string;sent:string[];gone:string[];failed:string[]};

/** One run: claim what is due, deliver to every phone of each member, report back. Counts only in the answer. */
export async function dispatchPush(limit=50):Promise<{claimed:number;delivered:number;gone:number;failed:number}>{
 const keys=pushKeys();
 if(!keys)return {claimed:0,delivered:0,gone:0,failed:0};
 const admin=authAdminClient();
 const {data,error}=await admin.rpc('push_claim',{p_limit:limit});
 if(error)throw new Error('Claim failed');
 const batch=(Array.isArray(data)?data:[]) as Claimed[];
 const subject=settings().origin;
 const outcomes:Outcome[]=await Promise.all(batch.map(async item=>{
  const out:Outcome={id:item.id,sent:[],gone:[],failed:[]};
  const payload=JSON.stringify({title:item.title,body:item.body,url:item.url,tag:item.kind==='test'?'lvz-test':'lvz-'+item.id});
  await Promise.all(item.subscriptions.map(async s=>{
   // Only the browsers' push services, checked again here: anything else is forgotten, never contacted.
   if(!isPushService(s.endpoint)){out.gone.push(s.id);return;}
   try{
    await sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},payload,
     {vapidDetails:{subject,publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:item.kind==='reminders'?43200:21600,urgency:'normal',timeout:10000});
    out.sent.push(s.id);
   }catch(e){
    const status=(e as {statusCode?:number}).statusCode;
    (status===404||status===410?out.gone:out.failed).push(s.id);
   }
  }));
  return out;
 }));
 if(outcomes.length){
  const reported=await admin.rpc('push_report',{p_results:outcomes});
  if(reported.error)throw new Error('Report failed');
 }
 const count=(k:'sent'|'gone'|'failed')=>outcomes.reduce((n,o)=>n+o[k].length,0);
 return {claimed:batch.length,delivered:count('sent'),gone:count('gone'),failed:count('failed')};
}
