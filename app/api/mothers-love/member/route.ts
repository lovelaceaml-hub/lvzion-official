import {memberClient} from '../../../../lib/server/supabase';
import {answer,json} from '../../../../lib/mothers-love/server';
import {parseCursor,parseFeed} from '../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// Signed-in member: the feed with this member's own hearts, their name and what they may do.
export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to open Mother\'s Love.'},401);
 try{
  const c=parseCursor(new URL(request.url).searchParams);
  const {data,error}=await client.rpc('ml_feed_member',{p_before_at:c.beforeAt,p_before_id:c.beforeId});
  if(error)throw error;
  return json(parseFeed(data));
 }catch(e){return answer(e);}
}
