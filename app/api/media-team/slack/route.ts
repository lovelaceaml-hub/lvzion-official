import {mediaTeamAvailability} from '../../../../lib/server/media-team-access';
import {mediaId,slackChannelSlug,type MediaView} from '../../../../lib/media-team/model';
import {memberClient} from '../../../../lib/server/supabase';
import {createSlackChannel,slackConfigured} from '../../../../lib/server/media-slack';

export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});

/** Coordinator endpoint to auto-create a Slack channel for a project when SLACK_BOT_TOKEN is configured. */
export async function POST(req:Request){
 const origin=process.env.LVZ_APP_ORIGIN;
 if(!origin||req.headers.get('origin')!==origin||!/^(application\/json)(?:$|;)/i.test(req.headers.get('content-type')??'')){
  return json({error:'Invalid origin or content type.'},403);
 }
 const client=await memberClient();
 if(!client)return json({error:'Sign in required.'},401);
 const availability=await mediaTeamAvailability(client);
 if(availability==='denied')return json({error:'Media Department is not available.'},404);
 if(availability==='unavailable')return json({error:'Could not check Media Department access.'},503);

 const body=await req.json().catch(()=>null) as {event?:unknown;channelName?:unknown;workspaceUrl?:unknown;requestId?:unknown}|null;
 const eventId=typeof body?.event==='string'?body.event:'';
 const requestId=typeof body?.requestId==='string'?body.requestId:'';
 if(!mediaId.test(eventId)||!mediaId.test(requestId))return json({error:'Invalid request.'},400);

 const {data:view,error:viewErr}=await client.rpc('media_team_view',{p_event:eventId});
 if(viewErr||!view)return json({error:'Not authorized.'},403);
 const typed=view as MediaView;
 if(typed.role!=='manager')return json({error:'Coordinator access required.'},403);
 const project=typed.events[0];
 if(!project)return json({error:'Project not found.'},404);

 const requestedName=typeof body?.channelName==='string'&&body.channelName.trim()
  ?slackChannelSlug(body.channelName)
  :slackChannelSlug('proj-'+project.title);
 if(!requestedName)return json({error:'Enter a valid channel name.'},400);

 if(!slackConfigured()){
  return json({
   error:'SLACK_BOT_TOKEN is not configured on the server yet. Save the channel name manually to link it now.',
   configured:false,
  },501);
 }

 const created=await createSlackChannel(requestedName,`LV Zion Media Department · ${project.title}`);
 if(!created.ok)return json({error:created.error},400);

 const workspaceUrl=typeof body?.workspaceUrl==='string'?body.workspaceUrl.trim():(project.slack_workspace_url??'');
 const {error:saveErr}=await client.rpc('media_team_command',{
  p_action:'slack',
  p:{
   event:eventId,
   channelName:created.name,
   channelId:created.id,
   workspaceUrl,
   syncEnabled:true,
  },
  p_request:requestId,
 });
 if(saveErr)return json({error:'Slack channel created (#'+created.name+'), but could not save to project.'},503);

 return json({ok:true,channelId:created.id,channelName:created.name},200);
}
