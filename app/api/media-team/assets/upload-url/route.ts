import {mediaTeamAvailability} from '../../../../../lib/server/media-team-access';
import {mediaId} from '../../../../../lib/media-team/model';
import {memberClient} from '../../../../../lib/server/supabase';
import {createMediaUploadTarget,isAllowedMediaMime,MAX_MEDIA_ASSET_BYTES,mediaKindFromMime} from '../../../../../lib/server/media-assets';

export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});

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

 const body=await req.json().catch(()=>null) as {event?:unknown;filename?:unknown;mimeType?:unknown;fileSize?:unknown;guide?:unknown}|null;
 const eventId=typeof body?.event==='string'?body.event:'';
 const filename=typeof body?.filename==='string'?body.filename.trim():'';
 const mimeType=typeof body?.mimeType==='string'?body.mimeType.trim():'';
 const fileSize=typeof body?.fileSize==='number'?body.fileSize:-1;

 if(!mediaId.test(eventId)||!filename||filename.length>200)return json({error:'Choose a valid file and project.'},400);
 if(!isAllowedMediaMime(mimeType))return json({error:'Upload an image, video, audio, or PDF file.'},400);
 if(!Number.isFinite(fileSize)||fileSize<=0||fileSize>MAX_MEDIA_ASSET_BYTES)return json({error:'File must be under 250 MB.'},400);

 // Verify caller has project read/member access before minting an upload URL.
 const {error:accessError}=await client.rpc('media_team_view',{p_event:eventId});
 if(accessError)return json({error:'Not authorized for this project.'},403);

 if(body?.guide===true||filename==='production-guide.txt'){
  if(body?.guide!==true||filename!=='production-guide.txt'||mimeType!=='text/plain'||fileSize>5*1024*1024)return json({error:'Invalid guide upload.'},400);
  const ready=await client.rpc('media_team_guide_publish_ready',{p_event:eventId});
  if(ready.error||ready.data!==true)return json({error:'Guide publication is not available for this project.'},403);
 }
 const target=await createMediaUploadTarget(eventId,filename,mimeType);
 if(!target)return json({error:'Storage upload is not ready yet.'},503);

 return json({
  ok:true,
  storagePath:target.storagePath,
  signedUrl:target.signedUrl,
  token:target.token,
  mediaKind:mediaKindFromMime(mimeType),
 },200);
}
