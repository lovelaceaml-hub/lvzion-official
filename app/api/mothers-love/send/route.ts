import {body} from '../../../../lib/server/http';
import {answer,json,publicSend} from '../../../../lib/mothers-love/server';
import {ContractError,parseSend} from '../../../../lib/mothers-love/contract';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Public send without an account: same-origin JSON, strict fields, bot check, limits, then the database
// decides publish or hold (bad language only) and counts.
export async function POST(request:Request){
 try{
  let input;try{input=await body(request,16384);}catch{throw new ContractError('Please reload the page and try again.');}
  return json(await publicSend(request,parseSend(input,false)));
 }catch(e){return answer(e);}
}
