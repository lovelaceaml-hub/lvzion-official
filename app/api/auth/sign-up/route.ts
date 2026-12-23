import {after} from 'next/server';
import {verifyHuman} from '../../../../lib/server/bot-protection';
import {body,reply} from '../../../../lib/server/http';
import {BusyError,consumeLoginLimit} from '../../../../lib/server/login';
import {mailConfigured} from '../../../../lib/server/mail';
import {MAIL_TROUBLE,mailTrouble,MailDownError,sendPasswordLink,sendSignupLink} from '../../../../lib/server/access-link';
import {allowedSignupEmail,parseSignup,signupMessage,signupSettings} from '../../../../lib/signup';
/**
 * First time here: one form for everyone. The email decides what happens, and only its owner finds out:
 * an address with a login gets a link to choose a password, any other gets a link that starts a new profile.
 * The answer on screen is the same, also while email is in trouble, and no password is ever set before the link is opened.
 */
export async function POST(request:Request){
 let c;try{c=signupSettings(process.env);if(!mailConfigured())throw new Error();}catch{return reply({error:'Member signup is not activated yet.'},503);}
 const started=Date.now();let trouble=false;
 try{
  await verifyHuman();
  const input=await body(request);if(input.website)return reply({message:signupMessage});
  let p:ReturnType<typeof parseSignup>;
  try{p=parseSignup(input);}catch{return reply({error:'Enter your first name, last name and email.'},400);}
  const admin=await consumeLoginLimit(request,p.email,'link');
  const readiness=await admin.rpc('self_service_signup_enabled');
  if(readiness.error||readiness.data!==true)return reply({error:'Account creation is temporarily unavailable. Please try again shortly.'},503);
  if(!allowedSignupEmail(p.email,process.env,c.local))throw new Error('Eligible email address required.');
  trouble=await mailTrouble(admin);
  let sending:Promise<void>;
  const known=await admin.rpc('resolve_login_identifier',{p_identifier:p.email});
  if(known.error)throw new Error('Lookup unavailable.');
  if(typeof known.data==='string')sending=sendPasswordLink(admin,known.data,true);
  else{
   const data:Record<string,string>={display_name:p.name,first_name:p.firstName,last_name:p.lastName};
   if(c.production||(c.local&&process.env.LVZ_LOCAL_SIGNUP_HOOK==='true')){
    const ticket=await admin.rpc('issue_signup_ticket',{p_email:p.email,p_mode:'signup'});
    if(ticket.error||typeof ticket.data!=='string')throw new Error('Signup unavailable.');
    data.lvz_signup_ticket=ticket.data;
   }
   sending=sendSignupLink(admin,p.email,data);
  }
  // In trouble already: answer beside the send, so a refusal takes no less time than a link that goes out.
  if(trouble){const quiet=sending.catch(()=>{/* Recorded by access-link. */});after(()=>quiet);}
  else await sending;
 }catch(e){
  if(e instanceof BusyError)return reply({error:e.message},429);
  if(e instanceof MailDownError)trouble=true;
  /* Never log signup inputs or Auth responses. */
 }
 await new Promise(r=>setTimeout(r,Math.max(0,700-(Date.now()-started))));
 return reply({message:trouble?MAIL_TROUBLE:signupMessage});
}
