import {requireMember} from '../../../../lib/server/supabase';
import {NextResponse} from 'next/server';
import {privateHeaders,errorReply,badDatabaseReply,guardedJSON,envelope,uuid,readWorkMissionTeam,invalidWorkMissionTeam,teamRpc} from '../../../../lib/morning-prayer/server';
export const dynamic='force-dynamic';
const DATE=/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const text=(value:unknown,max:number)=>typeof value==='string'&&value.length<=max;
/** A date's event label and reading, or the days a PWP week covers. The database checks the caller's permission and the link. */
export async function POST(request:Request){
 const team=readWorkMissionTeam(request);
 if(team===undefined)return invalidWorkMissionTeam();
 let value;try{value=envelope(await guardedJSON(request,4000));}
 catch{return errorReply(400,'Invalid details.');}
 const a=value.action;
 const valid=a.type==='date_details'
  ?Object.keys(a).every(k=>['type','occurrenceId','eventLabel','readingRef','readingTitle','readingUrl'].includes(k))&&uuid(a.occurrenceId)
   &&text(a.eventLabel,80)&&text(a.readingRef,120)&&text(a.readingTitle,120)&&text(a.readingUrl,300)
  :a.type==='pwp_dates'
  ?Object.keys(a).every(k=>['type','key','startsOn','endsOn'].includes(k))&&typeof a.key==='string'&&/^pwp-[0-9]{4}-(0[1-9]|1[0-2])-week-[1-5]$/.test(a.key)
   &&typeof a.startsOn==='string'&&DATE.test(a.startsOn)&&typeof a.endsOn==='string'&&DATE.test(a.endsOn)
  :false;
 if(!valid)return errorReply(400,'Invalid details.');
 let client;try{client=await requireMember();}catch{return errorReply(401,'Sign in required.');}
 const {data,error}=await teamRpc(team,client.rpc('mpg_details_command',{p_expected:value.expectedVersion,p_key:value.key,p_action:a}));
 if(error)return badDatabaseReply(error.code);
 return NextResponse.json(data,{headers:privateHeaders});
}
