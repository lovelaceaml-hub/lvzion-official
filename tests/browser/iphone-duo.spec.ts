import {test,expect,type Page} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
/*
 * iPhone Duo layouts (docs/design/iphone-duo/README.md). Sizes are the Duo's screens in points: outer 466 x 678,
 * inner 669 x 951 (third-party measurements; Apple publishes inches and pixels only). Chromium cannot fake the
 * Dynamic Island's side inset, so the outer display is checked upright (bottom bar, like an ordinary phone) and
 * sideways (side rail); the inset-driven rail on the upright outer display is covered by railSide's rule.
 */
async function open(page:Page){
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await openStudyRoute(page,{nowMinute:855});
 return {frame:page.locator('.app-frame'),nav:page.getByRole('navigation',{name:'Main navigation'}),header:page.getByRole('banner',{name:'Application header'})};
}
async function noSideScroll(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
for(const [name,width,height] of [['outer display upright',466,678],['inner display upright',669,951]] as const)
 test(`${name} keeps the bottom bar`,async({page})=>{
  await page.setViewportSize({width,height});
  const {frame,nav}=await open(page);
  await expect(frame).not.toHaveAttribute('data-rail',/./);
  const box=(await nav.boundingBox())!;
  expect(box.width).toBe(width);expect(box.y+box.height).toBeLessThanOrEqual(height);expect(box.y).toBeGreaterThan(height/2);
  await noSideScroll(page);
 });
for(const [name,width,height] of [['outer display sideways',678,466],['inner display sideways',951,669]] as const)
 test(`${name} moves the tabs to a side rail`,async({page})=>{
  await page.setViewportSize({width,height});
  const {frame,nav,header}=await open(page);
  await expect(frame).toHaveAttribute('data-rail','right');
  const bar=(await nav.boundingBox())!;
  expect(bar.x+bar.width).toBeCloseTo(width,0);expect(bar.width).toBeLessThanOrEqual(80);expect(bar.height).toBeCloseTo(height,0);
  const items=nav.locator(':scope > button, :scope > a');await expect(items).toHaveCount(4);
  const boxes=await items.evaluateAll(list=>list.map(el=>el.getBoundingClientRect().toJSON()));
  for(let i=1;i<boxes.length;i++){expect(boxes[i].y).toBeGreaterThan(boxes[i-1].y);expect(boxes[i].x).toBeCloseTo(boxes[0].x,0);}
  for(const b of boxes)expect(b.height).toBeGreaterThanOrEqual(44);
  // The grey pill sits behind the current tab, and moves down the rail with it.
  const pillAt=()=>page.locator('.app-frame-pill').evaluate(el=>el.getBoundingClientRect().toJSON());
  const current=nav.locator('[aria-current="page"]');
  await expect.poll(async()=>Math.abs((await pillAt()).y-(await current.boundingBox())!.y)).toBeLessThan(2);
  await nav.getByRole('button',{name:'Bookings',exact:true}).click();
  await expect(nav.getByRole('button',{name:'Bookings',exact:true})).toHaveAttribute('aria-current','page');
  await expect.poll(async()=>Math.abs((await pillAt()).y-(await nav.getByRole('button',{name:'Bookings',exact:true}).boundingBox())!.y)).toBeLessThan(2);
  // Header buttons and page content stay clear of the rail.
  const apps=(await header.getByRole('button',{name:'Open apps'}).boundingBox())!;
  expect(apps.x+apps.width).toBeLessThanOrEqual(bar.x+1);
  const content=(await page.locator('.app-frame-content').boundingBox())!;
  expect(content.x+content.width).toBeLessThanOrEqual(bar.x+1);
  await noSideScroll(page);
  if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/duo-${width}x${height}.png`});
 });
test('a computer screen of the same size keeps the header pill, not the rail',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,viewport:{width:951,height:669},hasTouch:false,isMobile:false}),page=await context.newPage();
 const {frame,nav}=await open(page);
 await expect(frame).not.toHaveAttribute('data-rail',/./);
 expect((await nav.boundingBox())!.y).toBeLessThan(100);
 await context.close();
});
