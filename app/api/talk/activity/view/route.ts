import {memberClient,signInRequired} from '../../../../../lib/server/member-route';
import {reply} from '../../../../../lib/server/http';
import {activityView} from '../../../../../lib/talk/activity-view';
import {talkFailure} from '../../../../../lib/talk/contract';
import {readAnnouncementActivity} from '../../../../../lib/announcements/activity';

export const dynamic='force-dynamic';

export async function GET(request:Request){
 if(process.env.LVZ_TALK_V2_ENABLED!=='true')return reply({code:'NOT_FOUND'},404);
 if(new URL(request.url).search)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const talk=await client.rpc('talk_activity');
 const missing=talk.error?.code==='PGRST202'||talk.error?.code==='42883';
 if(talk.error&&!missing){
  const failure=talkFailure(talk.error);
  return reply(failure,failure.status);
 }
 let workspace:unknown;
 const notices=await readAnnouncementActivity(async name=>{
  const result=await client.rpc(name);
  if(!result.error)workspace=result.data;
  return result;
 });
 return reply(activityView(talk.error?null:talk.data,notices,workspace));
}
