import {reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/gospel-planning/server';
import {commandFailure} from '../../../lib/announcements/contract';
export const dynamic='force-dynamic';

export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 if([...new URL(request.url).searchParams.keys()].length)return reply({error:'Unexpected query parameters.'},400);
 const {data,error}=await client.rpc('announcements_workspace');
 if(error){const failure=commandFailure(error);return reply(failure.status===403?{code:'FORBIDDEN',error:'Announcements are not available for this account.'}:failure,failure.status);}
 return reply(data);
}
