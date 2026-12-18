import {spawn,type ChildProcess} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {createServer,type Server} from 'node:http';
import {expect,test} from '@playwright/test';
import {openMyWeek} from './my-week-fixture';

const member='44444444-4444-4444-8444-000000000107';
const user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',aud:'authenticated',role:'authenticated',
 email:'talk-my-week@example.invalid',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-12-15T18:00:00Z'};

function fictionalSession(){
 const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const expires_at=Math.floor(Date.now()/1000)+3600;
 const payload=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,aud:user.aud,role:user.role,exp:expires_at});
 const signature=createHmac('sha256','fictional-local-test-only').update(payload).digest('base64url');
 return 'base64-'+encode({access_token:payload+'.'+signature,refresh_token:'fictional',expires_at,expires_in:3600,token_type:'bearer',user});
}

let auth:Server;
test.beforeAll(async()=>{
 // Exercise the protected Settings and Activity pages through the real member check, using only loopback.
 auth=createServer((request,response)=>{
  response.setHeader('Content-Type','application/json');
  if(request.url==='/auth/v1/user'){response.end(JSON.stringify(user));return;}
  if(request.url==='/rest/v1/rpc/my_membership_id'){response.end(JSON.stringify(member));return;}
  response.writeHead(404).end(JSON.stringify({message:'Outside the fictional auth fixture'}));
 });
 const ready=once(auth,'listening');
 auth.listen(54321,'127.0.0.1');
 await ready;
});
test.afterAll(async()=>{if(auth?.listening)await new Promise<void>(resolve=>auth.close(()=>resolve()));});

async function startApp(homeV1:boolean,talkV2:boolean){
 const probe=createServer();
 const ready=once(probe,'listening');
 probe.listen(0,'127.0.0.1');
 await ready;
 const address=probe.address();
 if(!address||typeof address==='string')throw new Error('Expected a loopback port.');
 await new Promise<void>((resolve,reject)=>probe.close(error=>error?reject(error):resolve()));
 const origin='http://127.0.0.1:'+address.port;
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(address.port)],{
  env:{...process.env,LVZ_HOME_MANAGE_V1:String(homeV1),LVZ_TALK_V2_ENABLED:String(talkV2),
   LVZ_MEMBER_SYSTEM_ENABLED:'true',LVZ_SELF_SERVICE_SIGNUP_ENABLED:'false',LVZ_DATABASE_ENV:'local',LVZ_LOCAL_INTEGRATION:'true',
   LVZ_APP_ORIGIN:'http://127.0.0.1:3000',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'fictional-loopback-key'},
  stdio:'ignore',
 });
 return {child,origin};
}

async function stopApp(child:ChildProcess){
 if(child.exitCode!==null||child.signalCode!==null)return;
 const exited=once(child,'exit');
 child.kill();
 await exited;
}

for(const {homeV1,talkV2} of [
 {homeV1:false,talkV2:false},{homeV1:true,talkV2:false},
 {homeV1:false,talkV2:true},{homeV1:true,talkV2:true},
]){
 test(`Talk My Week destination with Home v1=${homeV1}, Talk v2=${talkV2}`,async({page,context})=>{
  test.setTimeout(55000);
  const {child,origin}=await startApp(homeV1,talkV2);
  try{
   await expect.poll(()=>fetch(origin+'/talk').then(r=>r.ok).catch(()=>false),{timeout:15000}).toBe(true);
   await context.addCookies([{name:'sb-127-auth-token',value:fictionalSession(),url:origin,httpOnly:true}]);
   await page.route(/\/api\/talk(?:\/.*)?$/,route=>route.fulfill({status:503,json:{error:'Outside the fictional navigation fixture'}}));
   await openMyWeek(page,{path:origin+'/talk',waitForWeek:false});
   const week=page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My Week',exact:true});
   const href=homeV1?'/members?view=week':'/members';
   const paths=['/talk','/talk/'+member,'/talk/saved','/talk/scheduled','/talk/threads'];
   if(talkV2)paths.push('/talk/settings','/talk/activity');
   for(const path of paths){
    const response=await page.goto(origin+path);
    expect(response?.ok(),path).toBe(true);
    expect(new URL(page.url()).pathname,path).toBe(path);
    await expect(week,path).toHaveAttribute('href',href);
   }
   if(!talkV2)for(const [path,heading] of [['/talk/settings','Talk settings'],['/talk/activity','Activity']]){
    await page.goto(origin+path);
    await expect(page.getByRole('heading',{name:heading,exact:true}),path).toHaveCount(0);
   }
   await page.goto(origin+'/talk/saved');
   await expect(week).toHaveAttribute('href',href);
   await week.click();
   await expect(page).toHaveURL(origin+href);
   if(homeV1)await expect(page.getByRole('heading',{name:'My Week',level:1})).toBeVisible();
   else await expect(page.getByRole('region',{name:'Needs you'})).toBeVisible();
  }finally{await stopApp(child);}
 });
}
