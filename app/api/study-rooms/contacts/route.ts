import {reply} from '../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../lib/study-rooms/server';
export const dynamic='force-dynamic';

/** The member's own open contacts, id and name, for the optional link on a Contact booking. */
export async function GET(){
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('study_room_contacts');
 if(error)return reply({error:'Your contacts are not available right now.'},error.code==='42501'?403:503);
 return reply(data);
}
