import {test,expect} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
for(const width of [320,390,1280])test(`shared frame stays visible and opens authorized apps at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await openStudyRoute(page,{nowMinute:855});
 const nav=page.getByRole('navigation',{name:'Main navigation'}),header=page.getByRole('banner',{name:'Application header'});
 await expect(header).toContainText('Study Rooms');
 const heading=header.getByRole('link',{name:/Study Rooms/});
 expect(await heading.locator('strong').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 if(width===320){
  await page.emulateMedia({colorScheme:'dark'});
  await expect(page.locator('html')).toHaveAttribute('data-lvz-scheme','dark');
  const selected=page.getByRole('group',{name:'Resource type'}).getByRole('button',{pressed:true});
  await expect(selected).toHaveCSS('box-shadow',/inset/);
 }
 // December 2026 redesign: menu (drawer) on the left, search and apps on the right; the profile lives in the drawer.
 await header.getByRole('button',{name:'Open menu'}).click();
 const drawer=page.getByRole('dialog',{name:'Menu'});
 await expect(drawer.getByRole('link',{name:'My profile'})).toHaveText('FE');
 await page.keyboard.press('Escape');await expect(drawer).toBeHidden();
 await expect(nav.getByRole('button',{name:'Schedule',exact:true})).toHaveAttribute('aria-current','page');
 await nav.getByRole('button',{name:'Bookings',exact:true}).click();
 await expect(nav.getByRole('button',{name:'Bookings',exact:true})).toHaveAttribute('aria-current','page');
 await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
 for(const el of [nav,header]){const b=await el.boundingBox();expect(b!.y).toBeGreaterThanOrEqual(0);expect(b!.y+b!.height).toBeLessThanOrEqual(844);}
 const actions=nav.locator(':scope > button, :scope > a');
 await expect(actions).toHaveCount(4);
 expect(await actions.evaluateAll(items=>items.every(el=>el.getBoundingClientRect().height>=44))).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await header.getByRole('button',{name:'Open apps'}).click();
 await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toContainText('No apps are currently available');
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toBeHidden();
 await nav.getByRole('button',{name:'Schedule',exact:true}).click();
 await page.evaluate(()=>window.scrollTo(0,0));
 if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/shared-frame-${width}.png`,fullPage:true});
});
test('frame adapts to another module and remains on access-denied screens',async({page})=>{
 await page.goto('/display-operations-review');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(page.getByRole('banner')).toContainText('Church Display');
 await expect(nav.getByRole('button',{name:'Content',exact:true})).toBeVisible();
 await expect(nav.getByRole('button',{name:'Screens'})).toBeVisible();
 await nav.getByRole('button',{name:'More',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'More options'})).toBeVisible();
 await page.keyboard.press('Escape');await expect(nav.getByRole('button',{name:'More',exact:true})).toBeFocused();
});
test('avatar endpoint denies anonymous access without caching profile data',async({request})=>{
 const r=await request.get('/api/members/avatar');expect(r.status()).toBe(401);expect(r.headers()['cache-control']).toContain('no-store');expect(await r.json()).not.toHaveProperty('initials');
});
test('pill resource control sits above the dates in the content and respects reduced motion',async({page})=>{
 await page.setViewportSize({width:320,height:760});
 await openStudyRoute(page);
 const days=page.locator('.sr-day');await expect(days).toHaveCount(4);
 await expect(days.first()).toHaveAttribute('data-today','true');
 const dates=await days.evaluateAll(items=>items.map(el=>({day:el.getAttribute('data-date')!,special:el.getAttribute('data-special')})));
 for(const date of dates)expect(date.special).toBe(String([2,6].includes(new Date(date.day+'T12:00:00Z').getUTCDay())));
 const headerElement=page.getByRole('banner',{name:'Application header'});
 // The header stays compact; the resource pill control belongs to the planner content.
 await expect(page.locator('.sr-resource-tabs')).toHaveCount(1);
 await expect(headerElement.locator('.app-frame-header-content')).toHaveCount(0);
 const dateBox=await page.locator('.sr-date-window').boundingBox(),resourceBox=await page.locator('.sr-resource-tabs').boundingBox();
 expect(resourceBox!.y+resourceBox!.height).toBeLessThanOrEqual(dateBox!.y+1);expect(resourceBox!.height).toBeLessThanOrEqual(60);
 const header=await headerElement.boundingBox();expect(header!.x).toBe(0);expect(header!.width).toBe(320);
 // Rows may fade under the header's soft lower edge, but never under its buttons.
 const buttons=await headerElement.getByRole('button',{name:'Open menu'}).boundingBox();
 expect(resourceBox!.y).toBeGreaterThanOrEqual(buttons!.y+buttons!.height);
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await page.locator('.app-frame-pill').evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
 expect(await days.first().evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('none');
});
test('four-date groups advance through longer authorized booking windows',async({page})=>{
 const {demoSchedule,addDay,vegasDay}=await import('../../lib/study-rooms/domain');
 const today=vegasDay();
 await page.route('**/api/study-rooms?**',r=>{const day=new URL(r.request().url()).searchParams.get('day')??today;return r.fulfill({json:{...demoSchedule(day,today),day,horizon:9}});});
 await page.goto('/modules/study-rooms');
 await expect(page.locator('.sr-day')).toHaveCount(4);
 for(let i=1;i<=4;i++){await page.getByRole('button',{name:'Next day',exact:true}).click();await expect(page.locator('.sr-day[aria-pressed="true"]')).toHaveAttribute('data-date',addDay(today,i));}
 await expect(page.locator('.sr-day').first()).toHaveAttribute('data-date',addDay(today,4));
 await page.locator('.sr-day').last().click();
 await expect(page.locator('.sr-day[aria-pressed="true"]')).toHaveAttribute('data-date',addDay(today,7));
 await page.getByRole('button',{name:'Next day',exact:true}).click();
 await expect(page.locator('.sr-day')).toHaveCount(1);
 await expect(page.getByRole('button',{name:'Next day',exact:true})).toBeDisabled();
});

test('a late avatar response cannot restore the member header after a newer sign-out',async({page})=>{
 await page.addInitScript(()=>{
  const fetch=window.fetch.bind(window);
  let first=true;
  window.fetch=async(input,options)=>{
   if(input!=='/api/members/avatar')return fetch(input,options);
   if(!first)return new Response(null,{status:401});
   first=false;
   document.documentElement.dataset.avatarPending='true';
   // Return the older answer even after cancellation to exercise the response-order guard.
   return new Promise<Response>(resolve=>window.addEventListener('finish-old-avatar',()=>{
    resolve(Response.json({initials:'OLD'}));
   },{once:true}));
  };
 });
 await page.goto('/appearance');
 await expect(page.locator('html')).toHaveAttribute('data-avatar-pending','true');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 const banner=page.getByRole('banner');
 await expect(banner.getByRole('link',{name:'Sign in'})).toBeVisible();
 await page.evaluate(async()=>{
  window.dispatchEvent(new Event('finish-old-avatar'));
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
 });
 await expect(banner.getByRole('link',{name:'Sign in'})).toBeVisible();
 await expect(banner.getByRole('link',{name:'My profile'})).toHaveCount(0);
});
test('a signed-out visitor on an unknown address never sees the member bar (hm-p01)',async({page})=>{
 await page.goto('/no-such-page-here');
 const banner=page.getByRole('banner');
 await expect(banner.getByRole('link',{name:'Sign in'})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Open menu'})).toHaveCount(0);
});
test('a signed-in member on an unknown address keeps the member bar',async({page})=>{
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.goto('/no-such-page-here');
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My Week'})).toHaveAttribute('href','/members?view=week');
 await expect(page.getByRole('banner').getByRole('link',{name:'Sign in'})).toHaveCount(0);
});

test('moving between pages reuses the member answer and coming back to the tab asks again',async({page})=>{
 let asked=0;
 await page.route('**/api/members/avatar',r=>{asked++;return r.fulfill({json:{initials:'FE'}});});
 await page.goto('/appearance');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect.poll(()=>asked).toBe(1);
 await page.evaluate(()=>window.history.pushState(null,'','/no-such-page-here'));
 await expect(page.locator('.app-frame')).toHaveAttribute('data-route','/no-such-page-here');
 await expect(nav).toBeVisible();
 await page.waitForTimeout(300);
 expect(asked).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect.poll(()=>asked).toBe(2);
 // A sign-in page forgets the answer, so the next member page asks again.
 await page.evaluate(()=>window.history.pushState(null,'','/sign-in'));
 await expect(page.locator('.app-frame')).toHaveAttribute('data-route','/sign-in');
 await page.evaluate(()=>window.history.pushState(null,'','/appearance'));
 await expect.poll(()=>asked).toBe(3);
});

test('core controls stay compact without changing themed pages',async({page})=>{
 await page.setViewportSize({width:320,height:760});
 for(const path of ['/mothers-love/expressions','/concert/rsvp']){
  await page.goto(path);
  const themed=page.locator('.app-frame');
  await expect(themed).toHaveAttribute('data-route',path);
  expect(await themed.getAttribute('data-lvz-compact')).toBeNull();
  expect(await themed.evaluate(el=>getComputedStyle(el).getPropertyValue('--lvz-row-height'))).toBe('');
 }
 await page.goto('/install');
 const frame=page.locator('.app-frame');
 await expect(frame).toHaveAttribute('data-lvz-compact','true');
 expect(await frame.evaluate(el=>getComputedStyle(el).getPropertyValue('--lvz-row-height').trim())).toBe('46px');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
