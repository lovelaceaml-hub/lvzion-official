import {requireMember} from '../../../../lib/server/supabase';
import {reply} from '../../../../lib/server/http';
import {parseSignupMatches} from '../../../../lib/signup-matches';
export const dynamic='force-dynamic';
/** Suggested matches for new sign-ups. The database decides who may ask. Matching itself goes through ../duplicates. */
export async function GET(){
 let client;try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 const {data,error}=await client.rpc('signup_matches');
 if(error)return reply({error:'Suggested matches are unavailable.'},error.code==='42501'?403:503);
 try{return reply(parseSignupMatches(data));}catch{return reply({error:'Suggested matches are unavailable.'},503);}
}
