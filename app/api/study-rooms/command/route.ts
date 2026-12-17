import {body,reply} from '../../../../lib/server/http';
import {STARTS_LATER,parseBookingCommand} from '../../../../lib/study-rooms/domain';
import {memberClient,signInRequired} from '../../../../lib/study-rooms/server';
export const dynamic='force-dynamic';

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 try{command=parseBookingCommand(await body(request));}catch{return reply({error:'Invalid reservation request.'},400);}
 const {data,error}=await client.rpc('study_room_command',{p_command:command});
 if(error){
  const stale=error.code==='40001',denied=error.code==='42501',early=error.code==='22023'&&error.message===STARTS_LATER;
  return reply({
   code:stale?'STALE_VERSION':denied?'FORBIDDEN':early?'NOT_OPEN_YET':'UNAVAILABLE',
   error:stale?'This reservation changed on another screen. Close the form and reopen the refreshed reservation.':denied?'Reservation access required.':early?'Booking here has not started for that day. Choose a later day, or keep using the current booking page for that day.':'That time was just taken or is no longer open. Go back and choose another time.'
  },denied?403:409);
 }
 return reply(data);
}
