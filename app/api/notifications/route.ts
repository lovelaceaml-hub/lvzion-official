import {body,reply} from '../../../lib/server/http';
import {memberClient} from '../../../lib/server/supabase';
import {pushKeys} from '../../../lib/server/push';
import {failure,parseCommand} from '../../../lib/notifications/contract';
export const dynamic='force-dynamic';
const signIn=()=>reply({code:'SIGN_IN',error:'Sign in to change your notifications.'},401);
/** The member's own notification settings and phones (docs/notifications/PRIVACY.md). */
async function state(client:NonNullable<Awaited<ReturnType<typeof memberClient>>>){
 const {data,error}=await client.rpc('notification_settings');
 if(error){const f=failure(error);return reply({error:f.error},f.status);}
 const keys=pushKeys();
 return reply({...(data as object),push:{available:Boolean(keys),publicKey:keys?.publicKey??null}});
}
export async function GET(){
 const client=await memberClient();
 if(!client)return signIn();
 return state(client);
}
export async function POST(request:Request){
 let command:Record<string,unknown>;
 try{command=parseCommand(await body(request,4096));}catch{return reply({error:'That could not be saved. Please try again.'},400);}
 const client=await memberClient();
 if(!client)return signIn();
 // Registering a phone or sending a test needs the sender switched on; settings and turning off always work.
 if((command.op==='subscribe'||command.op==='test')&&!pushKeys())return reply({error:'Phone notifications are not turned on yet.'},503);
 const {error}=await client.rpc('notification_command',{p_command:command});
 if(error){const f=failure(error);return reply({error:f.error},f.status);}
 return state(client);
}
