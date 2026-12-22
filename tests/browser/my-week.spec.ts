// My Week with fictional data (my-week-fixture.ts): an ordinary week, asking off, covering, an empty week and failures.
import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {spawn,type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {openMyWeek} from './my-week-fixture';
import {openWorship} from './worship-route-fixture';
import {OTHER,rid,sid} from './worship-fixture';
const day=(page:Page,name:string)=>page.getByRole('group',{name:'Days this week'}).getByRole('button',{name:new RegExp('Select '+name)});
const side=(page:Page)=>page.getByRole('complementary',{name:'More this week'});

test('the canonical My Week fallback opens Week in the legacy Home',async({page})=>{
 await openMyWeek(page,{path:'/members?view=week'});
 await expect(page.getByRole('heading',{name:'My Week',level:1})).toBeVisible();
 await expect(page.getByRole('button',{name:'Week',exact:true})).toHaveAttribute('aria-pressed','true');
});
test('legacy Home and My Week use both Duo panes and stack on narrow screens',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openMyWeek(page,{waitForWeek:false});
 const noOverflow=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const home=page.locator('.lvz-home-main');
 const shortcuts=page.getByRole('complementary',{name:'Quick access and community'});
 await expect(shortcuts.getByRole('list',{name:'Quick access apps'})).toBeVisible();
 expect((await shortcuts.boundingBox())!.x).toBeGreaterThan((await home.boundingBox())!.x);
 const periods=page.getByRole('group',{name:'Activity time view'});
 await periods.getByRole('button',{name:'Calendar',exact:true}).click();
 await expect(home.getByText('December 2026',{exact:true})).toHaveCount(1);
 await expect(home.getByRole('heading',{name:'December 2026',level:2})).toBeVisible();
 await expect(home.locator('.lvz-feature-section')).toHaveCSS('touch-action',/pinch-zoom/);
 await home.getByRole('button',{name:'Next month'}).click();
 await expect(home.getByRole('heading',{name:'January 2027',level:2})).toBeVisible();
 await home.getByRole('button',{name:'Previous month'}).click();
 const selected=page.getByRole('complementary',{name:'Selected day and community'});
 await expect(selected.getByRole('region',{name:/Tuesday, December 15/})).toBeVisible();
 expect((await selected.boundingBox())!.x).toBeGreaterThan((await home.boundingBox())!.x);

 await periods.getByRole('button',{name:'Week',exact:true}).click();
 await expect(side(page).getByRole('heading',{name:'Follow-ups'})).toBeVisible();
 const main=page.locator('.mw-main');
 for(const [width,height] of [[669,951],[951,669],[466,678],[390,844],[320,780]]){
  await page.setViewportSize({width,height});
  const [schedule,work]=await Promise.all([main.boundingBox(),side(page).boundingBox()]);
  if(width>=669)expect(work!.x).toBeGreaterThan(schedule!.x);
  else expect(work!.x).toBeCloseTo(schedule!.x,0);
  await noOverflow();
 }
 await page.setViewportSize({width:669,height:951});
 await page.locator('.wd-sheep-button').click();
 await expect(page.locator('html')).toHaveAttribute('data-lvz-beside','true');
 await expect.poll(async()=>Math.abs((await side(page).boundingBox())!.x-(await main.boundingBox())!.x)).toBeLessThan(2);
 await noOverflow();
 await page.keyboard.press('Escape');
 await expect.poll(()=>page.locator('html').getAttribute('data-lvz-beside')).toBeNull();
});
test('an ordinary week shows each app once and what is next',async({page})=>{
 await openMyWeek(page);
 await expect(page.getByText('December 14 to 20')).toBeVisible();
 await expect(page.getByText('3 duties, 2 room bookings, 1 morning prayer. Las Vegas time.')).toBeVisible();
 await expect(page.locator('.mw-item').filter({hasText:'Usher Door'})).toContainText('Today');
 await expect(day(page,'Tuesday, December 15')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByText('7:30 PM to 9:30 PM · Worship Duty')).toHaveCount(1);
 await day(page,'Saturday, December 19').click();
 await expect(page.getByText('3 items')).toBeVisible();
 await expect(page.getByRole('link',{name:'Open Study Rooms for Room 4'})).toHaveAttribute('href','/modules/study-rooms');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('I can\'t make it sends one request that also offers the duty for cover, and can be undone',async({page})=>{
 const {sent}=await openMyWeek(page);
 await page.getByRole('button',{name:'I can’t make it to Usher Door'}).click();
 const sheet=page.getByRole('dialog',{name:'Can’t make it?'});
 await expect(sheet).toContainText('You stay on the duty until your leader says yes.');
 await sheet.getByRole('button',{name:'Keep my duty'}).click();expect(sent).toHaveLength(0);
 await page.getByRole('button',{name:'I can’t make it to Usher Door'}).click();
 await sheet.getByRole('button',{name:'Travel'}).click();
 await sheet.getByRole('button',{name:'Send to my leader'}).click();
 await expect(page.getByText('Asked off (Travel). Your leader will find cover')).toBeVisible();
 await expect(page.getByRole('status').filter({hasText:'Sent to your leader'})).toBeVisible();
 expect(sent).toHaveLength(1);expect(sent[0]).toMatchObject({url:'/api/worship-duty/cover',body:{op:'ask',dutyId:'usher_door',expectedVersion:1,cover:true,reason:'travel'}});
 await page.getByRole('button',{name:'Undo, I can make it'}).click();
 await expect(page.getByRole('button',{name:'I can’t make it to Usher Door'})).toBeVisible();
 expect(sent[1].body).toMatchObject({op:'withdraw'});
});
test('a duty that needs cover today leads the page; an offer waits for the leader and can be taken back',async({page})=>{
 const {sent}=await openMyWeek(page,{variant:'cover'});
 const lead=page.getByRole('region',{name:'Lobby Desk #1'});
 await expect(lead).toContainText('Needs cover tonight');await expect(lead).toContainText('Someone can’t make it.');
 await expect(page.getByText('Assigned member')).toHaveCount(0);
 await lead.getByRole('button',{name:'I can cover Lobby Desk #1 on Tuesday'}).click();
 await expect(lead).toHaveCount(0);await expect(side(page).getByText('You offered. Waiting for the leader')).toBeVisible();
 expect(sent[0].body).toMatchObject({op:'offer',dutyId:'lobby_1'});
 await side(page).getByRole('button',{name:'Take back my offer'}).click();
 await expect(page.getByRole('region',{name:'Lobby Desk #1'})).toBeVisible();
});
test('hosting can be confirmed or handed back through Morning Prayer',async({page})=>{
 const {sent}=await openMyWeek(page);
 await day(page,'Thursday, December 17').click();
 await page.getByRole('button',{name:'Confirm I’m hosting'}).click();
 await expect(page.getByText('Confirmed',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'I can’t make it to Host morning prayer'}).click();
 const sheet=page.getByRole('dialog',{name:'Can’t make it?'});await expect(sheet).toContainText('You stay the host until they answer.');
 await sheet.getByRole('button',{name:'Work',exact:true}).click();await sheet.getByRole('button',{name:'Send to the coordinator'}).click();
 await expect(page.getByText('Change requested. Waiting for a coordinator')).toBeVisible();
 expect(sent.map(s=>(s.body.action as {type:string}).type)).toEqual(['confirm_host','request_change']);
 expect(sent[1].body).toMatchObject({expectedVersion:8,action:{note:'Work'}});
});
test('follow-ups are marked done only after a second tap',async({page})=>{
 const {sent}=await openMyWeek(page);
 await expect(side(page).getByText('3 left')).toBeVisible();await expect(side(page).getByText('Overdue')).toBeVisible();await expect(side(page).getByText('By Thursday')).toBeVisible();
 await expect(side(page).getByRole('link',{name:'Call Jordan'})).toHaveAttribute('href','tel:7025550143');
 const mark=side(page).getByRole('button',{name:'Mark Jordan Pike as followed up'});
 await mark.click();
 const confirm=side(page).getByRole('button',{name:'Yes, done'});
 await expect(confirm).toBeFocused();
 await confirm.press('Escape');
 await expect(mark).toBeFocused();
 await mark.press('Enter');
 await side(page).getByRole('button',{name:'Not yet'}).click();
 await expect(mark).toBeFocused();
 expect(sent).toHaveLength(0);
 await mark.press('Enter');
 await confirm.click();
 await expect(side(page).getByText('2 left')).toBeVisible();await expect(side(page).getByText('Followed up',{exact:true})).toBeVisible();
 expect(sent[0].body).toMatchObject({operation:'complete',version:3});
});
test('two follow-ups for one person can be finished one after the other',async({page})=>{
 const {sent}=await openMyWeek(page,{twice:true});
 for(const left of ['3 left','2 left']){
  await side(page).getByRole('button',{name:'Mark Jordan Pike as followed up'}).first().click();
  await side(page).getByRole('button',{name:'Yes, done'}).click();
  await expect(side(page).getByText(left)).toBeVisible();
 }
 expect(sent.map(s=>s.body.version)).toEqual([3,4]);
 await expect(page.getByText('This just changed.')).toHaveCount(0);
});
test('the calendar button saves this week as a file',async({page})=>{
 await openMyWeek(page);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Add to my calendar'}).click()]);
 expect(download.suggestedFilename()).toBe('my-week-2026-12-14.ics');
 const text=await readFile(await download.path(),'utf8');
 expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(6);expect(text).toContain('DTSTART:20261216T033000Z');expect(text).not.toContain('Jordan');
});
test('an empty week stays calm and other weeks open with the arrows',async({page})=>{
 await openMyWeek(page,{variant:'empty'});
 await expect(page.getByText('Nothing is scheduled for you. Las Vegas time.')).toBeVisible();await expect(page.getByText('Nothing scheduled this week')).toBeVisible();
 await expect(page.getByRole('button',{name:'Add to my calendar'})).toHaveCount(0);
 await page.getByRole('button',{name:'Next week'}).click();await expect(page.getByText('December 21 to 27').first()).toBeVisible();
 await page.getByRole('button',{name:'Back to this week'}).click();await expect(page.getByText('December 14 to 20')).toBeVisible();
});
test('before the migration, asking off still reaches the leader and the new sections stay hidden',async({page})=>{
 const {sent}=await openMyWeek(page,{migrated:false});
 await expect(page.getByRole('heading',{name:'Duties to cover'})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Follow-ups'})).toHaveCount(0);await expect(page.getByRole('alert').filter({hasText:'could not load'})).toHaveCount(0);
 await page.getByRole('button',{name:'I can’t make it to Usher Door'}).click();
 const sheet=page.getByRole('dialog',{name:'Can’t make it?'});await expect(sheet.getByRole('button',{name:'Travel'})).toHaveCount(0);
 await sheet.getByRole('button',{name:'Send to my leader'}).click();
 await expect(page.getByText('Change requested. Waiting for your leader')).toBeVisible();expect(sent[0]).toMatchObject({url:'/api/worship-duty',body:{op:'request'}});
});
test('a part that fails is named instead of looking empty',async({page})=>{
 await openMyWeek(page,{fail:['prayer']});
 await expect(page.getByText('Morning Prayer could not load.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Try again'})).toBeVisible();
});
test('the My Week tab of the member workspace shows the same week',async({page})=>{
 await openMyWeek(page,{path:'/members/manage?tab=week'});
 await expect(page.locator('.mw-item').filter({hasText:'Usher Door'})).toContainText('Next · Today');
 await expect(page.getByRole('heading',{name:'Duties to cover'})).toBeVisible();
});

test('the leader sees the reason and can choose the person who offered',async({page})=>{
 await page.route(/\/api\/worship-duty\/cover$/,r=>r.fulfill({json:{notes:[{requestId:rid(2),reason:'travel'}],offers:[{serviceId:sid(1),dutyId:'usher_front',memberId:OTHER,name:'Fictional Member C'}]}}));
 const mock=await openWorship(page,'warning');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage'}).click();
 await page.getByRole('button',{name:/^Requests/}).click();
 await expect(page.getByText('asked off (Travel). They stay on this duty until you answer.')).toBeVisible();
 await page.getByRole('button',{name:'Choose Fictional Member C'}).click();
 await expect.poll(()=>mock.commands).toEqual([{op:'resolve',requestId:rid(2),decision:'replace',memberId:OTHER,expectedVersion:1}]);
});

// Pictures for review: LVZ_MY_WEEK_SHOTS=<folder> npx playwright test my-week --trace off
test.describe('pictures',()=>{
 const folder=process.env.LVZ_MY_WEEK_SHOTS;test.skip(!folder,'Set LVZ_MY_WEEK_SHOTS to save pictures.');
 for(const scheme of ['light','dark'] as const)for(const [size,width,height] of [['phone',390,844],['desktop',1280,900]] as const)for(const state of ['ordinary','cover','empty','cant-make-it','asked-off'] as const)
  test([state,size,scheme].join('-'),async({browser,baseURL})=>{
   const context=await browser.newContext({baseURL,viewport:{width,height},deviceScaleFactor:2,colorScheme:scheme,reducedMotion:'reduce',isMobile:size==='phone',hasTouch:size==='phone'}),page=await context.newPage();
   await openMyWeek(page,{variant:state==='cover'||state==='empty'?state:'ordinary'});
   if(state==='cant-make-it'||state==='asked-off'){
    await page.getByRole('button',{name:'I can’t make it to Usher Door'}).click();await page.getByRole('button',{name:'Travel'}).click();
    if(state==='asked-off'){await page.getByRole('button',{name:'Send to my leader'}).click();await expect(page.getByText(/^Asked off/)).toBeVisible();}
   }
   // Grow the window to the page so the bottom bar sits at the end instead of across the middle.
   if(state!=='cant-make-it')await page.setViewportSize({width,height:Math.max(height,await page.evaluate(()=>document.documentElement.scrollHeight))});
   await page.screenshot({style:'nextjs-portal{display:none}',path:folder+'/'+[state,size,scheme].join('-')+'.png'});
   await context.close();
  });
});


test.describe('My Week with separate Work Mission teams',()=>{
 let server:ChildProcess|undefined,origin:string;
 test.beforeAll(async()=>{
  const listener=createServer();
  const ready=once(listener,'listening');
  listener.listen(0,'127.0.0.1');
  await ready;
  const address=listener.address();
  if(!address||typeof address==='string')throw new Error('Expected a loopback port.');
  await new Promise<void>((resolve,reject)=>listener.close(error=>error?reject(error):resolve()));
  origin='http://127.0.0.1:'+address.port;
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(address.port)],{
   env:{...process.env,LVZ_HOME_MANAGE_V1:'false',LVZ_WORK_MISSION_TEAMS_ENABLED:'true',LVZ_MEMBER_SYSTEM_ENABLED:'false',LVZ_SELF_SERVICE_SIGNUP_ENABLED:'false'},
   stdio:'ignore',
  });
  await expect.poll(()=>fetch(origin+'/members').then(r=>r.ok).catch(()=>false),{timeout:20_000}).toBe(true);
 });
 test.afterAll(async()=>{
  if(server&&server.exitCode===null&&server.signalCode===null){
   const done=once(server,'exit');server.kill();await done;
  }
 });
 test('Home and My Week show both teams once and send actions with the matching versions',async({page})=>{
  const {sent,prayerReads}=await openMyWeek(page,{path:origin+'/members',waitForWeek:false,prayerTeams:true});
  const needs=page.getByRole('region',{name:'Needs you'});
  await expect(needs.getByText(/Morning Prayer · Brothers/)).toHaveCount(1);
  await expect(needs.getByText(/Morning Prayer · Sisters/)).toHaveCount(1);
  await page.getByRole('group',{name:'Activity time view'}).getByRole('button',{name:'Week',exact:true}).click();
  await day(page,'Thursday, December 17').click();
  const brothers=page.locator('.mw-item').filter({hasText:'Brothers'});
  const sisters=page.locator('.mw-item').filter({hasText:'Sisters'});
  await expect(brothers.getByRole('link',{name:'Host morning prayer'})).toHaveAttribute('href','/modules/work-mission-prayer?team=brothers');
  await expect(sisters.getByRole('link',{name:'Host morning prayer'})).toHaveAttribute('href','/modules/work-mission-prayer?team=sisters');
  await sisters.getByRole('button',{name:'Confirm I’m hosting'}).click();
  await expect(sisters.getByText('Confirmed',{exact:true})).toBeVisible();
  await expect(brothers.getByText('Confirmed',{exact:true})).toHaveCount(0);
  await brothers.getByRole('button',{name:'I can’t make it to Host morning prayer'}).click();
  const sheet=page.getByRole('dialog',{name:'Can’t make it?'});
  await expect(sheet).toContainText('Brothers');
  await sheet.getByRole('button',{name:'Send to the coordinator'}).click();
  await expect(brothers.getByText(/Change requested/)).toBeVisible();
  await brothers.getByRole('button',{name:'Undo, I can make it'}).click();
  await expect(brothers.getByText(/Change requested/)).toHaveCount(0);
  expect(sent.map(s=>[s.url,s.body.expectedVersion,(s.body.action as {type:string}).type])).toEqual([
   ['/api/morning-prayer/command?team=sisters',31,'confirm_host'],
   ['/api/morning-prayer/command?team=brothers',7,'request_change'],
   ['/api/morning-prayer/command?team=brothers',8,'withdraw'],
  ]);
  expect(new Set(prayerReads)).toEqual(new Set(['brothers','sisters']));
 });
 test('one team’s failure leaves the other team available',async({page})=>{
  const {prayerReads}=await openMyWeek(page,{path:origin+'/members?view=week',waitForWeek:false,prayerTeams:true,failedPrayerTeam:'sisters'});
  await expect(page.getByText('Sisters’ Morning Prayer could not load.')).toBeVisible();
  await day(page,'Thursday, December 17').click();
  const rows=page.locator('.mw-item').filter({hasText:'Host morning prayer'});
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole('link')).toHaveAttribute('href','/modules/work-mission-prayer?team=brothers');
  expect(new Set(prayerReads)).toEqual(new Set(['brothers','sisters']));
 });
});
