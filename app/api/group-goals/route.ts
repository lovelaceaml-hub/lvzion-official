import {reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/server/member-route';
import {commandFailure} from '../../../lib/group-goals/contract';
import {groupPrayersEnabled} from '../../../lib/server/group-prayers';
export const dynamic='force-dynamic';

export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 const params=new URL(request.url).searchParams;
 if([...params.keys()].some(k=>k!=='group')||params.getAll('group').length>1)return reply({error:'Unexpected query parameters.'},400);
 // Optional: a group the member leads by appointment. The database decides whether it may be opened.
 const group=params.get('group');
 if(group!==null&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(group))return reply({error:'Choose a valid group.'},400);
 // Both halves load side by side (one app plan og-f30). With no group named, the two reads may pick different default
 // groups for an unplaced member who leads several (their orders differ), so the hub is read again for the goals'
 // group when they disagree; the hub half is shown only for the group the goals half chose.
 const [goals,first]=await Promise.all([client.rpc('group_goals_workspace',{p_group:group}),client.rpc('group_hub_workspace',{p_group:group})]);
 if(goals.error){
  const failure=commandFailure(goals.error);
  return reply(failure.status===403?{code:'FORBIDDEN',error:'Our Group is not available for this account or group.'}:failure,failure.status);
 }
 const chosen=(goals.data as {me?:{groupId?:string|null}}|null)?.me?.groupId??null;
 let hub=first;
 if(!group&&chosen&&!first.error&&(first.data as {groupId?:string|null}|null)?.groupId!==chosen)hub=await client.rpc('group_hub_workspace',{p_group:chosen});
 const hubData=hub.data as {groupId?:string|null}|null;
 const agrees=!hub.error&&hubData!==null&&(hubData.groupId??null)===chosen;
 return reply({...(goals.data as object),prayersEnabled:groupPrayersEnabled(),hub:agrees?hubData:null,
  hubError:agrees?null:hub.error?commandFailure(hub.error).error:'Students, care and the calendar did not load. Refresh to try again.'});
}
