import {authAdminClient} from '../../../../lib/server/supabase';
import {calendarLinkEnabled} from '../../../../lib/server/push';
import {calendarFeed,tokenFromPath} from '../../../../lib/calendar/ics';
import type {FeedItem} from '../../../../lib/calendar/ics';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const plain=(text:string,status:number)=>new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
/**
 * A member's private calendar link (docs/notifications/PRIVACY.md section 3). The code in the address is the only
 * key: unknown, reset or stopped links answer 404 the same way. The code is never logged.
 */
export async function GET(_request:Request,{params}:{params:Promise<{token:string}>}){
 if(!calendarLinkEnabled())return plain('Not found.',404);
 const token=tokenFromPath((await params).token);
 if(!token)return plain('Not found.',404);
 try{
  const {data,error}=await authAdminClient().rpc('calendar_feed',{p_token:token});
  if(error)return plain('Unavailable. Try again later.',503);
  if(!Array.isArray(data))return plain('Not found.',404);
  return new Response(calendarFeed(data as FeedItem[]),{status:200,headers:{
   'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="lv-zion.ics"',
   'Cache-Control':'private, max-age=900','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
 }catch{return plain('Unavailable. Try again later.',503);}
}
