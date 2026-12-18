import {body} from '../../../../lib/server/http';
import {memberClient} from '../../../../lib/server/supabase';
import {answer,json} from '../../../../lib/mothers-love/server';
import {ContractError,parseCommand} from '../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// Reviewer actions and settings. Every action carries the version the reviewer saw and a request id.
export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to review recognitions.'},401);
 try{
  let input;try{input=await body(request,16384);}catch{throw new ContractError('Please reload the page and try again.');}
  const {data,error}=await client.rpc('ml_command',{p:parseCommand(input)});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
