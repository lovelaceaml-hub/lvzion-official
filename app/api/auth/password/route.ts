import {cookies} from 'next/headers';
import {body,reply} from '../../../../lib/server/http';
import {userClient} from '../../../../lib/server/supabase';
import {crowded} from '../../../../lib/server/login';
import {validFlow} from '../../../../lib/server/flow';
import {completeEnrollment} from '../../../../lib/server/enrollment';
export async function POST(request:Request){try{
 const input=await body(request);if(typeof input.password!=='string'||input.password.length<6||input.password.length>128||input.confirm!==input.password)throw new Error('Invalid password.');
 const client=await userClient();const user=await client.auth.getUser();const claims=await client.auth.getClaims();const jar=await cookies();
 if(user.error||!user.data.user||claims.error||typeof claims.data?.claims.session_id!=='string'||!validFlow(jar.get('lvz-recovery')?.value,user.data.user.id,claims.data.claims.session_id,'recovery'))return reply({error:'This link was already used or is too old. Ask for a new one.'},401);
 const updated=await client.auth.updateUser({password:input.password});const busy=crowded(updated.error);if(busy)return reply({error:busy.message},429);
 if(updated.error)return reply({error:'Choose a stronger password.'},400);
 jar.delete('lvz-recovery');
 // Everyone else signed in to this account is signed out. The person holding the emailed link stays in.
 const others=await client.auth.signOut({scope:'others'});
 if(others.error){await client.auth.signOut({scope:'global'});return reply({ok:true,next:'/sign-in'});}
 let member=await client.rpc('my_membership_id');
 if(!member.error&&!member.data){try{await completeEnrollment(client);member=await client.rpc('my_membership_id');}catch{/* Membership remains unavailable. */}}
 if(member.error||!member.data){await client.auth.signOut({scope:'local'});return reply({ok:true,next:'/sign-in'});}
 return reply({ok:true,next:'/members'});
 }catch{return reply({error:'Enter the same password twice, 6 to 128 characters.'},400);}}
