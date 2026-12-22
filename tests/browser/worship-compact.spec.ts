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
