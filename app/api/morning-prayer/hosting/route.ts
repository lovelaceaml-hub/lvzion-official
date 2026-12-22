import {requireMember} from '../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders,errorReply,badDatabaseReply,guardedJSON,envelope,uuid,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc} from '../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
/** Pause or resume one person's hosting. The database checks the caller manages the schedule. */
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let value;try{value=envelope(await guardedJSON(request,2000));}
 catch{return errorReply(400,'Invalid hosting change.');}
 const a=value.action;
 if(Object.keys(a).some(k=>!['type','memberId'].includes(k))||!['pause_host','resume_host'].includes(String(a.type))||!uuid(a.memberId))
  return errorReply(400,'Invalid hosting change.');
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_hosting_command',{p_expected:value.expectedVersion,p_key:value.key,p_action:a}));
 if(error)return badDatabaseReply(error.code);
 return NextResponse.json(data,{headers:privateHeaders});
}
