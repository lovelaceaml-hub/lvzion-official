import {memberClient} from '../../../../lib/server/supabase';
import {answer,json} from '../../../../lib/mothers-love/server';
export const dynamic='force-dynamic';
// The sheep's count (ml-s03): how many recognitions wait in review, for reviewers only. Everyone else gets null.
export async function GET(){
 const client=await memberClient();
 if(!client)return json({waiting:null});
 try{
  const {data,error}=await client.rpc('ml_waiting');
  if(error)throw error;
  const count=data&&typeof data==='object'&&typeof (data as {count?:unknown}).count==='number'?(data as {count:number}).count:null;
  return json({waiting:count});
 }catch(e){return answer(e);}
}
