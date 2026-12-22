import {requireMember} from '../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders,errorReply,guardedJSON,envelope,importReply,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc} from '../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
/** Save one reviewed part of the yearly schedule, PWP weeks, or publish every checked draft. The database checks permission. */
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let value;try{value=envelope(await guardedJSON(request,130000));}
 catch{return errorReply(400,'Invalid import.');}
 const a=value.action;
 const valid=a.type==='schedule_import'?Array.isArray(a.rows)&&a.rows.length>=1&&a.rows.length<=62&&a.checked===true&&Array.isArray(a.reviewed)&&a.reviewed.length===a.rows.length&&a.reviewed.every(k=>typeof k==='string')&&Object.keys(a).length===4
  :a.type==='pwp_import'?Array.isArray(a.weeks)&&a.weeks.length>=1&&a.weeks.length<=60&&a.checked===true&&Object.keys(a).length===3
  :a.type==='publish_checked'&&Object.keys(a).length===1;
 if(!valid)return errorReply(400,'Invalid import.');
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_import_command',{p_expected:value.expectedVersion,p_key:value.key,p_action:a}));
 if(error)return importReply(error);
 return NextResponse.json(data,{headers:privateHeaders});
}
