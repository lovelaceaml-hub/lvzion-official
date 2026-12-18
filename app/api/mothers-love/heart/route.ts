import {body} from '../../../../lib/server/http';
import {answer,json,publicLimits,visitorKey} from '../../../../lib/mothers-love/server';
import {ContractError,parseHeart} from '../../../../lib/mothers-love/contract';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Public heart: once per browser. Hearts never change the expression totals.
export async function POST(request:Request){
 try{
  let input;try{input=await body(request,1024);}catch{throw new ContractError('Please reload the page and try again.');}
  const h=parseHeart(input);const visitor=await visitorKey(true);
  const admin=await publicLimits(request,'heart',visitor!);
  const {data,error}=await admin.rpc('ml_heart_public',{p_id:h.id,p_visitor:visitor,p_liked:h.liked});
  if(error)throw error;
  return json(data);
 }catch(e){return answer(e);}
}
