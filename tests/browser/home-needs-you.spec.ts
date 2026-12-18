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
