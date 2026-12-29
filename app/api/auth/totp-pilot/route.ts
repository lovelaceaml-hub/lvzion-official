import {body,reply} from '../../../../lib/server/http';
import {settings} from '../../../../lib/server/config';
import {requireMember} from '../../../../lib/server/supabase';
import {parseTotpPilotInput,totpPilotActor,totpPilotEnabled} from '../../../../lib/totp-pilot';
export const runtime='nodejs';
const unavailable=()=>reply({error:'Authenticator pilot unavailable.'},404);
const busy=()=>reply({error:'Authenticator setup could not be completed. Try again later.'},503);

export async function POST(request:Request){
 try{
  const context=settings();
  if(!totpPilotEnabled(process.env,context))return unavailable();
  let input;
  try{input=parseTotpPilotInput(await body(request));}catch{return reply({error:'Use the authenticator pilot form.'},400);}
  const client=await requireMember();
  const user=await client.auth.getUser();
  const id=user.data.user?.id;
  if(user.error||!id||id!==process.env.LVZ_TOTP_PILOT_ACTOR?.trim())return unavailable();
  const workspace=await client.rpc('member_workspace');
  if(workspace.error||!totpPilotActor(id,workspace.data,process.env))return unavailable();
  const factors=await client.auth.mfa.listFactors();
  if(factors.error)return busy();
  if(input.op==='status'){
   const level=await client.auth.mfa.getAuthenticatorAssuranceLevel();
   if(level.error)return busy();
   return reply({level:level.data.currentLevel,factors:factors.data.totp.map(f=>({id:f.id}))});
  }
  if(input.op==='enroll'){
   // Never remove, replace, or enroll over an existing factor in this pilot.
   if(factors.data.all.some(f=>f.factor_type==='totp'))
    return reply({error:'An authenticator already exists or setup is unfinished. Do not remove it here.'},409);
   const factor=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'LV Zion pilot'});
   if(factor.error)return busy();
   return reply({id:factor.data.id,secret:factor.data.totp.secret});
  }
  if(input.op!=='verify')return unavailable();
  if(!factors.data.all.some(f=>f.id===input.factorId&&f.factor_type==='totp'))return unavailable();
  const check=await client.auth.mfa.challengeAndVerify({factorId:input.factorId,code:input.code});
  if(check.error)return reply({error:'The code could not be verified. Wait for a fresh code and try again.'},400);
  // @supabase/ssr saves the verified session in the existing HttpOnly cookies.
  return reply({verified:true});
 }catch{return unavailable();}
}
