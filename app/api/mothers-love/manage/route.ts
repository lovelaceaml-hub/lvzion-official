import {memberClient} from '../../../../lib/server/supabase';
import {answer,json} from '../../../../lib/mothers-love/server';
import {parseManage} from '../../../../lib/mothers-love/contract';
export const dynamic='force-dynamic';
// Reviewers only (checked in the database): overview with the held inbox, list, detail, insights, report.
export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return json({code:'SIGN_IN',error:'Sign in to review recognitions.'},401);
 try{
  const q=parseManage(new URL(request.url).searchParams);
  const {data,error}=await client.rpc('ml_manage',{p:q});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
