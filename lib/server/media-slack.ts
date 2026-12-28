import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {slackChannelSlug} from '../media-team/model';
import {isRestrictedSlackChannel,slackChannelAllowed} from '../media-team/slack-policy';

const SLACK_API='https://slack.com/api';

export function slackConfigured():boolean{
 return process.env.LVZ_MEDIA_SLACK_ENABLED==='true'&&Boolean(process.env.SLACK_BOT_TOKEN?.trim());
}

export async function canSyncSlackChannel(channelId:string):Promise<boolean>{
 if(!slackConfigured()||!slackChannelAllowed(channelId,{
  enabled:process.env.LVZ_MEDIA_SLACK_ENABLED,
  approvedChannels:process.env.LVZ_MEDIA_SLACK_CHANNEL_IDS,
 }))return false;
 const token=process.env.SLACK_BOT_TOKEN!.trim();
 const res=await fetch(`${SLACK_API}/conversations.info?channel=${encodeURIComponent(channelId)}`,{
  headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(5_000),
 }).catch(()=>null);
 if(!res?.ok)return false;
 const json=await res.json().catch(()=>null) as {ok?:boolean;channel?:unknown}|null;
 return json?.ok===true&&isRestrictedSlackChannel(channelId,json.channel);
}

export function verifySlackSignature(rawBody:string,timestamp:string|null,signature:string|null):boolean{
 const secret=process.env.SLACK_SIGNING_SECRET?.trim();
 if(!slackConfigured()||!secret||!timestamp||!signature)return false;
 const ts=Number(timestamp);
 if(!Number.isFinite(ts)||Math.abs(Math.floor(Date.now()/1000)-ts)>300)return false;
 const expected='v0='+createHmac('sha256',secret).update(`v0:${timestamp}:${rawBody}`).digest('hex');
 const a=Buffer.from(expected,'utf8');
 const b=Buffer.from(signature,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}

export async function createSlackChannel(name:string):Promise<{ok:true;id:string;name:string}|{ok:false;error:string}>{
 const token=process.env.SLACK_BOT_TOKEN?.trim();
 if(!token||!slackConfigured())return {ok:false,error:'Slack integration is not enabled.'};
 const slug=slackChannelSlug(name);
 if(!slug)return {ok:false,error:'Enter a valid channel name.'};

 const res=await fetch(`${SLACK_API}/conversations.create`,{
  method:'POST',
  headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
  body:JSON.stringify({name:slug,is_private:true}),
  signal:AbortSignal.timeout(8_000),
 }).catch(()=>null);
 if(!res||!res.ok)return {ok:false,error:'Could not reach Slack.'};
 const json=await res.json().catch(()=>null) as {ok?:boolean;error?:string;channel?:{id?:string;name?:string}}|null;
 if(!json?.ok||!json.channel?.id){
  return {ok:false,error:json?.error==='name_taken'?'That Slack channel already exists — enter its Channel ID to link it.':'Slack error: '+(json?.error??'unknown')};
 }
 return {ok:true,id:json.channel.id,name:json.channel.name??slug};
}

export async function postSlackMessage(channelId:string,text:string):Promise<boolean>{
 const token=process.env.SLACK_BOT_TOKEN?.trim();
 if(!token||!await canSyncSlackChannel(channelId))return false;
 const res=await fetch(`${SLACK_API}/chat.postMessage`,{
  method:'POST',
  headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
  body:JSON.stringify({channel:channelId,text:text.slice(0,3000),unfurl_links:false,unfurl_media:false}),
  signal:AbortSignal.timeout(5_000),
 }).catch(()=>null);
 if(!res||!res.ok)return false;
 const json=await res.json().catch(()=>null) as {ok?:boolean}|null;
 return Boolean(json?.ok);
}
