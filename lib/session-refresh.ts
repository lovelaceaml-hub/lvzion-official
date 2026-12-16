import {createServerClient} from '@supabase/ssr';
import type {NextRequest,NextResponse} from 'next/server';
import {resolveSettings} from './runtime-config.ts';

/** The only cookie options lvz.app uses for the Supabase session, in the proxy and in route handlers alike. */
export function sessionCookieOptions(secure:boolean){
 return {httpOnly:true,secure,sameSite:'lax' as const,path:'/'};
}

/** True when the request carries a Supabase session cookie (sb-<ref>-auth-token, possibly split into .0, .1 chunks). */
export function hasSessionCookie(names:readonly string[]){
 return names.some(name=>name.startsWith('sb-')&&/-auth-token(\.\d+)?$/.test(name));
}

type CookieJar={set:(name:string,value:string,options:Record<string,unknown>)=>unknown};
/** Route handlers save refreshed session cookies. Pages cannot while they render; there the proxy has already refreshed the session, so the write is skipped. */
export function saveSessionCookies(jar:CookieJar,items:readonly {name:string,value:string,options:Record<string,unknown>}[],options:ReturnType<typeof sessionCookieOptions>){
 for(const {name,value,options:given} of items){
  try{jar.set(name,value,{...given,...options});}catch{return;}
 }
}

type Create=typeof createServerClient;
type Env=Record<string,string|undefined>;
type Next=(init:{request:NextRequest})=>NextResponse;

const previewRoutes=['/experience-preview','/worship-duty-preview','/member-preview','/enrollment-preview','/roster-preview'];
/** Fictional preview routes; production sends them to sign-in. */
export function isPreviewRoute(pathname:string){
 return previewRoutes.some(route=>pathname===route||pathname.startsWith(route+'/'));
}

/**
 * Refreshes an expiring member session before the page renders, the standard @supabase/ssr proxy step.
 * Pages cannot save cookies while they render, so without this a refreshed session is lost and the member is
 * signed out. The refreshed cookies go to the page (request) and to the browser (response). Visitors without a
 * session cookie, and deployments without an activated member system, pass straight through.
 */
export async function refreshSession(request:NextRequest,next:Next,env:Env=process.env,create:Create=createServerClient):Promise<NextResponse>{
 let response=next({request});
 if(!hasSessionCookie(request.cookies.getAll().map(c=>c.name)))return response;
 let settings:ReturnType<typeof resolveSettings>;
 try{settings=resolveSettings(env);}catch{return response;}
 const options=sessionCookieOptions(settings.secureCookies);
 const client=create(settings.url,settings.key,{
  cookieOptions:options,
  cookies:{
   getAll:()=>request.cookies.getAll(),
   setAll:(items,headers)=>{
    for(const {name,value} of items)request.cookies.set(name,value);
    response=next({request});
    for(const {name,value,options:given} of items)response.cookies.set(name,value,{...given,...options});
    // Responses that carry a session cookie must never be stored by a shared cache.
    for(const [key,value] of Object.entries(headers??{}))response.headers.set(key,value);
   }
  }
 });
 try{await client.auth.getClaims();}catch{/* An unreachable Auth server must not block the page; the page checks the session itself. */}
 return response;
}
