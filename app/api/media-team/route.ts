import {memberClient} from '../../../lib/server/supabase';
export const dynamic='force-dynamic';
const json=(value:unknown,status:number)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actions=new Set(['roster','create','edit','person','remove-person','task','edit-task','start','submit','complete','decide','deliver','discussion','decision']);
const stamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export async function POST(req:Request){
 // Next may reconstruct its request URL with an internal host behind a proxy.
 const origin=process.env.LVZ_APP_ORIGIN;
 if(!origin||req.headers.get('origin')!==origin||!/^(application\/json)(?:$|;)/i.test(req.headers.get('content-type')??''))return json({error:'Invalid origin or content type.'},403);
 const client=await memberClient();
 if(!client)return json({error:'Sign in required.'},401);
 let raw:unknown;
 try{const body=await req.text();if(body.length>10000)return json({error:'Message too long.'},413);raw=JSON.parse(body);}
 catch{return json({error:'Invalid request.'},400);}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return json({error:'Invalid request.'},400);
 const {action,requestId,data}=raw as {action?:string;requestId?:string;data?:Record<string,unknown>};
 if(!action||!actions.has(action)||!requestId||!id.test(requestId)||!data||typeof data!=='object'||Array.isArray(data))return json({error:'Invalid request.'},400);
 for(const key of ['callAt','dueAt']){
  const time=data[key];
  if(time!==undefined&&(typeof time!=='string'||!stamp.test(time)||!Number.isFinite(Date.parse(time))))return json({error:'Invalid Pacific call or due time.'},400);
 }
 const {data:result,error}=await client.rpc('media_team_command',{p_action:action,p:data,p_request:requestId});
 if(error){
  if(error.code==='PGRST202'||error.code==='42883')return json({error:'Media Team is not active.'},404);
  if(error.code==='42501')return json({error:'This action is not available to you.'},403);
  if(error.code==='22023'||error.code==='22P02'||error.code?.startsWith('23'))return json({error:'Check the fields, roles and current stage, then try again.'},400);
  return json({error:'Could not save. Refresh the project and check the result before retrying.'},503);
 }
 return json(result,200);
}
