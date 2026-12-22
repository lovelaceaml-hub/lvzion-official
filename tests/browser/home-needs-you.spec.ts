// Home's Needs you list and My Week line (plan hm-d01 a, hm-f09) with the fictional week from my-week-fixture.ts.
import {expect,test} from '@playwright/test';
import {openMyWeek} from './my-week-fixture';

test('Home leads with what needs this member, each with one action, and a line for the week',async({page})=>{
 await openMyWeek(page);
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 const needs=page.getByRole('region',{name:'Needs you'});
 await expect(needs).toContainText('Confirm you are hosting');
 await expect(needs).toContainText('Can you cover');
 await expect(needs).not.toContainText('Fictional Member');
 await expect(page.getByRole('button',{name:/^My Week/})).toContainText('3 duties');
 await page.screenshot({path:'test-results/home-needs-you.png'});
 await needs.getByRole('button',{name:/Can you cover/}).click();
 await expect(page.getByRole('heading',{name:'My Week',level:1})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('with nothing of their own, only the open duty they are trained for is listed',async({page})=>{
 await openMyWeek(page,{variant:'empty'});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('button',{name:/^My Week/})).toBeVisible();
 const needs=page.getByRole('region',{name:'Needs you'});
 await expect(needs.getByRole('listitem')).toHaveCount(1);
 await expect(needs).toContainText('Can you cover');
});

test('a pinned announcement sits on one line above Needs you and opens Announcements',async({page})=>{
 await openMyWeek(page,{pinned:'Fictional pinned notice with a long title that still keeps to one line on a narrow phone screen'});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 const line=page.getByRole('button',{name:/Fictional pinned notice/});
 await expect(line).toContainText('Pinned announcement');
 await expect(page.getByText('Not pinned')).toHaveCount(0);
 const [lineBox,needsBox]=await Promise.all([line.boundingBox(),page.getByRole('region',{name:'Needs you'}).boundingBox()]);
 expect(lineBox!.y).toBeLessThan(needsBox!.y);
 await page.screenshot({path:'test-results/home-pinned.png'});
 const title=line.locator('strong');
 expect(await title.evaluate(e=>e.scrollWidth>e.clientWidth&&getComputedStyle(e).whiteSpace==='nowrap')).toBe(true);
 await page.route('**/modules/announcements',r=>r.fulfill({contentType:'text/html',body:'<title>Announcements</title>'}));
 await line.click();
 await expect(page).toHaveURL(/\/modules\/announcements$/);
});

test('without a pinned notice no announcement line shows',async({page})=>{
 await openMyWeek(page);
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('region',{name:'Needs you'})).toBeVisible();
 await expect(page.getByText('Pinned announcement')).toHaveCount(0);
});

test('an all-day item says All day on Home and in My Week',async({page})=>{
 await openMyWeek(page,{allDay:true});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 // Today’s next activity is the agenda entry itself, never a second tile.
 await expect(page.locator('.lvz-next')).toContainText('Fictional all-day item');
 await expect(page.getByText('Fictional all-day item',{exact:true})).toHaveCount(1);
 const row=page.locator('.lvz-activity',{hasText:'Fictional all-day item'});
 await expect(row).toContainText('All');await expect(row).toContainText('day');
 await page.screenshot({path:'test-results/home-all-day.png'});
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Week',exact:true}).click();
 await expect(page.locator('.mw-item',{hasText:'Fictional all-day item'})).toContainText('All day');
});

test('the sheep shows how many things need you, and never a stale count (hm-s01)',async({page})=>{
 await openMyWeek(page);
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('region',{name:'Needs you'})).toBeVisible();
 const sheep=page.locator('.wd-sheep-button');
 await expect(sheep.locator('.wd-sheep-count')).toHaveText('2');
 await expect(sheep).toHaveAttribute('aria-label',/2 things need you$/);
 await page.screenshot({path:'test-results/home-sheep-count.png'});
 // Browsing another week never changes the count.
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Week',exact:true}).click();
 await page.getByRole('button',{name:'Next week'}).click();
 await page.getByRole('button',{name:'Next week'}).click();
 await expect(sheep.locator('.wd-sheep-count')).toHaveText('2');
 // A stale count is never shown.
 await page.evaluate(()=>sessionStorage.setItem('lvz:needs-count',JSON.stringify({count:5,at:Date.now()-31*60*1000})));
 await page.evaluate(()=>window.dispatchEvent(new Event('lvz:needs-changed')));
 await expect(sheep.locator('.wd-sheep-count')).toHaveCount(0);
 // The count belongs to one member: the sign-in page forgets it, so the next member never sees it.
 await page.evaluate(()=>sessionStorage.setItem('lvz:needs-count',JSON.stringify({count:4,at:Date.now()})));
 await page.goto('/sign-in');
 await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('lvz:needs-count'))).toBeNull();
});

test('the sheep keeps its last count when the app feed failed to load (hm-s01)',async({page})=>{
 await openMyWeek(page);
 await page.route('**/api/members/experience',r=>r.fulfill({status:503,json:{error:'Unavailable'}}));
 await page.addInitScript(()=>sessionStorage.setItem('lvz:needs-count',JSON.stringify({count:3,at:Date.now()})));
 await page.reload();
 await expect(page.getByRole('button',{name:/^My Week/})).toBeVisible();
 await expect(page.locator('.wd-sheep-button .wd-sheep-count')).toHaveText('3');
});

test('one Apps sheet: pinning from the header saves favorites and Quick access follows (hm-p04)',async({page})=>{
 await openMyWeek(page);
 await page.locator('.lvz-period-tabs').getByRole('button',{name:'Today',exact:true}).click();
 let saved:unknown=null;
 await page.route('**/api/members/experience/favorites',async r=>{saved=r.request().postDataJSON();const ids=(saved as {moduleIds:string[]}).moduleIds;await r.fulfill({json:{favorites:ids,favoriteVersion:1}});});
 await page.getByRole('banner').getByRole('button',{name:'Open apps'}).click();
 const sheet=page.getByRole('dialog',{name:'Apps',exact:true});
 const row=sheet.locator('.lvz-app-row').filter({hasText:'Contacts'});
 await expect(row).toHaveCount(1);
 await expect(row.locator('small')).toHaveCount(0);
 const height=await row.evaluate(el=>el.getBoundingClientRect().height);
 expect(height).toBeGreaterThanOrEqual(44);
 expect(height).toBeLessThanOrEqual(52);
 await sheet.getByRole('button',{name:'Pin Contacts'}).click();
 await expect(sheet.getByRole('button',{name:'Unpin Contacts'})).toHaveAttribute('aria-pressed','true');
 expect(saved).toEqual({moduleIds:[expect.any(String)],expectedVersion:0});
 await sheet.getByRole('button',{name:'Close apps'}).click();
 await expect(page.locator('.lvz-favorite-grid .lvz-favorite-item')).toHaveText(['Contacts']);
 // Home's own "All apps" opens the same sheet.
 await page.getByRole('button',{name:'All apps'}).click();
 await expect(sheet).toBeVisible();
 await expect(sheet.getByRole('button',{name:/Pin Contacts$/})).toBeVisible();
});

test('an address ending ?apps=1 opens the Apps sheet once and tidies the address',async({page})=>{
 await openMyWeek(page);
 await page.goto('/members?apps=1');
 await expect(page.getByRole('dialog',{name:'Apps',exact:true})).toBeVisible();
 await expect(page).toHaveURL(/\/members$/);
});
