import {body,reply} from '../../../lib/server/http';
import {memberClient} from '../../../lib/server/supabase';
import {settings} from '../../../lib/server/config';
import {calendarLinkEnabled} from '../../../lib/server/push';
import {calendarAddress} from '../../../lib/calendar/ics';
export const dynamic='force-dynamic';
const signIn=()=>reply({code:'SIGN_IN',error:'Sign in to see your calendar link.'},401);
const off=()=>reply({code:'disabled',error:'The calendar link is not turned on yet.'},503);
/** The member's own private calendar link (docs/notifications/PRIVACY.md section 3). */
function view(data:unknown){
 const d=(data??{}) as {token?:string|null;createdAt?:string|null;lastReadAt?:string|null};
 return reply({link:d.token?calendarAddress(settings().origin,d.token):null,createdAt:d.createdAt??null,lastReadAt:d.lastReadAt??null});
}
export async function GET(){
 if(!calendarLinkEnabled())return off();
 const client=await memberClient();
 if(!client)return signIn();
 const {data,error}=await client.rpc('calendar_link');
 if(error)return reply({error:'Your calendar link is unavailable right now.'},503);
 return view(data);
}
export async function POST(request:Request){
 if(!calendarLinkEnabled())return off();
 let op:unknown;
 try{const b=await body(request,256);op=b.op;if(Object.keys(b).length!==1)throw new Error();}catch{return reply({error:'That did not work. Please try again.'},400);}
 if(op!=='create'&&op!=='reset'&&op!=='remove')return reply({error:'That did not work. Please try again.'},400);
 const client=await memberClient();
 if(!client)return signIn();
 const {data,error}=await client.rpc('calendar_link_command',{p_command:{op}});
 if(error)return reply({error:'That did not work. Please try again.'},error.code==='42501'?403:503);
 return view(data);
}
