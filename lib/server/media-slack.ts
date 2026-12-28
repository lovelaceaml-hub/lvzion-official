import 'server-only';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {slackChannelSlug} from '../media-team/model';

const SLACK_API='https://slack.com/api';

export function slackConfigured():boolean{
 return Boolean(process.env.SLACK_BOT_TOKEN?.trim());
}

export function verifySlackSignature(rawBody:string,timestamp:string|null,signature:string|null):boolean{
 const secret=process.env.SLACK_SIGNING_SECRET?.trim();
 if(!secret||!timestamp||!signature)return false;
 const ts=Number(timestamp);
 if(!Number.isFinite(ts)||Math.abs(Math.floor(Date.now()/1000)-ts)>300)return false;
 const expected='v0='+createHmac('sha256',secret).update(`v0:${timestamp}:${rawBody}`).digest('hex');
 const a=Buffer.from(expected,'utf8');
 const b=Buffer.from(signature,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}

export async function createSlackChannel(name:string,topic?:string):Promise<{ok:true;id:string;name:string}|{ok:false;error:string}>{
 const token=process.env.SLACK_BOT_TOKEN?.trim();
 if(!token)return {ok:false,error:'SLACK_BOT_TOKEN is not configured.'};
 const slug=slackChannelSlug(name);
 if(!slug)return {ok:false,error:'Enter a valid channel name.'};

 const res=await fetch(`${SLACK_API}/conversations.create`,{
  method:'POST',
  headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
  body:JSON.stringify({name:slug,is_private:false}),
  signal:AbortSignal.timeout(8_000),
 }).catch(()=>null);
 if(!res||!res.ok)return {ok:false,error:'Could not reach Slack.'};
 const json=await res.json().catch(()=>null) as {ok?:boolean;error?:string;channel?:{id?:string;name?:string}}|null;
 if(!json?.ok||!json.channel?.id){
  return {ok:false,error:json?.error==='name_taken'?'That Slack channel already exists — enter its Channel ID to link it.':'Slack error: '+(json?.error??'unknown')};
 }
 if(topic){
  await fetch(`${SLACK_API}/conversations.setTopic`,{
   method:'POST',
   headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
   body:JSON.stringify({channel:json.channel.id,topic:topic.slice(0,250)}),
   signal:AbortSignal.timeout(5_000),
  }).catch(()=>{});
 }
 return {ok:true,id:json.channel.id,name:json.channel.name??slug};
}

export async function postSlackMessage(channelId:string,text:string):Promise<boolean>{
 const token=process.env.SLACK_BOT_TOKEN?.trim();
 if(!token||!channelId)return false;
 const res=await fetch(`${SLACK_API}/chat.postMessage`,{
  method:'POST',
  headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
  body:JSON.stringify({channel:channelId,text:text.slice(0,3000),unfurl_links:false}),
  signal:AbortSignal.timeout(5_000),
 }).catch(()=>null);
 if(!res||!res.ok)return false;
 const json=await res.json().catch(()=>null) as {ok?:boolean}|null;
 return Boolean(json?.ok);
}
