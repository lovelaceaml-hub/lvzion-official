import {mediaTeamAvailability} from '../../../lib/server/media-team-access';
import {mediaId,type MediaView} from '../../../lib/media-team/model';
import {memberClient} from '../../../lib/server/supabase';
import {canSyncSlackChannel,postSlackMessage,slackConfigured} from '../../../lib/server/media-slack';
export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
const actions=new Set([
 'roster','create','edit','person','remove-person','task','edit-task',
 'start','submit','complete','decide','deliver','discussion','decision',
 'asset','edit-asset','delete-asset','slack','resolve','ai-job','ai-job-cancel',
]);
const stamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const slackMirrored=new Set(['discussion','decision','submit','decide','ai-job']);

export async function GET(req:Request){
 const query=new URL(req.url).searchParams.getAll('event');
 const event=query[0]??null;
 if(query.length>1||(event!==null&&!mediaId.test(event)))return json({error:'Invalid project.'},400);
 const client=await memberClient();
 if(!client)return json({error:'Sign in required.'},401);
 const availability=await mediaTeamAvailability(client);
 if(availability==='denied')return json({error:'Media Department is not available.'},404);
 if(availability==='unavailable')return json({error:'Could not check Media Department access.'},503);
 const {data,error}=await client.rpc('media_team_view',{p_event:event});
 if(error?.code&&['42501','22P02','42883','PGRST202'].includes(error.code))return json({error:'Media Department is not available.'},404);
 if(error||!data)return json({error:'Could not read Media Department.'},503);
 return json(data,200);
}

export async function POST(req:Request){
 // Next may reconstruct its request URL with an internal host behind a proxy.
 const origin=process.env.LVZ_APP_ORIGIN;
 if(!origin||req.headers.get('origin')!==origin||!/^(application\/json)(?:$|;)/i.test(req.headers.get('content-type')??''))return json({error:'Invalid origin or content type.'},403);
 const client=await memberClient();
 if(!client)return json({error:'Sign in required.'},401);
 const availability=await mediaTeamAvailability(client);
 if(availability==='denied')return json({error:'Media Department is not available.'},404);
 if(availability==='unavailable')return json({error:'Could not check Media Department access.'},503);
 let raw:unknown;
 try{const body=await req.text();if(body.length>28000)return json({error:'Message too long.'},413);raw=JSON.parse(body);}
 catch{return json({error:'Invalid request.'},400);}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return json({error:'Invalid request.'},400);
 const {action,requestId,data}=raw as {action?:string;requestId?:string;data?:Record<string,unknown>};
 if(!action||!actions.has(action)||!requestId||!mediaId.test(requestId)||!data||typeof data!=='object'||Array.isArray(data))return json({error:'Invalid request.'},400);
 for(const key of ['callAt','dueAt']){
  const time=data[key];
  if(time!==undefined&&(typeof time!=='string'||!stamp.test(time)||!Number.isFinite(Date.parse(time))))return json({error:'Invalid Pacific call or due time.'},400);
 }
 if(action==='slack'&&data.syncEnabled===true){
  const event=typeof data.event==='string'?data.event:'';
  const channel=typeof data.channelId==='string'?data.channelId:'';
  if(!mediaId.test(event))return json({error:'Invalid project.'},400);
  const {data:view,error}=await client.rpc('media_team_view',{p_event:event});
  if(error||!view||(view as MediaView).role!=='manager')return json({error:'Coordinator access required.'},403);
  if(!await canSyncSlackChannel(channel))return json({error:'Live sync requires an approved private Slack channel.'},400);
 }
 const {data:result,error}=await client.rpc('media_team_command',{p_action:action,p:data,p_request:requestId});
 if(error){
  if(error.code==='PGRST202'||error.code==='42883')return json({error:'Media Department is not active.'},404);
  if(error.code==='42501')return json({error:'This action is not available to you.'},403);
  if(error.code==='22023'||error.code==='22P02'||error.code?.startsWith('23'))return json({error:'Check the fields, roles and current stage, then try again.'},400);
  return json({error:'Could not save. Refresh the project and check the result before retrying.'},503);
 }

 // Best-effort non-blocking Slack mirror when Slack bot sync is configured for this project.
 const eventId=typeof result?.event==='string'?result.event:typeof data.event==='string'?data.event:null;
 if(slackConfigured()&&eventId&&slackMirrored.has(action)){
  void Promise.resolve(client.rpc('media_team_view',{p_event:eventId})).then(({data:view})=>{
   const ev=(view as MediaView|null)?.events?.[0];
   if(!ev?.slack_sync_enabled||!ev.slack_channel_id)return;
   const prefix=`*[${ev.title}]*`;
   const text=action==='decision'?`${prefix} Decision pinned: ${String(data.body??'')}`
    :action==='discussion'?`${prefix} Update: ${String(data.body??'')}`
    :action==='ai-job'?`${prefix} Queued @${String(data.model??'ai')}: ${String(data.prompt??'')}`
    :action==='submit'?`${prefix} New deliverable cut submitted for review.`
    :`${prefix} Review decision: ${String(data.decision??'')}${data.note?` — ${String(data.note)}`:''}`;
   return postSlackMessage(ev.slack_channel_id,text);
  }).catch(()=>{});
 }

 return json(result,200);
}
