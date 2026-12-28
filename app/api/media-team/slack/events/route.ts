import {extractAiMention} from '../../../../../lib/media-team/mentions';
import {canSyncSlackChannel,postSlackMessage,verifySlackSignature} from '../../../../../lib/server/media-slack';
import {authAdminClient} from '../../../../../lib/server/supabase';

export const dynamic='force-dynamic';

/**
 * Inbound Slack Events API webhook for linked Media Department project channels.
 * Detects @claude, @codex, @gemini, @gpt, @little, and @resolve mentions and queues them in LVZ.
 */
export async function POST(req:Request){
 const rawBody=await req.text();
 if(rawBody.length>64000)return Response.json({error:'Payload too large.'},{status:413});

 const ts=req.headers.get('x-slack-request-timestamp');
 const sig=req.headers.get('x-slack-signature');
 if(!verifySlackSignature(rawBody,ts,sig)){
  return Response.json({error:'Invalid Slack signature.'},{status:401});
 }

 let payload:Record<string,unknown>;
 try{payload=JSON.parse(rawBody);}
 catch{return Response.json({error:'Invalid JSON.'},{status:400});}

 if(payload.type==='url_verification'&&typeof payload.challenge==='string'){
  return Response.json({challenge:payload.challenge},{status:200});
 }

 if(payload.type==='event_callback'&&payload.event&&typeof payload.event==='object'){
  const eventId=typeof payload.event_id==='string'?payload.event_id:'';
  if(!eventId||eventId.length>128)return Response.json({error:'Invalid Slack event ID.'},{status:400});
  const ev=payload.event as {type?:string;subtype?:string;bot_id?:string;channel?:string;text?:string};
  if((ev.type==='message'||ev.type==='app_mention')&&!ev.bot_id&&!ev.subtype&&ev.channel&&ev.text){
   const mention=extractAiMention(ev.text);
   if(mention&&await canSyncSlackChannel(ev.channel)){
    const {data,error}=await authAdminClient().rpc('media_team_slack_enqueue',{
     p_channel_id:ev.channel,
     p_model:mention.handle,
     p_prompt:mention.prompt,
     p_slack_event_id:eventId,
    });
    if(error)return Response.json({error:'Could not queue Slack event.'},{status:503});
    const res=data as {matched?:boolean;queued?:boolean;title?:string}|null;
    if(res?.matched&&res.queued){
     void postSlackMessage(
      ev.channel,
      `Queued *@${mention.handle}* for *${res.title??'project'}* in LVZ Media Department.`,
     ).catch(()=>{});
    }
   }
  }
 }

 return Response.json({ok:true},{status:200});
}
