import {test,expect,type Page} from '@playwright/test';
import {openWorship} from './worship-route-fixture';

const month=(time:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).format(time);
async function openSchedule(page:Page){
 await openWorship(page,'guidance');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Schedule',exact:true}).click();
 if(month(Date.now()+4*86_400_000)!==month(Date.now()))await page.getByRole('button',{name:'Next month'}).click();
 const group=page.locator('.wdb-dept').filter({hasText:'Guidance Teachers'});
 await expect(group.getByRole('listitem')).toHaveCount(4);
 return {
  calendar:page.locator('.wdb-list-pane'),roster:page.locator('.wdb-item-pane'),
  day:page.locator('.wdb-cell[aria-pressed="true"]'),group,
 };
}

for(const [width,height,split] of [[320,760,false],[390,844,false],[466,678,false],[669,951,true],[951,669,true]] as const){
 test(`Schedule fits the calendar and Guidance roster at ${width}×${height}`,async({page})=>{
  await page.setViewportSize({width,height});
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  const {calendar,roster,day,group}=await openSchedule(page);
  if(width===320)await page.addStyleTag({content:'.wdb-team li,.wdb-grid abbr{font-size:200%}'});
  const [left,right]=await Promise.all([calendar.boundingBox(),roster.boundingBox()]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  expect(Math.abs(right!.y-left!.y)<2).toBe(split);
  if(split)expect(right!.x).toBeGreaterThanOrEqual(left!.x+left!.width-1);
  else expect(Math.abs(right!.width-left!.width)).toBeLessThan(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await day.focus();
  await page.keyboard.press('Enter');
  await expect(group.getByText('Small Sanctuary #2')).toBeVisible();
 });
}

test('Little leaves one usable Schedule column and preserves the selected day',async({page},info)=>{
 await page.setViewportSize({width:669,height:951});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 const {calendar,roster,day,group}=await openSchedule(page);
 const selected=await day.getAttribute('aria-label');
 await page.locator('.wd-sheep-button').click();
 const panel=page.locator('dialog.wd-assist');
 await expect(panel).toHaveAttribute('data-beside','true');
 await expect(page.locator('html')).toHaveAttribute('data-lvz-beside','true');
 const [list,item,little]=await Promise.all([calendar.boundingBox(),roster.boundingBox(),panel.boundingBox()]);
 expect(item!.y).toBeGreaterThanOrEqual(list!.y+list!.height);
 expect(Math.abs(item!.width-list!.width)).toBeLessThan(2);
 expect(Math.max(item!.x+item!.width,list!.x+list!.width)).toBeLessThanOrEqual(little!.x+1);
 await day.focus();
 await page.keyboard.press('Enter');
 await expect(group.getByText('Main Sanctuary #1')).toBeVisible();
 await group.scrollIntoViewIfNeeded();
 await info.attach('worship-schedule-beside-little',{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
 await panel.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(page.locator('html')).not.toHaveAttribute('data-lvz-beside','true');
 await expect(day).toHaveAttribute('aria-label',selected!);
 expect((await roster.boundingBox())!.x).toBeGreaterThanOrEqual((await calendar.boundingBox())!.x+(await calendar.boundingBox())!.width-1);
});
