import {memberClient} from '../../../../../lib/server/supabase';
import {answer,json} from '../../../../../lib/mothers-love/server';
import {parseTvCommand} from '../../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// TV settings: reviewers read them in Manage; a manager grant or the owner changes them (checked in the database).
export async function GET(){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to see the TV settings.'},401);
 try{const {data,error}=await client.rpc('ml_tv_settings');if(error)throw error;return json(data);}
 catch(e){return answer(e);}
}
export async function POST(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to change the TV settings.'},401);
 try{
  const command=parseTvCommand(await request.json().catch(()=>null));
  const {data,error}=await client.rpc('ml_tv_command',{p:command});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
