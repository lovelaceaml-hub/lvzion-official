import {notFound} from 'next/navigation';
import {settings} from '../../../lib/server/config';
import {requireMember} from '../../../lib/server/supabase';
import {totpPilotActor,totpPilotEnabled} from '../../../lib/totp-pilot';
import Pilot from './pilot';
export const dynamic='force-dynamic';
export const metadata={title:'Authenticator pilot | LV Zion',robots:{index:false,follow:false}};
export default async function SecurityPilot(){
 let allowed=false;
 try{
  if(totpPilotEnabled(process.env,settings())){
   const client=await requireMember();
   const user=await client.auth.getUser();
   const id=user.data.user?.id;
   if(!user.error&&id&&id===process.env.LVZ_TOTP_PILOT_ACTOR?.trim()){
    const workspace=await client.rpc('member_workspace');
    allowed=!workspace.error&&totpPilotActor(id,workspace.data,process.env);
   }
  }
 }catch{/* A denied or unavailable account cannot reach the pilot UI. */}
 if(!allowed)notFound();
 return <Pilot/>;
}
