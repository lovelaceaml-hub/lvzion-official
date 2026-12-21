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
 await expect(page.getByText('Phone notifications are not turned on for LV Zion yet.')).toBeVisible();
 await expect(page.getByRole('switch',{name:/Review queues/})).toHaveCount(0);
 await page.getByRole('switch',{name:/Announcements/}).click();
 await expect(page.getByRole('status').filter({hasText:'Saved.'})).toBeVisible();
 expect(saved).toEqual([{op:'save',expectedVersion:0,reminders:true,asks:true,changes:true,announcements:false,reviews:true,showDetails:true}]);
 await expect(page.getByRole('switch',{name:/Announcements/})).not.toBeChecked();
 await page.screenshot({path:'test-results/notifications-settings.png'});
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
 await expect(page.locator('main').getByRole('alert')).toContainText('The calendar link is not turned on yet.');
});

test('Settings lists Notifications and Calendar link',async({page})=>{
 await page.goto('/appearance');
 await expect(page.getByRole('link',{name:/^Notifications/})).toHaveAttribute('href','/settings/notifications');
 await expect(page.getByRole('link',{name:/^Calendar link/})).toHaveAttribute('href','/settings/calendar');
});
