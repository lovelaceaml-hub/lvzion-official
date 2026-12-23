// Home cards (hm-p08) with the fictional week from my-week-fixture.ts and a fictional rooms answer.
import {expect,test} from '@playwright/test';
import {openMyWeek} from './my-week-fixture';

const rooms={ready:true,bookingsOpen:true,day:'2026-12-15',today:'2026-12-15',nowMinute:600,open:540,close:1260,step:30,horizon:14,canManage:false,
 resources:[{id:'r1',name:'Room 1',kind:'room'},{id:'r2',name:'Room 2',kind:'room'},{id:'w1',name:'Whiteboard',kind:'whiteboard'}],
 bookings:[{id:'b1',resourceId:'r1',day:'2026-12-15',start:570,end:660,state:'confirmed',mine:false,label:'Booked',hold:false},
  {id:'b2',resourceId:'r2',day:'2026-12-15',start:720,end:810,state:'confirmed',mine:false,label:'Booked',hold:false}],blocks:[]};

test('Home shows the next duty and free rooms as cards, and a hidden card stays hidden until Settings brings it back',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await openMyWeek(page,{mothersLove:true});
 await page.route('**/api/mothers-love/member',r=>r.fulfill({json:{
  settings:{live:true,mode:'normal'},
  items:[{id:'fictional-recognition',recipient:'Fictional Friend with a Long Name',
   message:'Thank you for helping the whole team prepare for the evening service.',
   expressionIds:[1],firstPublishedAt:'2026-12-15T18:00:00.000Z'}]
 }}));
 await page.route(/\/api\/study-rooms\?day=/,r=>r.fulfill({json:rooms}));
 await page.reload();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 const services=page.getByRole('region',{name:'Services'});
 await expect(services).toContainText('Today · Third Day');
 await expect(services).toContainText('7:30 PM');
 await expect(services).toContainText('Saturday · Sabbath Day');
 await expect(services).toContainText('9:00 AM, 3:00 PM');
 const duty=page.getByRole('region',{name:'Next duty'});
 await expect(duty).toContainText('Saturday · 9:00 AM');
 await expect(duty).not.toContainText('Usher Door');
 const free=page.getByRole('region',{name:'Rooms free now'});
 await expect(free).toContainText('Room 2');
 await expect(free).toContainText('Free until 12:00 PM');
 await expect(free).not.toContainText('Room 1');
 await expect(free).not.toContainText('Whiteboard');
 await expect(page.getByRole('region',{name:"Mother's Love"})).toContainText('Fictional Friend with a Long Name');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 await page.screenshot({path:'test-results/home-cards.png',fullPage:true,animations:'disabled'});
 await free.getByRole('button',{name:'Hide Rooms free now from Home'}).click();
 await expect(free).toHaveCount(0);
 await page.reload();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('region',{name:'Next duty'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Rooms free now'})).toHaveCount(0);
 await page.goto('/appearance');
 await page.getByRole('link',{name:/Home cards/}).click();
 await expect(page).toHaveURL('/settings/home');
 const sw=page.getByRole('switch',{name:'Rooms free now'});
 await expect(sw).toBeEnabled();
 await page.screenshot({path:'test-results/home-card-settings.png',fullPage:true,animations:'disabled'});
 await expect(sw).not.toBeChecked();
 await sw.focus();
 await sw.press('Space');
 await expect(page.getByRole('status').filter({hasText:'Rooms free now can appear on Home.'})).toBeVisible();
 await page.goto('/members');
 await expect(page.getByRole('region',{name:'Rooms free now'})).toContainText('Room 2');
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Week',exact:true}).click();
 await page.getByRole('button',{name:'Next week'}).click();
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Home',exact:true}).click();
 await expect(page.getByRole('region',{name:'Next duty'})).toContainText('Saturday · 9:00 AM');
});

test('no cards when the apps have nothing to show',async({page})=>{
 await openMyWeek(page,{variant:'empty'});
 await page.route(/\/api\/study-rooms\?day=/,r=>r.fulfill({json:{...rooms,nowMinute:1300}}));
 await page.reload();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Schedule'})).toBeVisible();
 await expect(page.locator('.lvz-home-card:not([data-card="services"]):not([data-card="get-started"])')).toHaveCount(0);
});

test('Home card choices follow app access and keep choices for unavailable cards',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await page.addInitScript(()=>localStorage.setItem('lvz:home-cards-hidden','["rooms-now"]'));
 const worship={id:'44444444-4444-4444-8444-000000000001',name:'Worship Duty',shortName:'Duty',
  description:'Fictional app.',accent:'#111113',status:'approved',route:'/modules/worship-duty',canManage:false};
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[worship],notifications:[],favorites:[],favoriteVersion:0,activities:[]}}));
 await page.goto('/settings/home');
 await expect(page.getByRole('switch',{name:'Next duty'})).toBeChecked();
 await expect(page.getByRole('switch',{name:'Rooms free now'})).toHaveCount(0);
 await page.getByRole('switch',{name:'Next duty'}).click();
 await expect(page.getByRole('switch',{name:'Next duty'})).not.toBeChecked();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('lvz:home-cards-hidden')??'[]'))).toEqual(['rooms-now','next-duty']);
});

test('Get set up offers the Home Screen and notifications only while they are still to do',async({page})=>{
 await page.addInitScript(()=>{
  Object.defineProperty(window,'Notification',{configurable:true,value:{permission:(window as unknown as {lvzPermission?:string}).lvzPermission??sessionStorage.getItem('lvz-test-permission')??'default'}});
  if(!('PushManager' in window))Object.defineProperty(window,'PushManager',{configurable:true,value:function PushManager(){}});
 });
 await openMyWeek(page,{variant:'empty'});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 const setup=page.getByRole('region',{name:'Get set up'});
 await expect(setup.getByRole('link',{name:/Add to your Home Screen/})).toHaveAttribute('href','/install');
 await expect(setup.getByRole('link',{name:/Turn on notifications/})).toHaveAttribute('href','/settings/notifications');
 await expect(setup.getByRole('link',{name:'Open Get set up'})).toHaveCount(0);
 await page.evaluate(()=>sessionStorage.setItem('lvz-test-permission','granted'));
 await page.reload();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(setup.getByRole('link',{name:/Add to your Home Screen/})).toBeVisible();
 await expect(setup.getByRole('link',{name:/Turn on notifications/})).toHaveCount(0);
 await setup.getByRole('button',{name:'Hide Get set up from Home'}).click();
 await expect(setup).toHaveCount(0);
});

test('no Services card when no published service is coming',async({page})=>{
 await openMyWeek(page,{variant:'empty'});
 await page.route(/\/api\/worship-duty(\?.*)?$/,r=>r.fulfill({json:{memberId:'44444444-4444-4444-8444-000000000004',timezone:'America/Los_Angeles',
  now:'2026-12-15T20:00:00+00:00',manageDepartments:[],services:[],requests:[],daysOff:[],availabilityVersion:0,programs:[]}}));
 await page.reload();
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByText('Nothing scheduled today.').or(page.getByRole('heading',{name:'Schedule'})).first()).toBeVisible();
 await expect(page.getByRole('region',{name:'Services'})).toHaveCount(0);
});
