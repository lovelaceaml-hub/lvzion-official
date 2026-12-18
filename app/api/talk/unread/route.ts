import {reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/gospel-planning/server';
import {talkFailure} from '../../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** How many of the member's spaces have something new, for the header button. No message text. */
export async function GET(){
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_unread');
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
