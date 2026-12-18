import {NextResponse} from 'next/server';
import {authAdminClient} from '../../../../lib/server/supabase';
import {toRoomsFeed} from '../../../../lib/study-rooms/feed';
export const runtime='nodejs';
export const dynamic='force-dynamic';

// Public, read-only: room bookings for today and the next three days as room and time, for the iPhone widget.
// Never who booked or why. One read a minute is shared through the CDN.
export async function GET(){
 try{
  const {data,error}=await authAdminClient().rpc('study_rooms_feed');
  if(error)throw error;
  return NextResponse.json(toRoomsFeed(data),{headers:{'Cache-Control':'public, max-age=60, s-maxage=60','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*'}});
 }catch{
  return NextResponse.json({error:'Room bookings are unavailable right now.'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
}
