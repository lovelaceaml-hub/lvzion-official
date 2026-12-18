import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {reply} from '../../../../lib/server/http';
import {talkFailure} from '../../../../lib/talk/contract';
export const dynamic='force-dynamic';

export async function GET(request:Request){
 if(new URL(request.url).search)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_preferences');
 if(error){const failure=talkFailure(error);return reply(failure,failure.status);}
 return reply(data);
}
