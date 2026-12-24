import {requireMember} from '../../../../lib/server/supabase';
import {reply} from '../../../../lib/server/http';
import {settings} from '../../../../lib/server/config';
import {parseNotSignedIn} from '../../../../lib/not-signed-in';
export const dynamic='force-dynamic';
/** Which of the members this leader manages have not signed in yet: ids only. The database decides who may ask and what they see. */
export async function GET(){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 const {data,error}=await client.rpc('members_not_signed_in');
 if(error)return reply({error:'The sign-in list is unavailable.'},error.code==='42501'?403:503);
 try{return reply(parseNotSignedIn({memberIds:data,link:settings().origin+'/sign-up'}));}catch{return reply({error:'The sign-in list is unavailable.'},503);}
}
