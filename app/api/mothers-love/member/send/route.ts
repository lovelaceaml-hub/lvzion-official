import {body} from '../../../../../lib/server/http';
import {memberClient} from '../../../../../lib/server/supabase';
import {answer,json,payloadHash} from '../../../../../lib/mothers-love/server';
import {ContractError,parseSend} from '../../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// A signed-in member sends; the database names them with their member name and limits them.
export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to send as a member.'},401);
 try{
  let input;try{input=await body(request,16384);}catch{throw new ContractError('Please reload the page and try again.');}
  const s=parseSend(input,true);
  const {data,error}=await client.rpc('ml_send_member',{p:{recipient:s.recipient,message:s.message,expressionIds:s.expressionIds,requestKey:s.requestKey,payloadHash:payloadHash(s)}});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
