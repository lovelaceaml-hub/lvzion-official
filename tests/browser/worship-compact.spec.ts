import {test,expect} from '@playwright/test';
import {openWorship} from './worship-route-fixture';

for(const width of [320,390]){
 test(`Manage stays compact and keeps assignment actions at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:844});
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await openWorship(page,'manager');
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();
  const board=page.getByRole('region',{name:'Usher Sisters',exact:true});
  await expect(board.getByRole('button',{name:'Fill empty duties'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Fill gaps',exact:true})).toHaveCount(0);
  const row=board.getByRole('button',{name:/^Usher Front, .*: Empty$/}).first();
  await row.scrollIntoViewIfNeeded();
  if(width===320)await page.addStyleTag({content:'.wd-step-line{font-size:200%}'});
  const bounds=await row.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.height).toBeGreaterThanOrEqual(44);
  expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(board.getByRole('button',{name:'Assign',exact:true})).toBeVisible();
  await info.attach(`worship-compact-manage-${width}`,{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
 });
}

test('teaching duties open inside Worship Duty on a crowded phone',async({page},info)=>{
 await page.setViewportSize({width:320,height:740});
 await openWorship(page,'white');
 await page.goto('/worship-duty-preview?view=teaching');
 const path='/modules/worship-duty/guidance-teachers';
 await expect(page.getByRole('link',{name:'Guidance Teachers',exact:true})).toHaveAttribute('href',path);
 await expect(page.getByRole('link',{name:/Guidance Teacher 1/})).toHaveAttribute('href',/^\/modules\/worship-duty\/guidance-teachers\?date=\d{4}-\d{2}-\d{2}$/);
 await expect(page.getByText('No services this month')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await info.attach('teaching-duty',{body:await page.screenshot(),contentType:'image/png'});
 await page.route('**/api/guidance-teachers?*',r=>r.fulfill({json:{
  date:new URL(r.request().url()).searchParams.get('date'),viewerId:'11111111-1111-4111-8111-111111111111',
  canView:true,canManage:true,services:[]}}));
 await page.goto('/worship-duty-preview?view=teachers');
 await expect(page.getByRole('heading',{name:'Guidance Teachers',level:1})).toBeVisible();
 await expect(page.locator('main').getByRole('link',{name:'Worship Duty'})).toHaveAttribute('href','/modules/worship-duty');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();
 await expect(page.getByRole('button',{name:'Add worship service'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
