import {body} from '../../../../../lib/server/http';
import {memberClient} from '../../../../../lib/server/supabase';
import {answer,json} from '../../../../../lib/mothers-love/server';
import {ContractError,parseHeart} from '../../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// One heart per member account, on any device.
export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to send a heart as a member.'},401);
 try{
  let input;try{input=await body(request,1024);}catch{throw new ContractError('Please reload the page and try again.');}
  const h=parseHeart(input);
  const {data,error}=await client.rpc('ml_heart_member',{p_id:h.id,p_liked:h.liked});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
