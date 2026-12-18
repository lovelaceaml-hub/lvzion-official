import {expect,test,type Page} from '@playwright/test';
import {openMyWeek} from './my-week-fixture';

const enabled=process.env.LVZ_TALK_MODERATION_ENABLED==='true';
const homeV1=process.env.LVZ_HOME_V1_BROWSER==='true';
const endpoint='**/api/talk/reports/count';
const needs=(page:Page)=>page.getByRole('region',{name:'Needs you',exact:true});
const reports=(page:Page)=>needs(page).getByRole('link',{name:/Talk reports/i});

test('Home mounts the scoped report count only when moderation is enabled',async({page},testInfo)=>{
 let reads=0;
 await page.setViewportSize(homeV1?{width:669,height:951}:{width:466,height:678});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route(endpoint,route=>{
  reads++;
  return route.fulfill({json:{openCount:2,reason:'Fictional excluded reason',reporter:{name:'Fictional excluded person'},text:'Fictional excluded post'}});
 });
 await openMyWeek(page,{waitForWeek:false});
 await expect(needs(page).getByText('Confirm you are hosting')).toBeVisible();
 if(!enabled){
  await expect(reports(page)).toHaveCount(0);
  expect(reads).toBe(0);
  return;
 }
 const link=reports(page);
 await expect(link).toHaveAttribute('href','/talk/reports');
 await expect(link).toContainText('2');
 await expect(page.getByText(/Fictional excluded/)).toHaveCount(0);
 expect(reads).toBeGreaterThan(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await link.focus();
 await expect(link).toBeFocused();
 await page.screenshot({path:testInfo.outputPath('home-talk-reports.png'),animations:'disabled'});
 await page.route('**/talk/reports',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fictional reports destination</title>'}));
 await link.press('Enter');
 await expect(page).toHaveURL('/talk/reports');
});

test.describe('with Talk moderation enabled',()=>{
 test.skip(!enabled,'Requires the isolated Talk moderation feature switch.');

 test('a count can be the only row and denial clears the section',async({page})=>{
  let status=200,openCount=2;
  await page.route(endpoint,route=>route.fulfill({status,json:{openCount}}));
  await openMyWeek(page,{variant:'empty',migrated:false,waitForWeek:false});
  await expect(reports(page)).toBeVisible();
  status=403;
  const denied=page.waitForResponse(response=>response.url().endsWith('/api/talk/reports/count')&&response.status()===403);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await denied;
  await expect(needs(page)).toBeHidden();

  status=200;
  openCount=0;
  const resolved=page.waitForResponse(response=>response.url().endsWith('/api/talk/reports/count')&&response.status()===200);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await resolved;
  await expect(needs(page)).toBeHidden();
 });

 test('unavailable reporting leaves ordinary Needs you usable',async({page})=>{
  await page.route(endpoint,route=>route.fulfill({status:503,json:{}}));
  const unavailable=page.waitForResponse(response=>response.url().endsWith('/api/talk/reports/count')&&response.status()===503);
  await openMyWeek(page,{waitForWeek:false});
  await unavailable;
  await expect(reports(page)).toHaveCount(0);
  await expect(needs(page).getByText('Confirm you are hosting')).toBeVisible();
 });
});
