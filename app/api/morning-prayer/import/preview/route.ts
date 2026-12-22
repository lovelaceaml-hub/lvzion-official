import {requireMember} from '../../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders,errorReply,guardedJSON,importReply,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc} from '../../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
/** Review a schedule file before saving: changes nothing. Only schedule managers may ask. */
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let body;try{body=await guardedJSON(request,240000);}catch{return errorReply(400,'Invalid import.');}
 const rows=(body as {rows?:unknown})?.rows;
 if(!body||typeof body!=='object'||Object.keys(body).length!==1||!Array.isArray(rows)||rows.length<1||rows.length>400)
  return errorReply(400,'The file must hold between 1 and 400 dates.');
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_import_preview',{p_rows:rows}));
 if(error)return importReply(error);
 return NextResponse.json(data,{headers:privateHeaders});
}
