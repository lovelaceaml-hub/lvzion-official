import {body,reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {commandFailure,ContractError,parseCommand} from '../../../../lib/announcements/contract';
import {acknowledgmentRpcMissing} from '../../../../lib/announcements/workspace';
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 // Same-origin JSON only (body enforces origin, content type and size), then the strict parser.
 try{command=parseCommand(await body(request));}
 catch(e){return reply({code:'INVALID',error:e instanceof ContractError?e.message:'Invalid request.'},400);}
 if(command.op==='acknowledge'){
  const {data,error}=await client.rpc('announcements_acknowledge',{p_announcement_id:command.id});
  if(!error)return reply(data);
  if(acknowledgmentRpcMissing(error))return reply({code:'UNAVAILABLE',error:'Acknowledgments are unavailable. Refresh and try again.'},503);
  if(error.code==='P0002')return reply({code:'ANN_NOT_FOUND',error:'That announcement is no longer available for acknowledgment.'},404);
  if(error.code==='42501')return reply({code:'FORBIDDEN',error:'Announcements are not available for this account.'},403);
  const failure=commandFailure(error);
  return reply(failure,failure.status);
 }
 // A held public or TV notice is released by its own database function (manager only).
 const {data,error}=await client.rpc(command.op==='release'?'announcements_release':'announcements_command',{p_command:command});
 if(error){const failure=commandFailure(error);return reply(failure,failure.status);}
 return reply(data);
}
