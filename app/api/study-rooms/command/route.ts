import {body,reply} from '../../../../lib/server/http';
import {NEEDS_GROUP,NEEDS_GROUP_TEXT,NOT_READY,STARTS_LATER,parseBookingCommand} from '../../../../lib/study-rooms/domain';
import {memberClient,signInRequired} from '../../../../lib/study-rooms/server';
export const dynamic='force-dynamic';

type Refusal={code:string;error:string;status:number};
/** Says what actually happened, so the screen never blames a clash for something else. */
function refusal(code:string|undefined,message:string,action:string):Refusal{
 const priority=action==='takeover'||action==='takeover_preview';
 if(code==='40001')return priority
  ?{code:'STALE_PLAN',status:409,error:'The schedule changed while you were reviewing. Review the priority booking again.'}
  :{code:'STALE_VERSION',status:409,error:'This reservation changed on another screen. Close the form and reopen the refreshed reservation.'};
 if(code==='42501'){
  if(message==='Reservations are paused')return{code:'PAUSED',status:409,error:'Reservations are paused. Cancel and End early still work.'};
  if(message===NEEDS_GROUP)return{code:'NEEDS_GROUP',status:403,error:NEEDS_GROUP_TEXT};
  if(message==='Priority booking is not turned on')return{code:'PRIORITY_OFF',status:409,error:'Priority booking is not turned on.'};
  if(message==='Reservation manager required')return{code:'FORBIDDEN',status:403,error:'Only a room manager can do that.'};
  return{code:'FORBIDDEN',status:403,error:'Reservation access required.'};
 }
 if(code==='22023'){
  if(message===STARTS_LATER)return{code:'NOT_OPEN_YET',status:409,error:'Booking here has not started for that day. Choose a later day, or keep using the current booking page for that day.'};
  if(message===NOT_READY)return{code:'NOT_READY',status:409,error:'Booking here has not opened yet. It opens once the switch dates are set.'};
  if(message==='Service time unavailable')return{code:'SERVICE_TIME',status:409,error:'That time is a service time. Choose another time.'};
  if(message==='Choose one of your own contacts')return{code:'NOT_YOUR_CONTACT',status:409,error:'That contact is not one of yours any more. Choose another, or type a name.'};
  if(message==='Only Contact and New Member bookings can take a time')return{code:'PRIORITY_PURPOSE',status:409,error:'Only Contact and New Member bookings can take a time that is already booked.'};
  if(message==='Only another member\'s booking can be released')return{code:'NOT_RELEASABLE',status:409,error:'Only another member’s booking can be released. Cancel your own booking instead.'};
  if(message==='No remaining complete slot to release')return{code:'NOTHING_LEFT',status:409,error:'This booking ends within the half-hour, so there is nothing left to release.'};
  return{code:'INVALID',status:400,error:'That change could not be saved. Refresh and try again.'};
 }
 if(code==='23505'){
  if(priority)return{code:'NO_PRIORITY',status:409,error:'Every booking at that time ranks the same or higher, or is a hold. Choose another time.'};
  return{code:'UNAVAILABLE',status:409,error:'That time was just taken or is no longer open. Go back and choose another time.'};
 }
 return{code:'UNAVAILABLE',status:503,error:'Reservations are not available right now. Please try again.'};
}

export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 let command;
 try{command=parseBookingCommand(await body(request));}catch(e){return reply({error:e instanceof Error?e.message:'Invalid reservation request.'},400);}
 const {data,error}=await client.rpc('study_room_command',{p_command:command});
 if(error){const r=refusal(error.code,error.message,command.action);return reply({code:r.code,error:r.error},r.status);}
 return reply(data);
}
