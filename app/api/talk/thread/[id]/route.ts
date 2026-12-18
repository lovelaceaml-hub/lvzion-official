import {reply} from '../../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../../lib/gospel-planning/server';
import {isUuid,talkFailure} from '../../../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** One message and its replies (one level deep), with the member's thread read position and whether they follow it. */
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!isUuid(id))return reply({error:'Choose a valid message.'},400);
 if([...new URL(request.url).searchParams.keys()].length)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_thread',{p_message:id});
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
