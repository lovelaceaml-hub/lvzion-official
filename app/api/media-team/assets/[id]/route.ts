import {mediaTeamAvailability} from '../../../../../lib/server/media-team-access';
import {mediaId} from '../../../../../lib/media-team/model';
import {memberClient} from '../../../../../lib/server/supabase';
import {createMediaReadUrl} from '../../../../../lib/server/media-assets';

export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});

export async function GET(_req:Request,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;
 if(!mediaId.test(id))return json({error:'Invalid asset.'},400);
 const client=await memberClient();
 if(!client)return json({error:'Sign in required.'},401);
 const availability=await mediaTeamAvailability(client);
 if(availability==='denied')return json({error:'Media Department is not available.'},404);
 if(availability==='unavailable')return json({error:'Could not check Media Department access.'},503);

 const {data,error}=await client.rpc('media_team_asset_access',{p_asset:id});
 if(error||!data||typeof data!=='object')return json({error:'Asset not available.'},404);
 const rec=data as {source?:string;storage_path?:string|null};
 if(rec.source!=='upload'||!rec.storage_path)return json({error:'Asset has no uploaded file.'},404);

 const signedUrl=await createMediaReadUrl(rec.storage_path);
 if(!signedUrl)return json({error:'Could not load asset.'},503);

 return new Response(null,{
  status:302,
  headers:{
   Location:signedUrl,
   'Cache-Control':'private, no-store',
   Vary:'Cookie',
  },
 });
}
