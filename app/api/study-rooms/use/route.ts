import {reply} from '../../../../lib/server/http';
import {USE_WEEKS} from '../../../../lib/study-rooms/use';
import {MANAGER_REQUIRED,memberClient,signInRequired} from '../../../../lib/study-rooms/server';
export const dynamic='force-dynamic';

/** Room use for room managers: counts and hours, never who booked. */
export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 const weeks=Number(new URL(request.url).searchParams.get('weeks'));
 if(!USE_WEEKS.some(w=>w===weeks))return reply({error:'Choose 4, 8 or 12 weeks.'},400);
 const {data,error}=await client.rpc('study_room_use',{p_weeks:weeks});
 if(error)return reply({error:error.code==='42501'?MANAGER_REQUIRED:'Room use is not available right now.'},error.code==='42501'?403:503);
 return reply(data);
}
