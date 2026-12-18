import PublicSend from '../../../../components/mothers-love/public-send';
import {memberClient} from '../../../../lib/server/supabase';
export const dynamic='force-dynamic';
export const metadata={title:'Send a recognition'};
// A signed-in member who opens the public link is named automatically (Anthony's choice ml-d01 c).
export default async function Page(){
 let memberName:string|undefined;
 try{
  const client=await memberClient();
  if(client){const {data}=await client.rpc('ml_feed_member',{p_before_at:null,p_before_id:null});const me=(data as {me?:{name?:unknown}}|null)?.me;if(typeof me?.name==='string'&&me.name)memberName=me.name;}
 }catch{/* visitor */}
 return <PublicSend memberName={memberName}/>;
}
