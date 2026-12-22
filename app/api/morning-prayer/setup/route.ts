import {requireMember} from '../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders as headers,envelope,errorReply,guardedJSON,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc} from '../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let data;try{data=envelope(await guardedJSON(request,16000));}catch{return errorReply(400,'Invalid command envelope.');}
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data:result,error}=await teamRpc(team,client.rpc('mpg_live_setup',{p_expected:data.expectedVersion,p_key:data.key,p_action:data.action}));
 if(error){const forbidden=error.code==='42501',conflict=['23505','40001'].includes(error.code);
 return NextResponse.json({error:forbidden?'This action is not permitted.':conflict?'The schedule or material already exists or has changed. Refresh and review.':'Invalid or unverified schedule/material. Review your input.'},{status:forbidden?403:conflict?409:400,headers});}
 return NextResponse.json(result,{headers});
}
