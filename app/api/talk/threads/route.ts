import {reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {talkFailure} from '../../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** The threads the member follows across their spaces, newest reply first (at most 50), and how many have new replies. */
export async function GET(request:Request){
 if(new URL(request.url).search)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_threads');
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
