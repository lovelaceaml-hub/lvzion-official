import 'server-only';
import {randomBytes} from 'node:crypto';
import type {authAdminClient} from './supabase';
import {sendAccountEmail} from './mail';
import {confirmationLink} from './flow';

/** The mail service refused the email, or the day's share for new addresses is used up. */
export class MailDownError extends Error{}
/** Shown to everyone while email is in trouble, on file or not, so it says nothing about an address. */
export const MAIL_TROUBLE='Email is having trouble right now. If no link arrives, try again tomorrow.';
/** Whether the mail service refused an email in the last hour or new addresses used up their share of the day. */
export async function mailTrouble(admin:Admin){return (await admin.rpc('mail_refused')).data===true;}
async function deliver(admin:Admin,to:string,subject:string,text:string){
 try{await sendAccountEmail(to,subject,text);}
 catch{
  console.error('A sign-in email was refused by the mail service.');
  await admin.rpc('mail_refused',{p_note:true}).then(()=>{},()=>{});
  throw new MailDownError();
 }
}
type Admin=ReturnType<typeof authAdminClient>;
/** Emails the link that leads to choosing a password. The email must belong to an account already. */
export async function sendPasswordLink(admin:Admin,email:string,first=false){
 const link=await admin.auth.admin.generateLink({type:'recovery',email});
 if(link.error||!link.data.properties?.hashed_token)throw new Error('Link unavailable.');
 const url=confirmationLink(link.data.properties.hashed_token,'recovery',undefined,first);
 await deliver(admin,email,first?'Your LV Zion sign-in link':'Choose a new LV Zion password',first?firstText(url)
  :`Open this link to choose a new password for lvz.app:\n${url}\n\nIt works once and on any phone or computer. Do not forward it. If you did not ask for this, ignore this email.`);
}
/**
 * Emails a link to an address with no member account yet. The account starts with a random password nobody knows,
 * so only the person who opens the email can choose the real one, whoever typed the address.
 */
export async function sendSignupLink(admin:Admin,email:string,data:Record<string,string>){
 // Made-up addresses must not use up the day's emails.
 const room=await admin.rpc('consume_new_link');
 if(room.error||room.data!==true){console.error('The daily limit for new sign-in emails is reached.');await admin.rpc('mail_refused',{p_note:true});throw new MailDownError();}
 const link=await admin.auth.admin.generateLink({type:'signup',email,password:randomBytes(32).toString('base64url'),options:{data}});
 // Confirmed before but never finished: the password link still works, and the profile is completed after it.
 if(link.error?.code==='email_exists')return sendPasswordLink(admin,email,true);
 if(link.error||!link.data.properties?.hashed_token)throw new Error('Link unavailable.');
 await deliver(admin,email,'Your LV Zion sign-in link',firstText(confirmationLink(link.data.properties.hashed_token,'signup',undefined,true)));
}
function firstText(url:string){
 return `Open this link to choose your password for lvz.app:\n${url}\n\nIt works once and on any phone or computer. Do not forward it. If you did not ask for this, ignore this email.`;
}
