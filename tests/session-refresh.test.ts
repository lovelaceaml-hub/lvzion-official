import test from'node:test';
import assert from'node:assert/strict';
import{readFileSync}from'node:fs';
import{NextRequest,NextResponse}from'next/server.js';
import{hasSessionCookie,isPreviewRoute,refreshSession as refresh,saveSessionCookies,sessionCookieOptions}from'../lib/session-refresh.ts';
const refreshSession=(req:any,e:any,create:any)=>refresh(req,init=>NextResponse.next(init),e,create);

// Fictional isolated settings only; no network call is made (the Supabase client is replaced).
const env={LVZ_MEMBER_SYSTEM_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fictional',LVZ_APP_ORIGIN:'https://preview.example.invalid',LVZ_SUPABASE_EXPECTED_REF:'abcdefghijklmnopqrst',LVZ_DATABASE_ENV:'isolated'};
const cookieName='sb-abcdefghijklmnopqrst-auth-token';
const request=(cookie?:string)=>new NextRequest('https://preview.example.invalid/members',{headers:cookie?{cookie}:{}});
type Captured={options?:any,calls:number};
function fakeClient(captured:Captured,refreshTo?:string){
 return ((_url:string,_key:string,options:any)=>{
  captured.options=options;
  return {auth:{getClaims:async()=>{
   captured.calls++;
   if(refreshTo)await options.cookies.setAll([{name:cookieName,value:refreshTo,options:{maxAge:400*24*60*60,httpOnly:false,secure:false,sameSite:'none',path:'/elsewhere'}}],{'Cache-Control':'private, no-cache, no-store, must-revalidate, max-age=0',Expires:'0',Pragma:'no-cache'});
   return {data:null,error:null};
  }}};
 }) as any;
}

test('session cookie detection matches Supabase auth cookies and their chunks only',()=>{
 assert.equal(hasSessionCookie([cookieName]),true);
 assert.equal(hasSessionCookie([cookieName+'.0',cookieName+'.1']),true);
 assert.equal(hasSessionCookie(['lvz-invitation','theme','sb-ref-auth-token-code-verifier']),false);
 assert.equal(hasSessionCookie([]),false);
});

test('visitors without a session pass straight through with no Supabase call',async()=>{
 const captured:Captured={calls:0};
 const response=await refreshSession(request('theme=dark'),env,fakeClient(captured,'new'));
 assert.equal(captured.calls,0);
 assert.equal(response.headers.get('x-middleware-next'),'1');
 assert.equal(response.cookies.getAll().length,0);
});

test('an unactivated member system is left alone',async()=>{
 const captured:Captured={calls:0};
 const response=await refreshSession(request(`${cookieName}=old`),{},fakeClient(captured,'new'));
 assert.equal(captured.calls,0);
 assert.equal(response.cookies.getAll().length,0);
});

test('a refreshed session reaches both the page and the browser with lvz.app cookie options and no-store',async()=>{
 const captured:Captured={calls:0};
 const response=await refreshSession(request(`${cookieName}=old; theme=dark`),env,fakeClient(captured,'fresh-token'));
 assert.equal(captured.calls,1);
 assert.deepEqual(captured.options.cookieOptions,sessionCookieOptions(true));
 const saved=response.cookies.get(cookieName);
 assert.equal(saved?.value,'fresh-token');
 // Our options win over anything the library passes.
 assert.equal(saved?.httpOnly,true);assert.equal(saved?.secure,true);assert.equal(saved?.sameSite,'lax');assert.equal(saved?.path,'/');
 // The page sees the new token through the overridden request cookies.
 assert.match(response.headers.get('x-middleware-override-headers')??'',/cookie/);
 assert.match(response.headers.get('x-middleware-request-cookie')??'',/fresh-token/);
 assert.match(response.headers.get('x-middleware-request-cookie')??'',/theme=dark/);
 // Never cache a response that carries a session cookie.
 assert.match(response.headers.get('cache-control')??'',/no-store/);
});

test('refreshing a session preserves each exact Work Mission team on the page request',async()=>{
 for(const team of ['brothers','sisters']){
  const url='https://preview.example.invalid/modules/work-mission-prayer?team='+team;
  const req=new NextRequest(url,{headers:{cookie:`${cookieName}=old`}});
  const seen:string[]=[];
  const response=await refresh(req,({request})=>{seen.push(request.nextUrl.href);return NextResponse.next({request});},
   env,fakeClient({calls:0},'fresh-token'));
  assert.deepEqual(seen,[url,url]);
  assert.equal(response.cookies.get(cookieName)?.value,'fresh-token');
  assert.match(response.headers.get('cache-control')??'',/no-store/);
 }
});

test('an unchanged session sets no cookie and no cache header',async()=>{
 const captured:Captured={calls:0};
 const response=await refreshSession(request(`${cookieName}=still-valid`),env,fakeClient(captured));
 assert.equal(captured.calls,1);
 assert.equal(response.cookies.getAll().length,0);
 assert.equal(response.headers.get('cache-control'),null);
});

test('an unreachable Auth server does not block the page',async()=>{
 const failing=((()=>({auth:{getClaims:async()=>{throw new Error('network');}}})) as any);
 const response=await refreshSession(request(`${cookieName}=old`),env,failing);
 assert.equal(response.headers.get('x-middleware-next'),'1');
});

test('server components cannot write cookies: the write is skipped instead of crashing the page',()=>{
 const renderJar={set:()=>{throw new Error('Cookies can only be modified in a Server Action or Route Handler.');}};
 assert.doesNotThrow(()=>saveSessionCookies(renderJar,[{name:cookieName,value:'x',options:{}}],sessionCookieOptions(true)));
 const written:any[]=[];
 saveSessionCookies({set:(...args:any[])=>written.push(args)},[{name:cookieName,value:'x',options:{maxAge:10,sameSite:'none'}}],sessionCookieOptions(false));
 assert.deepEqual(written,[[cookieName,'x',{maxAge:10,httpOnly:true,secure:false,sameSite:'lax',path:'/'}]]);
});

test('proxy keeps the fictional preview routes and skips static files',()=>{
 for(const p of ['/member-preview','/roster-preview/x','/worship-duty-preview','/experience-preview','/enrollment-preview'])assert.equal(isPreviewRoute(p),true,p);
 for(const p of ['/members','/member-previews','/sign-in'])assert.equal(isPreviewRoute(p),false,p);
 const source=readFileSync('proxy.ts','utf8');const literal=/matcher:\['(.+)'\]/.exec(source)?.[1].replaceAll('\\\\','\\');assert(literal);
 const matcher=new RegExp('^'+literal.replace('/(','(?:/')+'$');
 for(const p of ['/members','/api/assistant/chats','/sign-in','/concert/rsvp','/'])assert.match(p,matcher,p);
 for(const p of ['/_next/static/chunk.js','/_next/image','/sw.js','/icons/lvz-192.png','/favicon.ico','/manifest.webmanifest'])assert.doesNotMatch(p,matcher,p);
});
