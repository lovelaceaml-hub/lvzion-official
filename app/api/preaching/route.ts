import {reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/server/member-route';
import {commandFailure,weekKey} from '../../../lib/preaching/contract';
export const dynamic='force-dynamic';

export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 const params=new URL(request.url).searchParams;
 if([...params.keys()].some(k=>k!=='week'))return reply({error:'Unexpected query parameters.'},400);
 let week:string;
 try{week=weekKey(params.get('week')??'');}catch{return reply({error:'Choose a valid week.'},400);}
 const {data,error}=await client.rpc('preaching_workspace',{p_week:week});
 if(error){
  const failure=commandFailure(error);
  return reply(failure.status===403?{code:'FORBIDDEN',error:'Preaching is not available for this account.'}:failure,failure.status);
 }
 return reply(data);
}
