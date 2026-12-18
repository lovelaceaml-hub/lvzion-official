import {requireMember} from '../../../../lib/server/supabase';
import {body,reply} from '../../../../lib/server/http';
import {parseDrive,parseMatchCommand} from '../../../../lib/onboarding-drive';
export const dynamic='force-dynamic';
/** The onboarding match list and drive counts. Verifiers only; the database decides who that is. */
export async function GET(){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 const {data,error}=await client.rpc('onboarding_drive',{p_source:'worship-duty'});
 if(error)return reply({error:error.code==='42501'?'Only group leaders and the owner check the match list.':'The match list is unavailable.'},error.code==='42501'?403:503);
 try{return reply(parseDrive(data));}catch{return reply({error:'The match list is unavailable.'},503);}
}
export async function POST(request:Request){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 let command;try{command=parseMatchCommand(await body(request,65536));}catch(e){return reply({error:e instanceof Error?e.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc('onboarding_match_command',{p_command:command});
 if(error){
  const status=error.code==='42501'?403:error.code==='40001'?409:422;
  // Database messages for these commands are written for people (see the migration); anything else stays generic.
  const message=error.code==='42501'?'You are not allowed to make this change.':error.code==='22023'||error.code==='40001'?error.message:'The change could not be saved. Nothing was changed.';
  return reply({error:message},status);
 }
 return reply(data);
}
