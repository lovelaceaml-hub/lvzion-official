import {requireMember} from '../../../lib/server/supabase';
import {body,reply} from '../../../lib/server/http';
import {parseSwitchCommand,parseSwitches} from '../../../lib/module-switches';
export const dynamic='force-dynamic';
/** Owner module switches (hm-p03). Owner only; the database decides who that is. */
export async function GET(){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 const {data,error}=await client.rpc('module_switches');
 if(error)return reply({error:error.code==='42501'?'Only the owner opens, pauses or retires apps.':'The app list is unavailable.'},error.code==='42501'?403:503);
 try{return reply(parseSwitches(data));}catch{return reply({error:'The app list is unavailable.'},503);}
}
export async function POST(request:Request){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 let command;try{command=parseSwitchCommand(await body(request,4096));}catch(e){return reply({error:e instanceof Error?e.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc('module_switch_command',{p_command:command});
 if(error){
  const status=error.code==='42501'?403:error.code==='40001'?409:422;
  // The database messages for this command are written for people (see the migration); anything else stays generic.
  const message=error.code==='42501'?'Only the owner opens, pauses or retires apps.':error.code==='22023'||error.code==='40001'?error.message:'The change could not be saved. Nothing was changed.';
  return reply({error:message},status);
 }
 return reply(data);
}
