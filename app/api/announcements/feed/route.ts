import {NextResponse} from 'next/server';
import {authAdminClient} from '../../../../lib/server/supabase';
import {toFeed} from '../../../../lib/announcements/contract';
export const runtime='nodejs';
export const dynamic='force-dynamic';

// Public, read-only: current announcements a manager marked for phone widgets. No member or author detail.
// One read a minute is shared through the CDN.
export async function GET(){
 try{
  const {data,error}=await authAdminClient().rpc('public_announcements');
  if(error)throw error;
  return NextResponse.json(toFeed(data),{headers:{'Cache-Control':'public, max-age=60, s-maxage=60','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*'}});
 }catch{
  return NextResponse.json({error:'Announcements are unavailable right now.'},{status:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
}
