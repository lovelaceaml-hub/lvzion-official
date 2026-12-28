import {mediaTeamAvailability} from '../../../../lib/server/media-team-access';
import {mediaId,type MediaView} from '../../../../lib/media-team/model';
import {authAdminClient,memberClient} from '../../../../lib/server/supabase';
import {mediaAiDispatchUnavailable,tryExecuteAiJob} from '../../../../lib/server/media-ai-dispatch';
import {postSlackMessage,slackConfigured} from '../../../../lib/server/media-slack';

export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});

/** Run a queued @model AI job immediately when server credentials are available. */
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

 const body=await req.json().catch(()=>null) as {event?:unknown;job?:unknown}|null;
 const eventId=typeof body?.event==='string'?body.event:'';
 const jobId=typeof body?.job==='string'?body.job:'';
 if(!mediaId.test(eventId)||!mediaId.test(jobId))return json({error:'Invalid AI job.'},400);

 const {data:view,error}=await client.rpc('media_team_view',{p_event:eventId});
 if(error||!view)return json({error:'Not authorized.'},403);
 const typed=view as MediaView;
 if(typed.role!=='manager')return json({error:'Only a coordinator may run a paid AI job.'},403);
 const project=typed.events[0];
 const job=(typed.ai_jobs??[]).find(j=>j.id===jobId&&j.event_id===eventId);
 if(!project||!job)return json({error:'AI job not found.'},404);
 if(job.status!=='queued')return json({error:'Only queued jobs can be dispatched.'},400);

 const unavailable=mediaAiDispatchUnavailable(job.model_handle);
 if(unavailable)return json({ok:true,executed:false,message:unavailable},200);
 const admin=authAdminClient();
 const {data:claimed,error:claimError}=await admin.rpc('media_team_ai_job_finish',{p_job:jobId,p_status:'running',p_summary:''});
 if(claimError)return json({error:'Could not claim AI job. Refresh before retrying.'},503);
 if(claimed!==true)return json({error:'This job is no longer queued.'},409);

 const tasksSummary=typed.tasks.slice(0,15).map(t=>`- ${t.title} (${t.state})`).join('\n');
 const assetsSummary=(typed.assets??[]).slice(0,15).map(a=>`- [${a.category}] ${a.title}`).join('\n');
 const outcome=await tryExecuteAiJob({
  projectTitle:project.title,
  brief:project.brief,
  tasksSummary,
  assetsSummary,
  modelHandle:job.model_handle,
  prompt:job.prompt,
 });

 if(!outcome.executed){
  const {data:failed,error:finishError}=await admin.rpc('media_team_ai_job_finish',{p_job:jobId,p_status:'failed',p_summary:outcome.reason});
  if(finishError||failed!==true)return json({error:'AI job stopped or its result could not be recorded. Refresh before retrying.'},409);
  return json({ok:true,executed:false,message:outcome.reason},200);
 }

 const {data:completed,error:finishError}=await admin.rpc('media_team_ai_job_finish',{p_job:jobId,p_status:'completed',p_summary:outcome.summary});
 if(finishError||completed!==true)return json({error:'AI job stopped or its result could not be recorded. Refresh before retrying.'},409);
 if(slackConfigured()&&project.slack_sync_enabled&&project.slack_channel_id){
  void postSlackMessage(
   project.slack_channel_id,
   `*[${project.title}]* @${job.model_handle} finished:\n${outcome.summary.slice(0,1500)}`,
  ).catch(()=>{});
 }

 return json({ok:true,executed:true,summary:outcome.summary},200);
}
