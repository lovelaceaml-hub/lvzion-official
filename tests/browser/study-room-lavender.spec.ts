import {studyPicker} from './study-picker';
import {test,expect,type Locator,type Page} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';

// Synthetic real-route checks for the Liquid Opal planner: pill resource control, planner card and floating tray.
// Colors and decorative effects are reviewed visually; these assertions protect access to the schedule.
async function box(locator:Locator){
 const value=await locator.boundingBox();
 expect(value).not.toBeNull();
 return value!;
}
async function capture(page:Page,name:string){
 if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/${name}.png`,fullPage:true});
}

test('the frosted header retains supported backdrop blur',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await openStudyRoute(page);
 test.skip(!await page.evaluate(()=>CSS.supports('backdrop-filter','blur(6px)')),'This browser does not support the unprefixed backdrop filter.');
 // December 2026 redesign: cards and the bottom bar are flat; only the header frosts what scrolls under it.
 for(const surface of [page.getByRole('banner',{name:'Application header'})]){
  await expect(surface).toBeVisible();
  // Inspect the loaded production CSS, not source declarations: minification
  // must retain a filter recognized by this browser alongside WebKit support.
  await expect(surface).not.toHaveCSS('backdrop-filter','none');
  await expect(surface).toHaveCSS('backdrop-filter',/blur\(/);
 }
});

for(const width of [320,390,1280]){
 const height=width>900?900:844;

 test(`pill resource control filters the grid and preserves the chosen date at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height});
  await openStudyRoute(page);
  const header=page.getByRole('banner',{name:'Application header'});
  const tabs=page.locator('.sr-resource-tabs');
  // Liquid Opal (Atlas study-availability): the pill control sits in the content, above the dates.
  await expect(tabs).toHaveCount(1);
  await expect(header.locator('.sr-resource-tabs')).toHaveCount(0);
  await expect(page.getByRole('main').locator('.sr-resource-tabs')).toHaveCount(1);
  await expect(tabs.getByRole('button')).toHaveCount(3);
  await expect(page.locator('.sr-day')).toHaveCount(4);
  await page.locator('.sr-day').nth(1).click();
  const selectedDate=await page.locator('.sr-day[aria-pressed="true"]').getAttribute('data-date');
  expect(selectedDate).toBeTruthy();
  for(const [label,columns] of [
   ['Whiteboards',['Time','Board 1','Board 2','Board 3','Board 4','Board 5']],
   ['TVs',['Time','TV 1','TV 2','TV 3']],
   ['Study rooms',['Time','Room 1','Room 2','Room 3','Room 4']],
  ] as const){
   await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(1);
   const tab=tabs.getByRole('button',{name:label,exact:true});
   await tab.click();
   await expect(tab).toHaveAttribute('aria-pressed','true');
   await expect(tabs.locator('[aria-pressed="true"]')).toHaveCount(1);
   await expect(page.locator('.sr-scroll').getByRole('columnheader')).toHaveText([...columns]);
   await expect(page.locator('.sr-day[aria-pressed="true"]')).toHaveAttribute('data-date',selectedDate!);
  }
  const [headerBox,tabsBox,datesBox,gridBox]=await Promise.all([
   box(header),box(tabs),box(page.locator('.sr-date-window')),box(page.locator('.sr-scroll')),
  ]);
  expect(tabsBox.y).toBeGreaterThanOrEqual(headerBox.y+headerBox.height-1);
  expect(tabsBox.y+tabsBox.height).toBeLessThanOrEqual(datesBox.y+1);
  expect(datesBox.y+datesBox.height).toBeLessThanOrEqual(gridBox.y+1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await capture(page,`opal-resource-tabs-${width}`);
 });

 test(`planner card stays usable beside the floating Reserve tray at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height});
  await openStudyRoute(page);
  const scroll=page.locator('.sr-scroll'),tray=page.locator('.sr-reserve-dock');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(scroll).toBeVisible();
  await expect(tray.getByRole('button',{name:'Reserve',exact:true})).toBeEnabled();
  const before=await box(scroll),beforeTop=await scroll.evaluate(el=>el.scrollTop);
  const openSlot=page.getByRole('button',{name:'Room 2, 11:00 AM, available',exact:true});
  await openSlot.click();
  await expect(openSlot).toHaveAttribute('aria-pressed','true');
  await expect(tray.locator('.sr-selection-summary')).toContainText('Room 2');
  await expect(tray.locator('.sr-selection-summary')).toContainText('11:00–11:30 AM');
  // Selecting never resizes or scrolls the planner.
  const after=await box(scroll);
  expect(Math.abs(after.y-before.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.height-before.height)).toBeLessThanOrEqual(1);
  expect(await scroll.evaluate(el=>el.scrollTop)).toBe(beforeTop);
  // The tray floats clear of the planner (below it on phones, in the side rail on wide screens) and clear of the tabs.
  const trayBox=await box(tray),navBox=await box(nav),appsBox=await box(nav.locator(':scope > button, :scope > a').first());
  if(width>=1100)expect(trayBox.x).toBeGreaterThanOrEqual(after.x+after.width-1);
  else{
   expect(trayBox.y).toBeGreaterThanOrEqual(after.y+after.height-1);
   expect(trayBox.x).toBeGreaterThanOrEqual(after.x-24);
   expect(trayBox.x+trayBox.width).toBeLessThanOrEqual(after.x+after.width+24);
  }
  // Computers (900px and wider) show the tabs as a header pill, so the tray stays below it and on screen.
  if(navBox.y<height/2){expect(trayBox.y).toBeGreaterThanOrEqual(navBox.y+navBox.height-1);expect(trayBox.y+trayBox.height).toBeLessThanOrEqual(height+1);}
  else expect(trayBox.y+trayBox.height).toBeLessThanOrEqual(Math.min(navBox.y,appsBox.y)+1);
  // The planner keeps a usable height on every supported phone.
  expect(after.height).toBeGreaterThanOrEqual(width>=1100?240:200);
  await capture(page,`opal-selected-tray-${width}`);

  // The final slot scrolls fully into the planner, and an ordinary click (no force) proves nothing covers it.
  await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);
  const finalSlot=page.getByRole('button',{name:'Room 2, 10:30 PM, available',exact:true});
  await expect(finalSlot).toBeInViewport({ratio:1});
  const finalBox=await box(finalSlot),headerRow=await box(scroll.getByRole('columnheader',{name:'Time',exact:true}));
  expect(finalBox.y).toBeGreaterThanOrEqual(headerRow.y+headerRow.height-1);
  expect(finalBox.y+finalBox.height).toBeLessThanOrEqual(after.y+after.height+1);
  await finalSlot.click();
  await expect(finalSlot).toHaveAttribute('aria-pressed','true');
  await expect(tray.locator('.sr-selection-summary')).toContainText('10:30–11:00 PM');
  await capture(page,`opal-last-slot-${width}`);
  await tray.getByRole('button',{name:'Reserve',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Reserve a resource'});
  await expect(dialog).toBeVisible();
  await expect(studyPicker(dialog,'Start')).toHaveText('10:30 PM');
  await expect(studyPicker(dialog,'End')).toHaveText('11:00 PM');
 });
}
