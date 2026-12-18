import {expect,test,type Page} from '@playwright/test';
import {openMyWeek} from './my-week-fixture';

const homeV1=process.env.LVZ_HOME_V1_BROWSER==='true';
const talkV2=process.env.LVZ_TALK_V2_ENABLED==='true';
const endpoint='**/api/talk/activity/view';
const row=(page:Page)=>page.getByRole('link',{name:'Activity',exact:true});
const needs=(page:Page)=>page.getByRole('region',{name:'Needs you'});
const isBefore=async(page:Page,first:string,second:string)=>page.evaluate(([a,b])=>{
 const left=document.querySelector(a),right=document.querySelector(b);
 return Boolean(left&&right&&(left.compareDocumentPosition(right)&Node.DOCUMENT_POSITION_FOLLOWING));
},[first,second]);

test('Home requests Activity only when both server flags are enabled',async({page})=>{
 let reads=0;
 await page.route(endpoint,route=>{
  reads++;
  return route.fulfill({json:{talkAvailable:true,items:[],hasMore:false}});
 });
 await openMyWeek(page,{waitForWeek:false});
 await expect(needs(page)).toBeVisible();
 if(homeV1&&talkV2){
  await expect(row(page)).toHaveAttribute('href','/talk/activity');
  await expect(needs(page).getByRole('link',{name:'Activity',exact:true})).toHaveCount(0);
  expect(await isBefore(page,'.lvz-needs','.lvz-talk-activity-entry')).toBe(true);
  expect(await isBefore(page,'.lvz-talk-activity-entry','.lvz-week-entry')).toBe(true);
  await row(page).focus();
  await expect(row(page)).toBeFocused();
  expect(reads).toBeGreaterThan(0);
 }else{
  await expect(row(page)).toHaveCount(0);
  await expect(page.locator('.lvz-talk-activity-entry')).toHaveCount(0);
  expect(reads).toBe(0);
 }
});

test.describe('Home Activity eligibility',()=>{
 test.skip(!homeV1||!talkV2,'Run with both Home v1 and Talk v2 enabled.');

 test('revoked access clears a previously visible Activity entry',async({page})=>{
  let status=200;
  await page.route(endpoint,route=>route.fulfill({status,json:{talkAvailable:true,items:[],hasMore:false}}));
  await openMyWeek(page,{waitForWeek:false});
  await expect(row(page)).toBeVisible();
  status=403;
  const denied=page.waitForResponse(response=>response.url().endsWith('/api/talk/activity/view')&&response.status()===403);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await denied;
  await expect(row(page)).toHaveCount(0);
  await expect(page.locator('.lvz-talk-activity-entry')).toBeHidden();
  await expect(needs(page)).toBeVisible();
 });

 for(const status of [404,503,200]){
  test(`unavailable Activity (${status}) leaves no empty card and preserves Needs you`,async({page})=>{
   await page.route(endpoint,route=>route.fulfill({status,json:{talkAvailable:false,items:[],hasMore:false}}));
   const checked=page.waitForResponse(response=>response.url().endsWith('/api/talk/activity/view')&&response.status()===status);
   await openMyWeek(page,{waitForWeek:false});
   await checked;
   await expect(row(page)).toHaveCount(0);
   await expect(page.locator('.lvz-talk-activity-entry')).toBeHidden();
   await expect(needs(page)).toBeVisible();
  });
 }

 test('My Week and Notifications do not request Home Activity',async({page})=>{
  let reads=0;
  await page.route(endpoint,route=>{
   reads++;
   return route.fulfill({json:{talkAvailable:true,items:[],hasMore:false}});
  });
  await openMyWeek(page,{path:'/members?view=week',waitForWeek:false});
  await expect(page.getByRole('heading',{name:'My Week',level:1})).toBeVisible();
  await page.goto('/members?view=notifications');
  await expect(page.getByRole('heading',{name:'Notifications',level:1})).toBeVisible();
  await expect(page.locator('.lvz-talk-activity-entry')).toHaveCount(0);
  expect(reads).toBe(0);
 });
});
