// Screenshots of every route that opens without a hosted account (phone 390x844 at 2x, light and dark).
// Runs only with LVZ_ROUTE_SHOTS=<folder>. Signed-in routes: scripts/test-signed-in-pages.mjs.
import {test,type Page} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {member,openGospel} from './gospel-route-fixture';
import {member as gm,openGroupGoals} from './group-goals-route-fixture';
const dir=process.env.LVZ_ROUTE_SHOTS;
test.skip(!dir,'Set LVZ_ROUTE_SHOTS to a folder to capture route screenshots.');
test.use({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const snap=(page:Page,name:string,scheme:string)=>page.screenshot({path:`${dir}/${name}-${scheme}.png`,animations:'disabled'});
const pages:[string,string][]=[['sign-in','/sign-in'],['sign-up','/sign-up'],['signup-confirm','/signup/confirm'],['activate','/activate'],['request-access','/request-access'],['reset-password','/reset-password'],['install','/install'],['experience-preview','/experience-preview'],['member-preview','/member-preview'],['enrollment-preview','/enrollment-preview'],['roster-preview','/roster-preview'],['display-operations-review','/display-operations-review'],['not-found','/no-such-page']];
for(const scheme of ['light','dark'] as const)test.describe(scheme,()=>{
 test.use({colorScheme:scheme});
 test(`public and preview pages (${scheme})`,async({page})=>{for(const [name,path] of pages){await page.goto(path);await page.waitForTimeout(900);await snap(page,name,scheme);}});
 test(`study rooms views (${scheme})`,async({page})=>{
  await openStudyRoute(page);await page.waitForTimeout(700);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  for(const label of ['Schedule','Bookings','More']){await nav.getByRole('button',{name:label,exact:true}).click();await page.waitForTimeout(600);await snap(page,'study-rooms-'+label.toLowerCase(),scheme);}
 });
 test(`gospel planning views (${scheme})`,async({page})=>{
  const gp=await openGospel(page,{as:member.isla});
  try{for(const t of ['My Preaching','My Group']){await page.getByRole('tab',{name:t}).click();await page.waitForTimeout(600);await snap(page,'gospel-planning-'+t.toLowerCase().replace(/\s+/g,'-'),scheme);}}finally{await gp.close();}
 });
 test(`our group views (${scheme})`,async({page})=>{
  const gg=await openGroupGoals(page,{as:gm.isla});
  try{for(const t of ['Overview','Progress','Goals','Students','Care','Calendar','Talk']){await page.getByRole('tab',{name:t,exact:true}).click();await page.waitForTimeout(600);await snap(page,'our-group-'+t.toLowerCase(),scheme);}}finally{await gg.close();}
 });
});
