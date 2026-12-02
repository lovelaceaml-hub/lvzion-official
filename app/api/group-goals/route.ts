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
 const {data,error}=await client.rpc('group_goals_workspace',{p_group:group});
 if(error){
  const failure=commandFailure(error);
  return reply(failure.status===403?{code:'FORBIDDEN',error:'Group Goals is not available for this account or group.'}:failure,failure.status);
 }
 return reply(data);
}
