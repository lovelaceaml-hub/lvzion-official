import {body,reply} from '../../../../lib/server/http';
import {parseStudySettings} from '../../../../lib/study-rooms/settings';
import {memberClient,signInRequired} from '../../../../lib/study-rooms/server';
export const dynamic='force-dynamic';

const OWNER_REQUIRED='Only the owner can change these settings.';

export async function GET(){
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('study_room_settings',{p_command:null});
 if(error)return reply({error:error.code==='42501'?OWNER_REQUIRED:'Owner settings are unavailable.'},error.code==='42501'?403:503);
 return reply(data);
}

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 try{command=parseStudySettings(await body(request));}catch{return reply({error:'Invalid settings change.'},400);}
 const {data,error}=await client.rpc('study_room_settings',{p_command:command});
 if(error){
  const status=error.code==='42501'?403:error.code==='22023'?400:503;
  return reply({error:status===403?OWNER_REQUIRED:status===400?(command.action==='firstDay.set'?'Choose a day after today and within one year.':command.action==='oldLastDay.set'?'Choose a day from yesterday to one year ahead.':'That change could not be saved. Refresh and try again.'):'Unable to save. Please try again.'},status);
 }
 return reply(data);
}
