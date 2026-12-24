// Node 24. Signs in to lvz.app as each test login and asks for the main member pages and their data, the way
// check-release-smoke.mjs does for signed-out visitors. Guide: docs/PLATFORM.md, Signed-in check.
// These are plain GET requests, plus one search (a POST that saves nothing); check-signed-in-screens.mjs then opens the screens in a phone-size browser. Neither
// can book, post, message or mark anything read. The sign-in form is not covered. The repository and its run logs are public: the report holds only the names
// below, a status and a reason. Never print a response body, an address from a response or a session.
import {pathToFileURL} from 'node:url';
import {createServerClient} from '@supabase/ssr';

const production='https://lvz.app';
const page=(name,path)=>({name,path,type:'text/html'});
const data=(name,path)=>({name,path,type:'application/json'});
/** Owner tools: the test login is an ordinary member, so anything but a refusal fails the check. */
const refused=(name,path)=>({name,path,refused:true});
/** Header search, as these two logins: neither shares a group or a chat with a real member, so a person, a Talk
 * message or a song in the answer means search shows more than it should. */
const search=(name,q)=>({name,path:'/api/search',type:'application/json',send:{q},empty:['people','posts','songs']});

/** The Monday of a day's week, which is how Preaching asks for a week. */
export const mondayOf=day=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);};

const plusDays=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};

/** `day` is a Las Vegas date (YYYY-MM-DD). Talk conversations are left out: opening one marks messages read. */
export const signedInChecks=day=>[
 page('Home','/members'),
 page('Study Rooms','/modules/study-rooms'),
 page('Worship Duty','/modules/worship-duty'),
 page('Work Mission','/modules/work-mission-prayer?team=brothers'),
 page('Announcements','/modules/announcements'),
 page('Preaching','/modules/preaching'),
 page('Contacts','/modules/contacts'),
 page('Our Group','/modules/group-goals'),
 page('Talk','/talk'),
 page('Notification settings','/settings/notifications'),
 data('Member record','/api/members'),
 data('Home cards','/api/members/experience'),
 data('Study Rooms data','/api/study-rooms?day='+day),
 data('Worship Duty data','/api/worship-duty'),
 data('Worship Duty board data',`/api/worship-duty/board?read=board&from=${day}&to=${plusDays(day,34)}`),
 data('Brothers prayer data',`/api/morning-prayer?team=brothers&from=${day}&to=${day}`),
 data('Sisters prayer data',`/api/morning-prayer?team=sisters&from=${day}&to=${day}`),
 data('Announcements data','/api/announcements'),
 data('Preaching data','/api/preaching?week='+mondayOf(day)),
 data('Talk data','/api/talk'),
 data('Notifications data','/api/notifications'),
 search('Search shows no member or chat','an'),
 refused('Room use stays closed','/api/study-rooms/use?weeks=4'),
 refused('Studio list stays closed','/api/studio/map'),
 refused('Studio drafts stay closed','/api/studio/workbench'),
];

async function problem(response,{type,refused,empty}){
 if(response.headers.get('x-vercel-mitigated'))return 'refused by bot protection';
 if(refused)return response.status===403?null:response.status===200?'open to a member':'status';
 if(response.status>=300&&response.status<400)return 'redirected';
 if(response.status!==200)return 'status';
 if(response.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()!==type)return 'content type';
 if(type==='application/json'){
  let answer;try{answer=await response.json();}catch{return 'unreadable data';}
  if(empty?.some(k=>!Array.isArray(answer?.[k])||answer[k].length))return 'shows more than it should';
 }
 return null;
}

/** The speed limit: a page or a data read that takes longer than this fails the check. The database stops a
 * member's read at 8 seconds, so half of that is already a page people wait on. A slow answer is tried once
 * more, because the first request after a quiet spell also starts the server; slow twice is a failure. */
export const SLOW_MS=4000;
/** A request is given up on after this long, and that is never tried again: it is far past slow. */
const GIVE_UP_MS=15000;

/** A request that got no answer, or an answer cut off part way, is tried once more, so one dropped connection is
 * not reported as an outage. An error answer from the site (400 and up) is never tried again: on 2026-12-23 a data read that failed for members passed
 * this check for days, because the second try, made alone, was quick enough.
 * @param {{origin:string,cookie:string,day:string,headers?:Record<string,string>,fetcher?:(url:string,options:RequestInit)=>Promise<Response>,retryMs?:number}} options */
