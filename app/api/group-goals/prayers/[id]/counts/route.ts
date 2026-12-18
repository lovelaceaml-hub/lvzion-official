import {body,reply} from '../../../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../../../lib/server/member-route';
import {commandFailure,ContractError} from '../../../../../../lib/group-goals/contract';
import {parsePrayerCountInput,readPersonalPrayerDay,readPrayerCounts} from '../../../../../../lib/group-goals/prayer';
import {isUuid} from '../../../../../../lib/talk/contract';

import {groupPrayersEnabled} from '../../../../../../lib/server/group-prayers';

export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};

export async function GET(request:Request,{params}:Context){
 if(!groupPrayersEnabled())return reply({code:'NOT_FOUND',error:'Prayer details are not available.'},404);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {id}=await params;
 if(!isUuid(id))return reply({code:'INVALID',error:'Choose a valid prayer.'},400);
 if(new URL(request.url).search)return reply({code:'INVALID',error:'Unexpected query parameters.'},400);
 const prayerId=id.toLowerCase();
 const {data,error}=await client.rpc('group_prayer_counts',{p_prayer:prayerId});
 if(error){const failure=commandFailure(error);return reply(failure,failure.status);}
 try{return reply(readPrayerCounts(data,prayerId));}
 catch{const failure=commandFailure(null);return reply(failure,failure.status);}
}

export async function POST(request:Request,{params}:Context){
 if(!groupPrayersEnabled())return reply({code:'NOT_FOUND',error:'Prayer details are not available.'},404);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {id}=await params;
 if(!isUuid(id))return reply({code:'INVALID',error:'Choose a valid prayer.'},400);
 if(new URL(request.url).search)return reply({code:'INVALID',error:'Unexpected query parameters.'},400);
 let input;
 try{input=parsePrayerCountInput(await body(request));}
 catch(error){return reply({code:'INVALID',error:error instanceof ContractError?error.message:'Invalid request.'},400);}
 // The RPC authorizes the caller and allows only a self-clear after access to the source has been lost.
 const {data,error}=await client.rpc('group_prayer_count_set',{p_prayer:id.toLowerCase(),p_date:input.date,
  p_count:input.count,p_expected_version:input.expectedVersion,p_request_id:input.requestId});
 if(error){const failure=commandFailure(error);return reply(failure,failure.status);}
 try{return reply(readPersonalPrayerDay(data));}
 catch{const failure=commandFailure(null);return reply(failure,failure.status);}
}
