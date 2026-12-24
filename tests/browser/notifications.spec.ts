import {test,expect} from '@playwright/test';
// Settings > Notifications and Calendar link with fictional answers from the routes (docs/notifications/PRIVACY.md).
const state=(over:Record<string,unknown>={})=>({settings:{reminders:true,asks:true,changes:true,announcements:true,reviews:true,showDetails:true,version:0},
 devices:[],manages:false,push:{available:false,publicKey:null},...over});

test.beforeEach(async({page})=>{
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
});

test('notification settings say plainly when phone notifications are not on yet, and save a kind',async({page})=>{
 const saved:unknown[]=[];
 await page.route('**/api/notifications',async r=>{
  if(r.request().method()==='POST'){const c=r.request().postDataJSON();saved.push(c);return r.fulfill({json:state({settings:{...state().settings,...c,version:1}})});}
  return r.fulfill({json:state()});
 });
 await page.goto('/settings/notifications');
 await expect(page.getByRole('heading',{name:'Notifications',level:1})).toBeVisible();
 await expect(page.getByText('Phone delivery is off for LV Zion.')).toBeVisible();
 await expect(page.getByRole('switch',{name:/Review queues/})).toHaveCount(0);
 await page.getByRole('switch',{name:/Announcements/}).click();
 await expect(page.getByRole('status').filter({hasText:'Saved.'})).toBeVisible();
 expect(saved).toEqual([{op:'save',expectedVersion:0,reminders:true,asks:true,changes:true,announcements:false,reviews:true,showDetails:true}]);
 await expect(page.getByRole('switch',{name:/Announcements/})).not.toBeChecked();
 await page.screenshot({path:'test-results/notifications-settings.png'});
});

