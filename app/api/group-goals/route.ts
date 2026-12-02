import {reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/gospel-planning/server';
import {commandFailure} from '../../../lib/group-goals/contract';
export const dynamic='force-dynamic';

export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 const params=new URL(request.url).searchParams;
 if([...params.keys()].some(k=>k!=='group')||params.getAll('group').length>1)return reply({error:'Unexpected query parameters.'},400);
 // Optional: a group the member leads by appointment. The database decides whether it may be opened.
 const group=params.get('group');
 if(group!==null&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(group))return reply({error:'Choose a valid group.'},400);
 // Resolve the group once: the second read uses the group the first one chose.
 const goals=await client.rpc('group_goals_workspace',{p_group:group});
 const chosen=(goals.data as {me?:{groupId?:string|null}}|null)?.me?.groupId??null;
 const hub=goals.error?{data:null,error:null}:await client.rpc('group_hub_workspace',{p_group:chosen});
 const error=goals.error??hub.error;
 if(error){
  const failure=commandFailure(error);
  return reply(failure.status===403?{code:'FORBIDDEN',error:'Our Group is not available for this account or group.'}:failure,failure.status);
 }
 return reply({...(goals.data as object),hub:hub.data});
}
