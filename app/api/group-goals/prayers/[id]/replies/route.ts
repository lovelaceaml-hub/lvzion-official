import {body,reply} from '../../../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../../../lib/server/member-route';
import {ContractError} from '../../../../../../lib/group-goals/contract';
import {parsePrayerReplyInput,readPrayerReplyReceipt,readPrayerThread} from '../../../../../../lib/group-goals/prayer';
import {isUuid,talkFailure} from '../../../../../../lib/talk/contract';

import {groupPrayersEnabled} from '../../../../../../lib/server/group-prayers';

export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};

export async function GET(request:Request,{params}:Context){
 if(!groupPrayersEnabled())return reply({code:'NOT_FOUND',error:'Prayer details are not available.'},404);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {id}=await params;
 if(!isUuid(id))return reply({code:'INVALID',error:'Choose a valid prayer.'},400);
 const query=new URL(request.url).searchParams;
 if([...query.keys()].some(key=>key!=='before')||query.getAll('before').length>1){
  return reply({code:'INVALID',error:'Unexpected query parameters.'},400);
 }
 const before=query.get('before');
 if(before!==null&&!isUuid(before))return reply({code:'INVALID',error:'Choose a valid reply.'},400);
 const prayerId=id.toLowerCase();
 const {data,error}=await client.rpc('talk_prayer_thread',{p_prayer:prayerId,p_before:before?.toLowerCase()??null});
 if(error){const failure=talkFailure(error);return reply(failure,failure.status);}
 try{return reply(readPrayerThread(data,prayerId));}
 catch{const failure=talkFailure(null);return reply(failure,failure.status);}
}

export async function POST(request:Request,{params}:Context){
 if(!groupPrayersEnabled())return reply({code:'NOT_FOUND',error:'Prayer details are not available.'},404);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {id}=await params;
 if(!isUuid(id))return reply({code:'INVALID',error:'Choose a valid prayer.'},400);
 if(new URL(request.url).search)return reply({code:'INVALID',error:'Unexpected query parameters.'},400);
 let input;
 try{input=parsePrayerReplyInput(await body(request));}
 catch(error){return reply({code:'INVALID',error:error instanceof ContractError?error.message:'Invalid request.'},400);}
 const {data,error}=await client.rpc('talk_prayer_command',{p_command:{...input,prayerId:id.toLowerCase()}});
 if(error){const failure=talkFailure(error);return reply(failure,failure.status);}
 try{return reply(readPrayerReplyReceipt(data));}
 catch{const failure=talkFailure(null);return reply(failure,failure.status);}
}
