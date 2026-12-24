import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { settings } from './config';
import { saveSessionCookies, sessionCookieOptions } from '../session-refresh.ts';
import { recordingFetch } from '../failure-log.ts';
import { checkMember } from '../member-check.ts';
// Every server call to Supabase goes through this, so a refused or failed read leaves a line in the log.
const recorded={fetch:recordingFetch()};
export async function userClient() {
 const c=settings(); const jar=await cookies(); const options=sessionCookieOptions(c.secureCookies);
 return createServerClient(c.url,c.key,{
  global:recorded,
  cookieOptions:options,
  cookies:{getAll:()=>jar.getAll(),setAll:(items)=>saveSessionCookies(jar,items,options)}
 });
}
// Privileged identity/delivery operations only. Member administration always uses the caller session.
export function authAdminClient() {
 const c=settings();
 if (!c.secret || !c.rateSecret || c.rateSecret.length<32) throw new Error('Trusted authentication configuration required.');
 return createClient(c.url,c.secret,{global:recorded,auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
/** Signed-in member client, or null when the caller must sign in. Authority is checked in the database. */
export async function memberClient() {
 try {return await requireMember();} catch {return null;}
}
export async function requireMember() {
 return checkMember(await userClient());
}
