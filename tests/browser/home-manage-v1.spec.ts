import {expect,test,type Page} from '@playwright/test';
import {NOW,openMyWeek} from './my-week-fixture';
import {FAVORITES_CHANGED} from '../../lib/frame/events';
import {demoWorkspace,id,initialDemo} from '../../lib/demo';

test.skip(process.env.LVZ_HOME_V1_BROWSER!=='true','Run with the isolated Home v1 gate enabled.');

const heading=(page:Page,name:string)=>page.getByRole('heading',{name,exact:true,level:1});
const nav=(page:Page)=>page.getByRole('navigation',{name:'Main navigation'});
async function noOverflow(page:Page){
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}

test('Home, pinned announcement, one My Week agenda, calendar view and old Week links',async({page})=>{
 await page.setViewportSize({width:320,height:690});
 await page.route('**/api/calendar-link',r=>r.fulfill({json:{}}));
 const announcement='Fictional winter service schedule for the volunteer orientation and welcome team';
 await openMyWeek(page,{path:'/members',waitForWeek:false,pinned:announcement,allDay:true});
 await expect(heading(page,'Home')).toBeVisible();
 const pinned=page.getByRole('button',{name:/Fictional winter service schedule/});
 const needs=page.getByRole('region',{name:'Needs you'});
 await expect(pinned).toBeVisible();await expect(needs).toBeVisible();
 const title=pinned.getByText(announcement,{exact:true});
 await expect(title).toHaveCSS('white-space','normal');
 expect(await title.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 expect((await pinned.boundingBox())!.y).toBeLessThan((await needs.boundingBox())!.y);
 await expect(page.locator('.lvz-period-tabs,.member-tabs,.lvz-rail')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Today',exact:true})).toBeVisible();
 await expect(page.getByText('Fictional all-day item',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:/Usher Door/})).toHaveCount(1);
 await noOverflow(page);
 await page.screenshot({path:'test-results/home-v1-phone.png',fullPage:true,animations:'disabled'});
 await needs.getByRole('link',{name:/Confirm you are hosting/}).click();
 await expect(page).toHaveURL(/view=week#week-prayer-/);
 const hosting=page.locator('.mw-item').filter({hasText:'Host morning prayer'});
 await expect(hosting).toBeFocused();
 await expect(heading(page,'My Week')).toBeVisible();
 await expect(page.getByRole('button',{name:'Confirm I’m hosting'})).toBeVisible();
 await page.getByRole('group',{name:'My Week view'}).getByRole('button',{name:'Calendar'}).click();
 await expect(page).toHaveURL('/members?view=week&mode=calendar');
 await expect(page.getByRole('group',{name:'Days this week'})).toBeVisible();
 await page.getByRole('button',{name:/Select Saturday/}).click();
 await expect(page.getByRole('heading',{name:'Saturday 19'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Subscribe'})).toHaveAttribute('href','/settings/calendar');
 await page.goto('/members/manage?tab=week');
 await expect(heading(page,'My Week')).toBeVisible();
 await expect(page.getByRole('button',{name:'Confirm I’m hosting'})).toBeVisible();
 await expect(page.locator('.my-week')).toHaveCount(1);
});

test('Home advances its commitments at Monday midnight in Las Vegas',async({page})=>{
 await page.clock.install({time:new Date(NOW)});
 await openMyWeek(page,{waitForWeek:false,allDay:'2026-12-21'});
 await expect(page.getByRole('link',{name:/Usher Door/})).toBeVisible();
 await page.clock.setFixedTime(new Date('2026-12-21T07:59:00Z'));
 await page.clock.runFor(60_000);
 await expect(page.getByText('Nothing scheduled today.')).toBeVisible();
 await page.clock.setFixedTime(new Date('2026-12-21T08:00:00Z'));
 await page.clock.runFor(60_000);
 await expect(page.getByText('Fictional all-day item',{exact:true})).toBeVisible();
 await expect(page.getByText('Nothing scheduled today.')).toHaveCount(0);
});

test('a failed activity feed does not claim an empty schedule',async({page})=>{
 await openMyWeek(page,{variant:'empty',waitForWeek:false});
 await page.route('**/api/members/experience',r=>r.fulfill({status:503,json:{}}));
 await page.reload();
 await expect(page.getByRole('alert').filter({hasText:'App updates could not load'})).toBeVisible();
 await expect(page.getByText('Nothing scheduled today.')).toHaveCount(0);
 await page.locator('.lvz-week-entry').getByRole('link',{name:'My Week'}).click();
 await expect(page.getByRole('alert').filter({hasText:'App updates could not load'})).toBeVisible();
 await expect(page.getByText('Nothing scheduled this week.')).toHaveCount(0);
});

test('leaders go directly from Home to authorized queues and tools',async({page})=>{
 await page.setViewportSize({width:1280,height:850});
 await page.route('**/api/module-switches',r=>r.fulfill({status:403,json:{}}));
 await openMyWeek(page,{actor:103,manageDuty:true,path:'/members',waitForWeek:false});
 const leader=demoWorkspace(initialDemo(),id(4,103));
 await page.route('**/api/members',r=>r.fulfill({json:{...leader,transfers:[{
  id:id(1,501),memberId:id(4,107),name:'Gina Example',status:'pending',groupId:id(2,2),unitId:null,requestedBy:id(4,105),canDecide:true,
 }]}}));
 await page.reload();
 await page.getByRole('link',{name:/To review/}).click();
 await expect(heading(page,'Manage')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Tools'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Account access'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Duplicates'})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'App access',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Worship Duty tools'})).toHaveAttribute('href','/modules/worship-duty?tab=manage');
 await expect(page.getByText('Open management tools')).toHaveCount(0);
 await page.setViewportSize({width:669,height:951});
 const reviews=page.getByRole('region',{name:'To review'});
 const tools=page.getByRole('region',{name:'Tools'});
 expect((await tools.boundingBox())!.x).toBeGreaterThan((await reviews.boundingBox())!.x);
 await noOverflow(page);
 await page.setViewportSize({width:320,height:780});
 expect((await tools.boundingBox())!.x).toBeCloseTo((await reviews.boundingBox())!.x,0);
 await noOverflow(page);
 await page.setViewportSize({width:1280,height:850});
 await page.screenshot({path:'test-results/manage-v1-desktop.png',fullPage:true,animations:'disabled'});
 await page.getByRole('link',{name:/Placement requests/}).click();
 await expect(page).toHaveURL('/members/manage?tab=manage&view=placement');
 await expect(heading(page,'Placement')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Pending transfers'})).toBeVisible();
 const transfer=page.getByRole('article',{name:'Transfer for Gina Example'});
 await expect(transfer.getByRole('button',{name:'Transfer decision Choose a decision'})).toBeVisible();
 await page.getByRole('link',{name:'Back to Manage'}).click();
 await expect(heading(page,'Manage')).toBeVisible();
 await page.goto('/members/manage?view=access');
 await expect(heading(page,'Access review')).toBeVisible();
});

test('Manage shows one Studio link only after owner access is verified',async({page})=>{
 let accessStatus=403;
 await page.route('**/api/module-switches',r=>r.fulfill({
  status:accessStatus,json:accessStatus===200?{modules:[],log:[]}:{error:'Access unavailable'},
 }));
 await page.setViewportSize({width:320,height:740});
 await openMyWeek(page,{actor:103,path:'/members/manage?tab=manage',waitForWeek:false});
 const tools=page.getByRole('region',{name:'Tools'});
 const studio=page.getByRole('link',{name:'LVZ Studio',exact:true});
 await expect(page.getByText('No pending reviews',{exact:true})).toBeVisible();
 await expect(studio).toHaveCount(0);

 accessStatus=503;
 await page.reload();
 await expect(page.getByText('No pending reviews',{exact:true})).toBeVisible();
 await expect(studio).toHaveCount(0);

 accessStatus=200;
 await page.reload();
 await expect(studio).toHaveCount(1);
 await expect(tools.getByRole('link',{name:'LVZ Studio'})).toHaveAttribute('href','/studio');
 await noOverflow(page);
 expect((await studio.boundingBox())!.height).toBeGreaterThanOrEqual(44);

 await page.setViewportSize({width:669,height:951});
 await page.locator('.wd-sheep-button').click();
 const little=page.getByRole('dialog',{name:'Little Assistant'});
 await expect(little).toHaveAttribute('data-beside','true');
 const appAccess=tools.getByRole('link',{name:'App access',exact:true});
 await appAccess.focus();
 await page.keyboard.press('Tab');
 await expect(studio).toBeFocused();
 const [linkBox,littleBox]=await Promise.all([studio.boundingBox(),little.boundingBox()]);
 expect(linkBox!.x+linkBox!.width).toBeLessThanOrEqual(littleBox!.x+1);
 await noOverflow(page);

 await little.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(little).not.toBeVisible();
 await page.setViewportSize({width:320,height:740});
 await appAccess.focus();
 await page.keyboard.press('Tab');
 await expect(studio).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page).toHaveURL('/studio');
});

test('app managers have their app only, members retain directory, profile and notification paths',async({page})=>{
 await openMyWeek(page,{manageDuty:true,path:'/members/manage?tab=manage',waitForWeek:false});
 await expect(page.getByRole('link',{name:'Worship Duty tools'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Placement',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'LVZ Studio',exact:true})).toHaveCount(0);
 await page.goto('/members/manage?tab=manage&view=duplicates');
 await expect(page.getByText('This tool is unavailable',{exact:true})).toBeVisible();
 await nav(page).getByRole('button',{name:'More'}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('link',{name:'My Group'}).click();
 await expect(heading(page,'Member directory')).toBeVisible();
 await expect(page.getByRole('region',{name:'Your group directory'})).toBeVisible();
 await page.goto('/members/manage?tab=profile&apps=1');
 await expect(heading(page,'My profile')).toBeVisible();
 const apps=page.getByRole('dialog',{name:'Apps',exact:true});
 await expect(apps).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(apps).not.toBeVisible();
 await nav(page).getByRole('link',{name:'Notifications'}).click();
 await expect(heading(page,'Notifications')).toBeVisible();
 await page.getByRole('link',{name:'Notification settings'}).click();
 await expect(page).toHaveURL('/settings/notifications');
});

test('Home cards can be hidden, undone with focus, or restored in Settings',async({page})=>{
 await openMyWeek(page,{mothersLove:true,path:'/members',waitForWeek:false});
 await page.route('**/api/mothers-love/member',r=>r.fulfill({json:{settings:{live:true,mode:'normal'},items:[{
  id:'fictional-recognition',recipient:'Fictional Friend',message:'Thank you for your help.',expressionIds:[1],firstPublishedAt:'2026-12-15T18:00:00.000Z',
 }]}}));
 await page.route(/\/api\/study-rooms\?day=/,r=>r.fulfill({json:{day:'2026-12-15',today:'2026-12-15',nowMinute:600,
  open:540,close:1260,step:30,horizon:14,canManage:false,ready:true,bookingsOpen:true,resources:[{id:'r1',name:'Room 1',kind:'room'}],bookings:[],blocks:[]}}));
 await page.reload();
 for(const card of ['Next duty','Rooms free now',"Mother's Love"]){
  const region=page.getByRole('region',{name:card,exact:true});
  const hide=region.getByRole('button',{name:'Hide '+card+' from Home'});
  await hide.click();
  await expect(region).toHaveCount(0);
  const undo=page.getByRole('button',{name:'Undo hide'});
  await expect(undo).toBeFocused();
  await undo.press('Enter');
  await expect(region).toBeVisible();
  await expect(page.getByRole('status').filter({hasText:'Card restored.'})).toBeFocused();
 }
 await page.getByRole('button',{name:'Hide Rooms free now from Home'}).click();
 await page.goto('/settings/home');
 const setting=page.getByRole('switch',{name:'Rooms free now'});
 await expect(setting).not.toBeChecked();
 await setting.click();
 await page.goto('/members');
 await expect(page.getByRole('region',{name:'Rooms free now'})).toBeVisible();
});

test('three Quick access favorites leave the Duo fold clear and Home allows pinch zoom',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openMyWeek(page,{waitForWeek:false});
 const grid=page.getByRole('list',{name:'Quick access apps'});
 await expect(grid.getByRole('button')).toHaveCount(4);
 await page.evaluate(async event=>{
  const feed=await (await fetch('/api/members/experience')).json();
  const favorites=feed.modules.slice(0,3).map((module:{id:string})=>module.id);
  window.dispatchEvent(new CustomEvent(event,{detail:{favorites}}));
 },FAVORITES_CHANGED);
 await expect(grid.getByRole('button')).toHaveCount(3);
 const columnCount=()=>grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
 expect(await columnCount()).toBe(2);
 const home=page.locator('.lvz-home-main'),shortcuts=page.getByRole('complementary',{name:'Quick access and community'});
 expect((await shortcuts.boundingBox())!.x).toBeGreaterThan((await home.boundingBox())!.x);
 await noOverflow(page);
 await expect(page.locator('.lvz-feature-section')).toHaveCSS('touch-action','pan-y pinch-zoom');

 await page.setViewportSize({width:466,height:678});
 expect(await columnCount()).toBe(2);
 await noOverflow(page);
 for(const destination of ['My Week','Notifications']){
  await nav(page).getByRole('link',{name:destination}).click();
  await expect(heading(page,destination)).toBeVisible();
  await expect(page.locator('main.lvz-body')).toHaveCSS('touch-action','pan-y pinch-zoom');
 }
});

test('Duo inner Little panel, dark layout, keyboard Apps dismissal and compact side rail',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 await openMyWeek(page,{path:'/members',waitForWeek:false});
 await expect(page.locator('.wd-sheep-count')).toHaveText('2');
 const sheep=page.locator('.wd-sheep-button');
 await sheep.click();
 const little=page.locator('dialog.wd-assist');
 await expect(little).toHaveAttribute('data-beside','true');
 await expect(page.locator('html')).toHaveAttribute('data-lvz-beside','true');
 await expect(page.locator('.lvz-home-grid')).toHaveCSS('display','block');
 await noOverflow(page);
 await page.keyboard.press('Escape');
 await expect(little).not.toBeVisible();
 const open=page.getByRole('banner').getByRole('button',{name:'Open apps'});
 await open.focus();
 await open.press('Enter');
 await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(open).toBeFocused();
 await page.locator('.lvz-week-entry').getByRole('link',{name:'My Week'}).click();
 const weekGrid=page.locator('.mw-grid');
 const columns=()=>weekGrid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
 await expect.poll(columns).toBe(2);
 await sheep.click();
 await expect(little).toHaveAttribute('data-beside','true');
 await expect.poll(columns).toBe(1);
 await noOverflow(page);
 await page.keyboard.press('Escape');
 await expect.poll(columns).toBe(2);
 await nav(page).getByRole('link',{name:'Home',exact:true}).click();
 await page.setViewportSize({width:678,height:466});
 await expect(page.locator('.app-frame')).toHaveAttribute('data-rail','right');
 await page.setViewportSize({width:390,height:844});
 const enlargeText=()=>page.evaluate(()=>{
  const root=document.documentElement;
  const styles=getComputedStyle(root);
  for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
   const token='--lvz-text-'+size;
   root.style.setProperty(token,parseFloat(styles.getPropertyValue(token))*2+'px');
  }
 });
 await enlargeText();
 const quickColumns=await page.getByRole('list',{name:'Quick access apps'}).evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' '));
 expect(quickColumns.length).toBeLessThanOrEqual(2);
 await page.screenshot({path:'test-results/home-v1-dark-200.png',fullPage:true,animations:'disabled'});
 await noOverflow(page);
 await page.locator('.lvz-week-entry').getByRole('link',{name:/My Week/}).click();
 await expect(heading(page,'My Week')).toBeVisible();
 await enlargeText();
 await page.getByRole('button',{name:'Calendar',exact:true}).click();
 const days=page.getByRole('group',{name:'Days this week'});
 await expect(days.getByRole('button')).toHaveCount(7);
 const [first,secondRow]=await Promise.all([
  days.getByRole('button').first().boundingBox(),days.getByRole('button').nth(4).boundingBox(),
 ]);
 expect(secondRow!.y).toBeGreaterThan(first!.y);
 await noOverflow(page);
});

test('an intake account sees Home and its existing pending profile; revoked access shows recovery',async({page})=>{
 await openMyWeek(page,{path:'/members',waitForWeek:false});
 const workspace=demoWorkspace(initialDemo(),id(4,107));
 await page.route('**/api/members',r=>r.fulfill({json:{...workspace,self:{...workspace.self,status:'intake',groupId:null,unitId:null},directory:[]}}));
 await page.reload();
 await expect(heading(page,'Home')).toBeVisible();
 await expect(page.getByText('Awaiting placement',{exact:true})).toBeVisible();
 await page.goto('/members/manage?tab=profile');
 await expect(heading(page,'Awaiting placement')).toBeVisible();
 await expect(page.locator('.unassigned-placement').first().locator('dd')).toHaveText(['Unassigned','Unassigned','Unassigned']);
 await page.route('**/api/members',r=>r.fulfill({status:403,json:{error:'Member access is unavailable.'}}));
 await page.route('**/api/members/avatar',r=>r.fulfill({status:401,json:{}}));
 await page.reload();
 await expect(page.getByRole('status').filter({hasText:'Member access is unavailable.'})).toBeVisible();
 await expect(nav(page)).toHaveCount(0);
 await expect(page.getByText('Gina Example')).toHaveCount(0);
});

// Manage › Members, Not signed in. Who may see whom is decided in the database (tests/accounts/members-not-signed-in-database.test.ts).
const MEMBERS='/members/manage?tab=manage&view=members',LINK='https://lvz.app/sign-up';
async function openMembers(page:Page,memberIds:string[]|null,{path=MEMBERS,actor=103}={}){
 const workspace=demoWorkspace(initialDemo(),id(4,actor));
 await page.route('**/api/members',r=>r.fulfill({json:workspace}));
 await page.route('**/api/members/not-signed-in',r=>memberIds?r.fulfill({json:{memberIds,link:LINK}}):r.fulfill({status:503,json:{error:'The sign-in list is unavailable.'}}));
 await page.goto(path);
 return workspace.managedMembers;
}
const list=(page:Page)=>page.locator('.member-directory .name-list');

test('a leader sees who has not signed in and shares one link',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:async(d:ShareData)=>{(window as unknown as {shared:ShareData}).shared=d;}});});
 const people=demoWorkspace(initialDemo(),id(4,103)).managedMembers;expect(people.length).toBeGreaterThan(1);
 const waiting=people.find(p=>p.id!==id(4,103))!,other=people.find(p=>p.id!==waiting.id)!;
 // An id outside the leader's own list is never shown or counted.
 await openMembers(page,[waiting.id,id(4,999)]);
 await expect(page.getByRole('button',{name:'Share sign-in link'})).toHaveCount(0);
 await page.getByRole('button',{name:'Not signed in · 1'}).click();
 await expect(list(page).getByRole('listitem')).toHaveCount(1);
 await expect(list(page)).toContainText(waiting.name);await expect(list(page)).not.toContainText(other.name);
 await page.getByRole('button',{name:'Share sign-in link'}).click();
 const shared=await page.evaluate(()=>(window as unknown as {shared:ShareData}).shared.text!);
 expect(shared).toContain(LINK);expect(shared).not.toContain(waiting.name);
 for(const [width,height] of [[320,740],[466,678],[669,951],[951,669]]){
  await page.setViewportSize({width,height});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect((await page.getByRole('button',{name:'Not signed in · 1'}).boundingBox())!.height).toBeGreaterThanOrEqual(40);
 }
 await page.getByRole('button',{name:'Everyone',exact:true}).click();
 await expect(list(page).getByRole('listitem')).toHaveCount(people.length);
});

