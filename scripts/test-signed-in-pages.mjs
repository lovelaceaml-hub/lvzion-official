// Signed-in pages without a hosted account: runs the app in local integration mode against the test-only
// stand-in (scripts/local-supabase-stub.mjs) and opens each signed-in route as a fictional member, light and
// dark, at phone size. Fails on a page error, a sign-in redirect or sideways scroll.
// Optional: LVZ_SIGNED_IN_SHOTS=<folder> saves screenshots (2x). Usage: node scripts/test-signed-in-pages.mjs
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {ACTORS,sessionCookie,startStub} from './local-supabase-stub.mjs';

if(process.env.VERCEL)throw new Error('Local test only.');
const base='http://127.0.0.1:3000',shots=process.env.LVZ_SIGNED_IN_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const routes=[
 ['members-home','/members',ACTORS.groupLeader],
 ['members-manage','/members/manage',ACTORS.owner],
 ['module-landing','/modules/group-goals',ACTORS.groupLeader],
 ['worship-setup','/modules/worship-duty/setup',ACTORS.owner],
 ['study-rooms-members','/modules/study-rooms/members',ACTORS.owner],
 ['guidance-teachers','/modules/guidance-teachers',ACTORS.pastoral],
 ['worship-duty','/modules/worship-duty',ACTORS.owner],
 ['study-rooms','/modules/study-rooms',ACTORS.member],
 ['morning-prayer','/modules/work-mission-prayer',ACTORS.owner],
 ['church-display','/modules/continuous-display',ACTORS.owner],
 ['gospel-planning','/modules/gospel-planning',ACTORS.unitLeader],
 ['appearance','/appearance',ACTORS.member],
];
/** Main pages also captured at computer size. */
const desktop=new Set(['members-home','worship-duty','study-rooms','members-manage']);
const stub=await startStub({log:m=>process.env.LVZ_STUB_LOG&&console.log('  stub: '+m)});
const env={...process.env,LVZ_MEMBER_SYSTEM_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'local-stub-key',LVZ_APP_ORIGIN:base,LVZ_DATABASE_ENV:'local',LVZ_LOCAL_INTEGRATION:'true',LVZ_WORSHIP_DUTY_ENABLED:'true',LVZ_CONTACTS_OWNER_PILOT:'true',NEXT_TELEMETRY_DISABLED:'1'};
delete env.VERCEL;delete env.VERCEL_ENV;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3000'],{env,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
let failures=0;
try{
 for(let i=0;i<120;i++){try{const r=await fetch(base+'/sign-in');if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,1000));}
 const browser=await chromium.launch();
 for(const scheme of ['light','dark']){
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:shots?2:1,colorScheme:scheme,isMobile:true,hasTouch:true});
  for(const [name,path,actor] of routes){
   await context.clearCookies();
   const {name:cookie,value}=sessionCookie(actor);
   await context.addCookies([{name:cookie,value,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Lax'}]);
   const page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   try{
    await page.goto(base+path,{waitUntil:'load',timeout:120000});
    await page.waitForTimeout(2500);
    // Development-only Next.js badge and overlay are not part of the app.
    await page.addStyleTag({content:'nextjs-portal{display:none!important}'});
    const url=new URL(page.url());
    const wide=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    const frame=await page.locator('.app-frame-nav').count();
    // The last text must scroll clear of the bottom bar and the sheep button (pages with their own scroller excepted).
    // The sheep tucks away while scrolling and returns at rest; measure at rest.
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForTimeout(1500);
    const covered=await page.evaluate(()=>{
     if(document.querySelector('.app-frame[data-viewport="true"]'))return 0;
     // Only blockers in the lower half count: on computers the tabs sit in the header, not at the bottom.
     const tops=['.app-frame-nav','.wd-sheep-button','.ui-primary-dock'].map(q=>document.querySelector(q)?.getBoundingClientRect()).filter(r=>r&&r.height&&r.top>innerHeight/2).map(r=>r.top);
     const texts=[...document.querySelectorAll('.app-frame-content *')].filter(e=>e.offsetParent&&!e.closest('.ui-primary-dock')&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()));
     return texts.length&&tops.length?Math.max(0,Math.max(...texts.map(e=>e.getBoundingClientRect().bottom))-Math.min(...tops)):0;
    });
    await page.evaluate(()=>window.scrollTo(0,0));
    const problems=[...errors,...(url.pathname.startsWith('/sign-in')?['redirected to sign-in']:[]),...(wide?['sideways scroll']:[]),...(frame?[]:['no member bottom bar']),...(covered>0?[`last text hidden ${Math.round(covered)}px under the bar or sheep`]:[])];
    if(shots){
     await page.screenshot({path:`${shots}/${name}-${scheme}.png`,animations:'disabled'});
     if(desktop.has(name)){await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(600);await page.screenshot({path:`${shots}/${name}-desktop-${scheme}.png`,animations:'disabled'});await page.setViewportSize({width:390,height:844});}
    }
    console.log((problems.length?'FAIL':'PASS')+`: ${path} (${scheme})`+(problems.length?' - '+problems.join('; '):''));
    if(problems.length)failures++;
   }catch(e){failures++;console.log(`FAIL: ${path} (${scheme}) - ${e.message.split('\n')[0]}`);}
   await page.close();
  }
  await context.close();
 }
 await browser.close();
}finally{server.kill('SIGTERM');await stub.close();}
if(failures){console.log(serverLog.split('\n').filter(l=>/error|Error/.test(l)).slice(-20).join('\n'));process.exit(1);}
console.log('All signed-in pages opened.');
