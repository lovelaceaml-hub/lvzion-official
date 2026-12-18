import {requireMember} from '../../../../lib/server/supabase';
import {reply} from '../../../../lib/server/http';
export const dynamic='force-dynamic';
const initials=(name:string)=>name.trim().split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase();
/** Return only the signed-in member's avatar initials, never directory/profile fields. */
export async function GET(){
 try{
  const client=await requireMember();
  // member_initials() reads one name. Until its migration is applied, fall back to the workspace read.
  const small=await client.rpc('member_initials');
  if(!small.error&&typeof small.data==='string'&&small.data)return reply({initials:small.data});
  const {data,error}=await client.rpc('member_workspace');
  if(error||typeof data?.self?.name!=='string')return reply({error:'Profile unavailable.'},503);
  return reply({initials:initials(data.self.name)});
 }catch{return reply({error:'Sign in to continue.'},401);}
}
