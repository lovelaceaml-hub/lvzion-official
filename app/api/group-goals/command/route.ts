import {body,reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {commandFailure,ContractError,isHubOp,parseCommand,parseHubCommand} from '../../../../lib/group-goals/contract';
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 // Same-origin JSON only (body enforces origin, content type and size), then the strict parser.
 let hub=false;
 try{const input=await body(request);hub=isHubOp(input.op);command=hub?parseHubCommand(input):parseCommand(input);}
 catch(e){return reply({code:'INVALID',error:e instanceof ContractError?e.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc(hub?'group_hub_command':'group_goals_command',{p_command:command});
 if(error){const failure=commandFailure(error);return reply(failure,failure.status);}
 return reply(data);
}