export async function checkSignedIn({origin,cookie,day,headers={},fetcher=fetch,retryMs=5000,slowMs=SLOW_MS,clock=()=>performance.now()}){
 const once=async check=>{
  const started=clock();
  try{
   const response=await fetcher(origin+check.path,{method:check.send?'POST':'GET',redirect:'manual',
    headers:{...headers,cookie,...(check.send?{origin,'content-type':'application/json'}:{})},...(check.send?{body:JSON.stringify(check.send)}:{}),signal:AbortSignal.timeout(GIVE_UP_MS)});
   const reason=await problem(response,check);
   if(!response.bodyUsed)await response.body?.cancel().catch(()=>{});
   const ms=Math.round(clock()-started);
   return {name:check.name,status:response.status,ms,result:reason??(ms>slowMs?'slow':'pass')};
  }catch{const ms=Math.round(clock()-started);return {name:check.name,status:0,ms,result:ms>=GIVE_UP_MS?'no answer in 15 seconds':'unreachable'};}
 };
 const run=async check=>{
  const first=await once(check);
  if(first.result==='pass'||first.status>=400||first.ms>=GIVE_UP_MS)return first;
  await new Promise(resolve=>setTimeout(resolve,retryMs));
  return once(check);
 };
 const checks=signedInChecks(day),results=[];
 for(let i=0;i<checks.length;i+=5)results.push(...await Promise.all(checks.slice(i,i+5).map(run)));
 return {passed:results.every(r=>r.result==='pass'),results};
}

/** Signs in with the test login's own password and returns the cookies the site reads, plus a way to end the session. */
async function openSession({url,key,email,password}){
 const jar=new Map();
 const client=createServerClient(url,key,{cookies:{
  getAll:()=>[...jar].map(([name,value])=>({name,value})),
  setAll:items=>{for(const {name,value} of items)if(value)jar.set(name,value);else jar.delete(name);},
 }});
 const {error}=await client.auth.signInWithPassword({email,password});
 if(error)throw new Error('The test login could not sign in.');
 return {cookies:[...jar].map(([name,value])=>({name,value})),close:()=>client.auth.signOut({scope:'local'})};
}

const line=(name,problem)=>console.log(problem?`FAIL  ${name}: ${problem}`:`PASS  ${name}`);

/** The two made-up logins: the first is new and Unassigned, the second belongs to the hidden test group. */
export const logins=email=>[['New member',email],['Member in a group','test-member@check.lvz.invalid']];

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {LVZ_CHECK_SUPABASE_URL:url,LVZ_CHECK_SUPABASE_KEY:key,LVZ_CHECK_EMAIL:email,LVZ_CHECK_PASSWORD:password,LVZ_CHECK_VERCEL_KEY:vercelKey}=process.env;
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(new Date());
 // One login failing does not hide what the other finds.
 for(const [who,address] of logins(email)){
  let session;
  try{
   if(!url||!key||!email||!password||!vercelKey)throw new Error('The test login settings are missing.');
   session=await openSession({url,key,email:address,password});
   const headers={'x-vercel-protection-bypass':vercelKey};
   console.log(`${who}: pages and data`);
   const cookie=session.cookies.map(({name,value})=>`${name}=${value}`).join('; ');
   const report=await checkSignedIn({origin:production,cookie,day,headers});
   for(const r of report.results)line(`${r.name} (${r.ms} ms)`,r.result==='pass'?'':`${r.result} (${r.status})`);
   console.log(`${who}: screens at phone size`);
   const {checkScreens}=await import('./check-signed-in-screens.mjs');
   const screens=await checkScreens({origin:production,cookies:session.cookies,headers});
   for(const r of screens.results)line(r.name,r.problems.join(', '));
   if(!report.passed||!screens.passed)process.exitCode=1;
   // Signing out must end the sign-in at once: the same cookies, still inside their hour, are refused.
   await session.close();
   const after=await fetch(production+'/api/talk/unread',{headers:{...headers,cookie},redirect:'manual'});
   line('Signed out: the old sign-in is refused',after.status===401?'':`status (${after.status})`);
   if(after.status!==401)process.exitCode=1;
  }catch(error){
   // Other messages could hold an address or a header, so they are not printed.
   console.log(`FAIL  ${who}: `+(error.message.startsWith('The test login')?error.message:'The check could not run.'));
   process.exitCode=1;
  }finally{await session?.close().catch(()=>{});}
 }
}
