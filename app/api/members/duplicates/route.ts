import {requireMember} from '../../../../lib/server/supabase';
import {body,reply} from '../../../../lib/server/http';
import {parseMergeCommand,parseRosterCheck} from '../../../../lib/member-merge';
export const dynamic='force-dynamic';
/** The roster check and duplicate merge. Pastoral staff, member administrators and the owner; the database decides. */
export async function GET(){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 const {data,error}=await client.rpc('member_duplicates');
 if(error)return reply({error:error.code==='42501'?'Only pastoral staff, member administrators and the owner merge records.':'The roster check is unavailable.'},error.code==='42501'?403:503);
 try{return reply(parseRosterCheck(data));}catch{return reply({error:'The roster check is unavailable.'},503);}
}
export async function POST(request:Request){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 let command;try{command=parseMergeCommand(await body(request,4096));}catch(e){return reply({error:e instanceof Error?e.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc('member_merge_command',{p_command:command});
 if(error){
  // Database messages for these commands are written for people (see the migration); anything else stays generic.
  const message=error.code==='42501'?'You are not allowed to make this change.':error.code==='22023'?error.message:'The change could not be saved. Nothing was changed.';
  return reply({error:message},error.code==='42501'?403:422);
 }
 return reply(data);
}
