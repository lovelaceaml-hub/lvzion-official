// The phone-size half of the signed-in check (scripts/check-signed-in.mjs starts it). Opens the main member
// screens in a real browser with the test login's session and reports only the screen name and the kind of problem.
// Page text, error messages and screenshots are never returned: the repository and its run logs are public.
// Every request that could save is stopped in the browser. Contacts reads its lists with POST, so exactly those
// read addresses are let through.
import {chromium} from '@playwright/test';

/** Talk conversations are left out on purpose: opening one marks messages read. */
export const SCREENS=[
 ['Home','/members'],
 ['Study Rooms','/modules/study-rooms'],
 ['Worship Duty','/modules/worship-duty'],
 ['Work Mission, Brothers','/modules/work-mission-prayer?team=brothers'],
 ['Work Mission, Sisters','/modules/work-mission-prayer?team=sisters'],
 ['Announcements','/modules/announcements'],
 ['Preaching','/modules/preaching'],
 ['Contacts','/modules/contacts'],
 ['Our Group','/modules/group-goals'],
 ['Talk','/talk'],
 ['Notification settings','/settings/notifications'],
 ['Settings','/appearance'],
];

/** True only for requests that cannot change anything. */
export function isRead(method,url,origin){
 if(['GET','HEAD','OPTIONS'].includes(method))return true;
 const {origin:to,pathname}=new URL(url);
 return method==='POST'&&to===origin&&/^\/api\/contacts\/(?:list|today|studies|week|agenda|workspace)$/.test(pathname);
}

/** The address of a data read without anything that could identify a record: the path only, ids replaced. */
export const route=url=>new URL(url).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi,'id').replace(/\d{2,}/g,'n');

/** Judges a screen's data reads: any that took longer than the limit, and any still running when the wait ended. */
export const tracker=slowMs=>{
 let slow=false;
 return {took:ms=>{if(ms>slowMs)slow=true;},problems:stillRunning=>[...(slow?['slow data']:[]),...(stillRunning?['data still loading']:[])]};
};

/** A screen with a problem is opened once more. A server error or a read that never finished on the first try stays in the
 * result even when the second try is clean: a read that fails only while the page's other reads are running is
 * still a failure. Slow data alone may clear, since the first visit after a quiet spell also starts the server. */
export const settle=(first,second)=>({...second,problems:[...new Set([...second.problems,...first.problems.filter(p=>p==='server error'||p.startsWith('data still loading')||p==='data read failed')])]});

/** @param {{origin:string,cookies:{name:string,value:string}[],headers?:Record<string,string>,screens?:string[][],settleMs?:number}} options */
export async function checkScreens({origin,cookies,headers={},screens=SCREENS,settleMs=2500,slowMs=4000,waitMs=12000}){
 const browser=await chromium.launch();
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.addCookies(cookies.map(({name,value})=>({name,value,url:origin,httpOnly:true,sameSite:'Lax'})));
  await context.route('**/*',route=>{
   const request=route.request();
   if(!isRead(request.method(),request.url(),origin))return route.abort('blockedbyclient');
   // The Vercel key goes to lvz.app only, never to another address a page loads from.
   if(new URL(request.url()).origin!==origin)return route.continue();
   // Replacing headers drops the browser's own Origin, which the Contacts reads require.
   return route.continue({headers:{...request.headers(),...(request.method()==='POST'?{origin}:{}),...headers}});
  });
  const once=async([name,path])=>{
   const problems=new Set(),page=await context.newPage();
   page.on('pageerror',()=>problems.add('page error'));
   // The screen's own data reads: which are still running, and how long each took. A read that outlives the
   // visit used to go unseen, which is how an 8 second failure passed this check.
   const running=new Map(),reads=tracker(slowMs);
   const isData=request=>{const to=new URL(request.url());return to.origin===origin&&to.pathname.startsWith('/api/');};
   page.on('request',request=>{if(isData(request))running.set(request,Date.now());});
   const done=request=>{if(running.has(request)){reads.took(Date.now()-running.get(request));running.delete(request);}};
   let visiting=true;
   // Answered is what counts: the first byte of an answer ends the wait, whatever the browser does with the body.
   page.on('response',response=>done(response.request()));page.on('requestfinished',done);
   // A read the browser could not complete. Writes are stopped on purpose above, and leaving the page cancels reads.
   page.on('requestfailed',request=>{
    if(visiting&&running.has(request)&&request.method()==='GET'&&request.failure()?.errorText!=='net::ERR_ABORTED')problems.add('data read failed');
    done(request);
   });
   page.on('response',response=>{
    if(new URL(response.url()).origin!==origin)return;
    if(response.headers()['x-vercel-mitigated'])problems.add('refused by bot protection');
    else if(response.status()===401)problems.add('signed out');
    else if(response.status()>=500)problems.add('server error');
   });
   try{
    const response=await page.goto(origin+path,{waitUntil:'load',timeout:30000});
    if(!response?.ok())problems.add('page did not load');
    await page.locator('h1').first().waitFor({state:'visible',timeout:15000}).catch(()=>problems.add('no heading'));
    await page.waitForTimeout(settleMs);
    for(const until=Date.now()+waitMs;running.size&&Date.now()<until;)await page.waitForTimeout(250);
    // Screens that refresh themselves always have a young request now and then; only an old one is a problem.
    const stuck=[...running].filter(([,began])=>Date.now()-began>slowMs).map(([request])=>route(request.url()));
    for(const problem of reads.problems(stuck.length))problems.add(problem==='data still loading'?problem+' ('+[...new Set(stuck)].join(' ')+')':problem);
    visiting=false;
    if(new URL(page.url()).pathname.endsWith('/sign-in'))problems.add('sent to sign-in');
    if(!await page.locator('.app-frame-nav').first().isVisible())problems.add('no bottom bar');
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))problems.add('sideways scroll');
   }catch{problems.add('did not finish loading');}
   visiting=false;const found=[...problems];
   await page.close();
   return {name,problems:found};
  };
  const run=async screen=>{const first=await once(screen);return first.problems.length?settle(first,await once(screen)):first;};
  const results=[];
  // Three at a time keeps the run short without crowding the site.
  for(let i=0;i<screens.length;i+=3)results.push(...await Promise.all(screens.slice(i,i+3).map(run)));
  return {passed:results.every(r=>!r.problems.length),results};
 }finally{await browser.close();}
}
