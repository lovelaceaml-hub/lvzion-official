import {reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {talkFailure} from '../../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** The member's own saved messages: due reminders first, then upcoming reminders, then the rest. */
export async function GET(request:Request){
 if(new URL(request.url).search)return reply({error:'Unexpected query parameters.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_saved_list');
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
