import {body,reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {ContractError,parseTalkCommand,talkFailure} from '../../../../lib/talk/contract';
import {talkUploadUrl} from '../../../../lib/server/talk';
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 // Same-origin JSON only (body enforces origin, content type and size), then the strict parser.
 try{command=parseTalkCommand(await body(request,12288));}
 catch(e){return reply({code:'INVALID',error:e instanceof ContractError?e.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc('talk_command',{p_command:command});
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 if(command.op==='file.start'){
  // The database has checked the space, type, size and daily limit; the upload link is good for one file only.
  const object=(data as {object?:unknown}|null)?.object;
  const uploadUrl=typeof object==='string'?await talkUploadUrl(object):null;
  if(!uploadUrl)return reply({code:'UNAVAILABLE',error:'Pictures and files cannot be added right now.'},503);
  return reply({ok:true,id:(data as {id:string}).id,uploadUrl});
 }
 return reply(data);
}