test('without a share sheet the message is copied, or shown when copying is refused',async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(t:string)=>{if((window as unknown as {block?:boolean}).block)throw new Error('no');(window as unknown as {copied:string}).copied=t;}}});});
 const people=demoWorkspace(initialDemo(),id(4,103)).managedMembers;
 await openMembers(page,people.map(p=>p.id));
 await page.getByRole('button',{name:/^Not signed in/}).click();
 await page.getByRole('button',{name:'Share sign-in link'}).click();
 await expect(page.getByRole('status').filter({hasText:'Message copied'})).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {copied:string}).copied)).toContain(LINK);
 await page.evaluate(()=>{(window as unknown as {block:boolean}).block=true;});
 await page.getByRole('button',{name:'Share sign-in link'}).click();
 await expect(page.locator('.member-share-text')).toContainText(LINK);
});

test('an empty list and a failed one say so, and Manage shows the count',async({page})=>{
 await openMembers(page,[]);
 await page.getByRole('button',{name:'Not signed in · 0'}).click();
 await expect(page.getByText('Everyone has signed in')).toBeVisible();
 await expect(page.getByRole('button',{name:'Share sign-in link'})).toHaveCount(0);
 await page.unrouteAll();
 const people=await openMembers(page,null);
 await expect(page.getByText('Who has signed in could not load.')).toBeVisible();
 await expect(list(page).getByRole('listitem')).toHaveCount(people.length);
 await page.unrouteAll();
 await openMembers(page,[people[0].id],{path:'/members/manage?tab=manage'});
 await expect(page.getByRole('link',{name:/Members/}).filter({hasText:'1 not signed in yet'})).toBeVisible();
});