test('the phone asks only after Turn on, with the reason beside it, and a block says how to undo it',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'standalone',{configurable:true,value:true}); // opened from the Home Screen
  const w=window as any;w.asked=0;w.answer='default';w.permission='default';
  Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return w.permission;},requestPermission:async()=>{w.asked++;w.permission=w.answer;return w.answer;}}});
  Object.defineProperty(window,'PushManager',{configurable:true,value:class{}});
 });
 await page.route('**/api/notifications',r=>r.fulfill({json:state({push:{available:true,publicKey:'BA'}})}));
 const asked=()=>page.evaluate(()=>(window as any).asked);
 await page.goto('/settings/notifications');
 const turnOn=page.getByRole('button',{name:'Turn on',exact:true});
 await expect(turnOn).toBeVisible();
 await expect(page.getByText('Hear the evening before your duty')).toBeVisible();
 await page.getByRole('switch',{name:/Announcements/}).focus();
 expect(await asked()).toBe(0);
 if(process.env.LVZ_SHOTS)await page.screenshot({path:process.env.LVZ_SHOTS+'/notify-off.png'});
 await turnOn.click();
 await expect(page.getByText('Not turned on yet.')).toBeVisible();
 expect(await asked()).toBe(1);
 await page.evaluate(()=>{(window as any).answer='denied';});
 await turnOn.click();
 await expect(page.getByText('Notifications are blocked on this phone.')).toBeVisible();
 await expect(turnOn).toHaveCount(0);
 if(process.env.LVZ_SHOTS)await page.screenshot({path:process.env.LVZ_SHOTS+'/notify-blocked.png'});
 await page.evaluate(()=>{(window as any).permission='granted';document.dispatchEvent(new Event('visibilitychange'));});
 await expect(turnOn).toBeVisible();
 expect(await asked()).toBe(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('managers also see review queues, and a stale save reloads',async({page})=>{
 let posts=0;
 await page.route('**/api/notifications',async r=>{
  if(r.request().method()==='POST'){posts++;return r.fulfill({status:409,json:{error:'These settings changed on another device. They have been reloaded.'}});}
  return r.fulfill({json:state({manages:true})});
 });
 await page.goto('/settings/notifications');
 await page.getByRole('switch',{name:/Review queues/}).click();
 await expect(page.getByText('These settings changed on another device.')).toBeVisible();
 expect(posts).toBe(1);
});

test('signed out: a plain message and nothing else',async({page})=>{
 await page.route('**/api/notifications',r=>r.fulfill({status:401,json:{error:'Sign in'}}));
 await page.goto('/settings/notifications');
 await expect(page.locator('main').getByRole('alert')).toContainText('Sign in to change your notifications.');
 await expect(page.getByRole('switch')).toHaveCount(0);
});

test('calendar link: make, copy and reset with a confirm',async({page,context})=>{
 await page.setViewportSize({width:320,height:740});
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 const token='0123456789abcdef'.repeat(4),next='fedcba9876543210'.repeat(4);
 const view=(t:string|null)=>({link:t?{https:'http://127.0.0.1:3017/api/calendar/'+t+'.ics',webcal:'webcal://127.0.0.1:3017/api/calendar/'+t+'.ics'}:null,createdAt:null,lastReadAt:null});
 const ops:string[]=[];
 await page.route('**/api/calendar-link',async r=>{
  if(r.request().method()==='POST'){const {op}=r.request().postDataJSON();ops.push(op);return r.fulfill({json:view(op==='create'?token:op==='reset'?next:null)});}
  return r.fulfill({json:view(null)});
 });
 await page.goto('/settings/calendar');
 await page.getByRole('button',{name:'Make my link'}).click();
 await expect(page.getByText(token)).toBeVisible();
 await expect(page.getByRole('link',{name:'Add to calendar'})).toHaveAttribute('href',/^webcal:\/\//);
 await expect(page.getByRole('link',{name:'Add to calendar'})).toBeFocused();
 await page.getByRole('button',{name:'Copy'}).click();
 await expect(page.getByText('Link copied. Keep it private.')).toBeVisible();
 await page.getByRole('button',{name:'Reset',exact:true}).click();
 expect(ops).toEqual(['create']);
 const cancel=page.getByRole('button',{name:'Cancel',exact:true});
 await expect(cancel).toBeFocused();
 const columns=page.locator('.settings-columns');
 await page.setViewportSize({width:669,height:951});
 await expect.poll(()=>columns.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 await expect.poll(()=>columns.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
 await expect(cancel).toBeFocused();
 await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
 await page.setViewportSize({width:320,height:740});
 await expect(page.getByRole('button',{name:'Yes, reset'})).toHaveAccessibleDescription('The old link stops working. Add the new link to your calendar.');
 await page.keyboard.press('Enter');
 await expect(page.getByRole('button',{name:'Reset',exact:true})).toBeFocused();
 expect(ops).toEqual(['create']);
 await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Yes, reset'}).click();
 await expect(page.getByText(next)).toBeVisible();
 expect(ops).toEqual(['create','reset']);
 await expect(page.getByRole('button',{name:'Reset',exact:true})).toBeFocused();
 expect(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await page.screenshot({path:'test-results/calendar-link.png'});
});

test('calendar link switched off says so',async({page})=>{
 await page.route('**/api/calendar-link',r=>r.fulfill({status:503,json:{code:'disabled',error:'The calendar link is not turned on yet.'}}));
 await page.goto('/settings/calendar');
 await expect(page.locator('main').getByRole('status').filter({hasText:'Calendar subscriptions are off for LV Zion.'})).toBeVisible();
});

test('Settings lists Notifications and Calendar link',async({page})=>{
 await page.goto('/appearance');
 await expect(page.getByRole('link',{name:/^Notifications/})).toHaveAttribute('href','/settings/notifications');
 await expect(page.getByRole('link',{name:/^Calendar link/})).toHaveAttribute('href','/settings/calendar');
});

test('notification groups use both Duo columns and reflow at narrow or enlarged widths',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await page.emulateMedia({colorScheme:'dark'});
 await page.route('**/api/notifications',r=>r.fulfill({json:state({
  manages:true,devices:[{id:'fictional-device',label:'Fictional regional accessibility and coordination phone',createdAt:'2026-12-18T22:00:00Z'}]
 })}));
 await page.goto('/settings/notifications');
 const groups=page.locator('.settings-columns');
 await expect(page.getByRole('heading',{name:'Lock screen'})).toBeVisible();
 const columns=()=>groups.evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
 const fits=()=>groups.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
 for(const [width,height,expected] of [[669,951,2],[951,669,2],[466,678,1],[390,844,1],[320,740,1]]){
  await page.setViewportSize({width,height});
  expect(await columns()).toBe(expected);
  expect(await fits()).toBe(true);
 }
 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 expect(await columns()).toBe(1);
 await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
 const largeText=await page.addStyleTag({content:':root{--lvz-text-sm:28px;--lvz-text-md:32px}'});
 expect(await columns()).toBe(1);
 expect(await fits()).toBe(true);
 await largeText.evaluate(el=>{el.parentNode?.removeChild(el);});
 const detail=page.getByRole('switch',{name:/Show details/});
 await detail.focus();
 await expect(detail).toBeFocused();
});

test('a registered device can be turned off during a delivery pause, and a failed save keeps it registered',async({page})=>{
 const endpoint='https://fcm.googleapis.com/fcm/send/fictional-settings-test';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint));
 const key=Buffer.from(digest).toString('hex').slice(0,16);
 await page.addInitScript(endpoint=>{
  Object.defineProperty(navigator,'standalone',{value:true});
  Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({
   pushManager:{getSubscription:async()=>({endpoint})},
  })});
 },endpoint);
 let attempts=0;
 const devices=[{id:'44444444-4444-4444-8444-000000000001',label:'Test device',createdAt:'2026-12-18T22:00:00Z',key}];
 await page.route('**/api/notifications',async r=>{
  if(r.request().method()==='GET')return r.fulfill({json:state({devices})});
  expect(r.request().postDataJSON()).toEqual({op:'unsubscribe',endpoint});
  attempts++;
  if(attempts===1)return r.fulfill({status:503,json:{error:'Try again shortly.'}});
  return r.fulfill({json:state()});
 });
 await page.goto('/settings/notifications');
 await expect(page.getByText('Phone delivery is off for LV Zion.')).toBeVisible();
 const off=page.getByRole('button',{name:'Turn off'});
 await off.click();
 await expect(page.locator('main').getByRole('alert')).toHaveText('Try again shortly.');
 await expect(off).toBeEnabled();
 await off.click();
 await expect(page.getByRole('status').filter({hasText:'Phone notifications are off for this phone.'})).toBeVisible();
 await expect(off).toHaveCount(0);
});

test('settings pages have one Home tab and a My Week tab that opens the week',async({page})=>{
 for(const path of ['/settings/notifications','/settings/calendar','/settings/home','/settings/apps']){
  await page.goto(path);
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(nav.getByRole('link',{name:'Home',exact:true})).toHaveCount(1);
  await expect(nav.getByRole('link',{name:'My Week',exact:true})).toHaveAttribute('href','/members?view=week');
 }
});
