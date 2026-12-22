import {requireMember} from '../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders,errorReply,badDatabaseReply,guardedJSON,envelope,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc,uuid} from '../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_owner_roster'));
 if(error)return badDatabaseReply(error.code);
 return NextResponse.json(data,{headers:privateHeaders});
}
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let input;try{input=envelope(await guardedJSON(request,16000));}
 catch{return errorReply(400,'Invalid access-management request.');}
 const {action}=input;
 if(action.type==='team_leader_appoint'||action.type==='team_leader_remove'){
  if(team===null)return invalidWorkMissionTeam();
  if(!uuid(action.memberId)||Object.keys(action).some(key=>key!=='type'&&key!=='memberId'))
   return errorReply(400,'Invalid team appointment.');
 }
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_owner_access',{
  p_expected:input.expectedVersion,p_key:input.key,p_action:input.action
 }));
 if(error)return badDatabaseReply(error.code);
 return NextResponse.json(data,{headers:privateHeaders});
}