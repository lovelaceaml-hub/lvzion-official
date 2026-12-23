import 'server-only';
import {randomBytes} from 'node:crypto';
import type {authAdminClient} from './supabase';
import {sendAccountEmail} from './mail';
import {confirmationLink} from './flow';

type Admin=ReturnType<typeof authAdminClient>;
/** Emails the link that leads to choosing a password. The email must belong to an account already. */
export async function sendPasswordLink(admin:Admin,email:string,first=false){
 const link=await admin.auth.admin.generateLink({type:'recovery',email});
 if(link.error||!link.data.properties?.hashed_token)throw new Error('Link unavailable.');
 const url=confirmationLink(link.data.properties.hashed_token,'recovery',undefined,first);
 await sendAccountEmail(email,first?'Your LV Zion sign-in link':'Choose a new LV Zion password',first?firstText(url)
  :`Open this link to choose a new password for lvz.app:\n${url}\n\nIt works once and on any phone or computer. Do not forward it. If you did not ask for this, ignore this email.`);
}
/**
 * Emails a link to an address with no member account yet. The account starts with a random password nobody knows,
 * so only the person who opens the email can choose the real one, whoever typed the address.
 */
export async function sendSignupLink(admin:Admin,email:string,data:Record<string,string>){
 const link=await admin.auth.admin.generateLink({type:'signup',email,password:randomBytes(32).toString('base64url'),options:{data}});
 // Confirmed before but never finished: the password link still works, and the profile is completed after it.
 if(link.error?.code==='email_exists')return sendPasswordLink(admin,email,true);
 if(link.error||!link.data.properties?.hashed_token)throw new Error('Link unavailable.');
 await sendAccountEmail(email,'Your LV Zion sign-in link',firstText(confirmationLink(link.data.properties.hashed_token,'signup',undefined,true)));
}
function firstText(url:string){
 return `Open this link to choose your password for lvz.app:\n${url}\n\nIt works once and on any phone or computer. Do not forward it. If you did not ask for this, ignore this email.`;
}
