import 'server-only';
import {createHash,timingSafeEqual} from 'node:crypto';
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

// Bearer token characters with optional trailing padding. Require a full match, including at newlines.
const DISPATCH_SECRET=/^[A-Za-z0-9._~+/-]{32,}={0,2}(?![\s\S])/;

/** A configured dedicated secret takes precedence, even if invalid. */
export function senderAuthorized(header:string|null):boolean{
 const secret=process.env.LVZ_PUSH_DISPATCH_SECRET??process.env.CRON_SECRET;
 if(!secret||!DISPATCH_SECRET.test(secret)||!header)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}

type Claimed={id:string;attempt:number;expiresAt:number;talk?:boolean;kind:string;title:string;body:string;url:string;subscriptions:{id:string;endpoint:string;p256dh:string;auth:string}[]};
type Outcome={id:string;attempt:number;expired:boolean;sent:string[];gone:string[];failed:string[]};

/** One run: claim what is due, deliver to every phone of each member, report back. Counts only in the answer. */
export async function dispatchPush(limit=50):Promise<{claimed:number;delivered:number;gone:number;failed:number}>{
 const keys=pushKeys();
 if(!keys)return {claimed:0,delivered:0,gone:0,failed:0};
 const admin=authAdminClient();
 const talkEnabled=process.env.LVZ_TALK_PUSH_ENABLED==='true';
 let claim=await admin.rpc(talkEnabled?'push_claim_for_delivery':'push_claim',
  talkEnabled?{p_limit:limit,p_talk_enabled:true}:{p_limit:limit});
 // An older schema can still deliver existing non-Talk notifications.
 if(talkEnabled&&(claim.error?.code==='PGRST202'||claim.error?.code==='42883')){
  claim=await admin.rpc('push_claim',{p_limit:limit});
 }
 const {data,error}=claim;
 if(error)throw new Error('Claim failed');
 const batch=(Array.isArray(data)?data:[]) as Claimed[];
 // A sender deployed before its matching migration must skip provider submission.
 if(batch.some(item=>!Number.isInteger(item.attempt)||item.attempt<1||!Number.isSafeInteger(item.expiresAt)))throw new Error('Missing claim version or deadline');
 const subject=settings().origin;
 const dispatched=await Promise.all(batch.map(async item=>{
  const out:Outcome={id:item.id,attempt:item.attempt,expired:false,sent:[],gone:[],failed:[]};
  let body=item.body;
  let subscriptions=item.subscriptions;
  if(item.talk===true||(typeof item.talk!=='boolean'&&item.title==='Talk')){
   // Only a matching sender schema can revalidate Talk immediately before delivery.
   if(!talkEnabled||item.talk!==true)return null;
   try{
    const {data,error}=await admin.rpc('push_talk_payload',{p_id:item.id,p_attempt:item.attempt});
    if(error||typeof data?.body!=='string'||!Array.isArray(data.subscriptions))return null;
    const active=new Set<string>(data.subscriptions);
    subscriptions=subscriptions.filter(device=>active.has(device.id));
    body=data.body;
   }catch{
    return null;
   }
  }
  const tag=item.kind==='test'?'lvz-test':'lvz-'+item.id;
  // A stable provider topic replaces an outstanding copy. The worker uses the corresponding display tag.
  const topic=createHash('sha256').update(tag).digest('base64url').slice(0,32);
  const payload=JSON.stringify({title:item.title,body,url:item.url,tag,expiresAt:item.expiresAt});
  await Promise.all(subscriptions.map(async s=>{
   const ttl=Math.min(item.kind==='reminders'?43200:21600,Math.floor((item.expiresAt-Date.now())/1000));
   if(ttl<=0){out.expired=true;return;}
   // Only the browsers' push services, checked again here: anything else is forgotten, never contacted.
   if(!isPushService(s.endpoint)){out.gone.push(s.id);return;}
   try{
    await sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},payload,
     {vapidDetails:{subject,publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:ttl,topic,urgency:'normal',timeout:10000});
    out.sent.push(s.id);
   }catch(e){
    const status=(e as {statusCode?:number}).statusCode;
    (status===404||status===410?out.gone:out.failed).push(s.id);
   }
  }));
  return out;
 }));
 const outcomes=dispatched.filter((outcome):outcome is Outcome=>outcome!==null);
 if(outcomes.length){
  let saved=false;
  // Retry the same report once before relying on lease recovery. Never send again in this dispatch.
  for(let tryReport=0;tryReport<2&&!saved;tryReport++){
   try{
    const reported=await admin.rpc('push_report',{p_results:outcomes});
    saved=!reported.error;
   }catch{
    // The database might already have committed this exact report.
   }
  }
  if(!saved)throw new Error('Report failed');
 }
 const count=(k:'sent'|'gone'|'failed')=>outcomes.reduce((n,o)=>n+o[k].length,0);
 return {claimed:batch.length,delivered:count('sent'),gone:count('gone'),failed:count('failed')};
}
