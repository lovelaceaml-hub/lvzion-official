import {verifyHuman} from '../../../../lib/server/bot-protection';
import {normalizeIdentifier} from '../../../../lib/contracts';
import {body,reply} from '../../../../lib/server/http';
import {BusyError,consumeLoginLimit} from '../../../../lib/server/login';
import {mailConfigured} from '../../../../lib/server/mail';
import {sendPasswordLink} from '../../../../lib/server/access-link';
export async function POST(request:Request){
 const started=Date.now();
 try{
  await verifyHuman();
  const input=await body(request);const identifier=normalizeIdentifier(input.identifier);
  const admin=await consumeLoginLimit(request,identifier,'link');
  const resolved=await admin.rpc('resolve_login_identifier',{p_identifier:identifier});
  if(!resolved.error&&typeof resolved.data==='string'&&mailConfigured())await sendPasswordLink(admin,resolved.data);
 }catch(e){
  if(e instanceof BusyError)return reply({error:e.message},429);
  /* Never log credentials, tokens, email addresses, or request bodies. */
 }
 await new Promise(r=>setTimeout(r,Math.max(0,700-(Date.now()-started))));
 return reply({message:'If that login exists, a link is on its way. Open it on any phone or computer to choose a new password.'});
}
