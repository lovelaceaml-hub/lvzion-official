// Screenshots for the Worship Duty redesign PR. Runs only with LVZ_REDESIGN_SHOTS=<folder>:
// LVZ_REDESIGN_SHOTS=docs/design/redesign-2026-12/screenshots/lvz npx playwright test worship-redesign-shots --trace off
import {test,expect,type Page} from '@playwright/test';
import {openWorship} from './worship-route-fixture';
import {member,openGroupGoals} from './group-goals-route-fixture';
import type {Scenario} from './worship-fixture';

const dir=process.env.LVZ_REDESIGN_SHOTS;
test.skip(!dir,'Set LVZ_REDESIGN_SHOTS to a folder to capture the redesign screenshots.');
test.use({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});

const shot=(page:Page,name:string)=>page.screenshot({path:`${dir}/${name}.png`,animations:'disabled'});
// The sheep tucks away while a page scrolls; every shot waits until it is back at rest.
const settle=async(page:Page)=>{await page.waitForTimeout(700);await expect(page.locator('.wd-sheep-button')).not.toHaveAttribute('data-tucked','true',{timeout:3000});await page.waitForTimeout(400);};

for(const scheme of ['light','dark'] as const){
 test.describe(scheme,()=>{
  test.use({colorScheme:scheme});
  test(`tabs and bottom bar (${scheme})`,async({page})=>{
   await openWorship(page,'manager');
   const dock=page.getByRole('navigation',{name:'Main navigation'});
   await settle(page);await shot(page,`tab-my-duties-${scheme}`);
   await dock.locator('xpath=..').locator('.app-frame-nav').screenshot({path:`${dir}/bottom-bar-${scheme}.png`,animations:'disabled'});
   await dock.getByRole('button',{name:'Schedule',exact:true}).click();await settle(page);await shot(page,`tab-schedule-${scheme}`);
   await dock.getByRole('button',{name:'Manage',exact:true}).click();await settle(page);await shot(page,`tab-manage-${scheme}`);
   await page.locator('#wd-board').scrollIntoViewIfNeeded();await page.evaluate(()=>document.getElementById('wd-board')?.scrollIntoView({block:'start'}));
   await page.getByRole('list',{name:'Usher Sisters duties by service'}).getByRole('button',{name:/asked off$/}).first().click();await settle(page);await shot(page,`manage-steps-${scheme}`);
   await dock.getByRole('button',{name:'More',exact:true}).click();
   await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Presider'}).click();
   await expect(page.getByText('Preparation',{exact:true})).toBeVisible();await settle(page);await shot(page,`tab-presider-${scheme}`);
  });
  test(`sheep states (${scheme})`,async({page})=>{
   for(const state of ['white','info','check','warning','x','bell','sync'] as Scenario[]){
    await openWorship(page,state);await settle(page);
    const box=(await page.locator('.wd-sheep-button').boundingBox())!;
    await page.screenshot({path:`${dir}/sheep-${state}-${scheme}.png`,animations:'disabled',clip:{x:box.x-60,y:box.y-40,width:box.width+80,height:box.height+60}});
   }
   // Pink mail: Little answered after the member closed the sheet.
   await openWorship(page,'white',{askDelay:1500});
   await page.locator('.wd-sheep-button').click();
   await page.getByRole('dialog',{name:'Little Assistant'}).getByRole('button',{name:'Request a change'}).click();
   await page.getByRole('button',{name:'Close Little Assistant'}).click();
   await expect(page.locator('.wd-sheep-button')).toHaveAttribute('data-sheep','mail',{timeout:4000});await settle(page);
   const box=(await page.locator('.wd-sheep-button').boundingBox())!;
   await page.screenshot({path:`${dir}/sheep-mail-${scheme}.png`,animations:'disabled',clip:{x:box.x-60,y:box.y-40,width:box.width+80,height:box.height+60}});
  });
  test(`assistant (${scheme})`,async({page})=>{
   await openWorship(page,'warning',{askDelay:1500});
   await page.locator('.wd-sheep-button').click();
   const sheet=page.getByRole('dialog',{name:'Little Assistant'});
   await expect(sheet.getByRole('heading',{name:'What can I help with?'})).toBeVisible();await page.waitForTimeout(1200);
   await shot(page,`assistant-welcome-${scheme}`);
   await sheet.getByRole('button',{name:'Request a change'}).click();
   await expect(sheet.getByLabel('Little is on it!')).toBeVisible();await expect(sheet.locator('.wd-assist-status')).toHaveText('Little is on it!');await page.waitForTimeout(400);await shot(page,`assistant-thinking-${scheme}`);
   await expect(sheet.getByRole('button',{name:'Yes',exact:true})).toBeVisible();await page.waitForTimeout(1500);
   await shot(page,`assistant-yesno-${scheme}`);
   await sheet.getByRole('button',{name:'Yes',exact:true}).click();await expect(sheet.getByText('Done. Your leader has your request.')).toBeVisible();await page.waitForTimeout(1200);
   await shot(page,`assistant-saved-${scheme}`);
   await sheet.getByRole('button',{name:'History and a little update',exact:true}).click();
   const history=sheet.getByRole('region',{name:'History and a little update'});
   await history.getByText('Archive').click();await page.waitForTimeout(900);
   await shot(page,`assistant-history-archive-${scheme}`);
  });
  test(`drawer, picker and focused composer (${scheme})`,async({page})=>{
   await openWorship(page,'manager');
   await page.getByRole('button',{name:'Open menu'}).click();
   await expect(page.getByRole('dialog',{name:'Menu'}).getByRole('link',{name:'Study Rooms'})).toBeVisible();
   await expect(page.getByRole('dialog',{name:'Menu'}).getByRole('button',{name:/Usher on Saturday/})).toBeVisible();await page.waitForTimeout(700);
   await shot(page,`drawer-${scheme}`);
   await page.getByRole('dialog',{name:'Menu'}).getByRole('button',{name:/^What’s new/}).click();await page.waitForTimeout(500);
   await shot(page,`whats-new-${scheme}`);
   await page.keyboard.press('Escape');await page.keyboard.press('Escape');
   await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();
   await page.getByRole('button',{name:/\+ Service/}).click();
   await expect(page.getByRole('listbox',{name:'Service'})).toBeVisible();
   await page.getByRole('listbox',{name:'Service'}).scrollIntoViewIfNeeded();await page.waitForTimeout(500);
   await shot(page,`picker-${scheme}`);
   await page.keyboard.press('Escape');
   await page.locator('.wd-sheep-button').click();
   await page.getByRole('textbox',{name:'Ask Little'}).fill('Can I swap with someone on Saturday?');await page.waitForTimeout(900);
   await shot(page,`assistant-composer-focused-${scheme}`);
  });
  test(`list page with pinned primary action (${scheme})`,async({page})=>{
   const gg=await openGroupGoals(page,{as:member.isla});
   try{
    await page.getByRole('tab',{name:'Goals',exact:true}).click();
    await expect(page.getByRole('button',{name:'New goal'})).toBeVisible();await page.waitForTimeout(900);
    await shot(page,`list-goals-${scheme}`);
   }finally{await gg.close();}
  });
  test(`assistant limit reached (${scheme})`,async({page})=>{
   await openWorship(page,'white',{remaining:0});
   await page.locator('.wd-sheep-button').click();
   await expect(page.getByText('That’s all 30 questions for today')).toBeVisible();await page.waitForTimeout(1200);
   await shot(page,`assistant-limit-${scheme}`);
  });
 });
}
test.describe('desktop',()=>{
 test.use({viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false});
 for(const scheme of ['light','dark'] as const)test(`desktop ${scheme}`,async({page})=>{
  await page.emulateMedia({colorScheme:scheme});
  await openWorship(page,'manager');
  await page.getByRole('navigation',{name:'Worship workspace sections'}).getByRole('button',{name:'Schedule'}).click();
  await page.waitForTimeout(800);
  await page.screenshot({path:`${dir}/desktop-schedule-${scheme}.png`,animations:'disabled'});
  await page.getByRole('navigation',{name:'Worship workspace sections'}).getByRole('button',{name:'Manage'}).click();await page.waitForTimeout(1500);
  await page.screenshot({path:`${dir}/desktop-manage-home-${scheme}.png`,animations:'disabled'});
  await page.evaluate(()=>document.getElementById('wd-board')?.scrollIntoView({block:'start'}));
  await page.getByRole('table').getByRole('button',{name:/^Actions for Usher Door/}).first().click();await page.waitForTimeout(800);
  await page.screenshot({path:`${dir}/desktop-manage-table-${scheme}.png`,animations:'disabled'});
  await page.goto('/appearance');await page.waitForTimeout(900);
  await page.screenshot({path:`${dir}/desktop-header-pill-${scheme}.png`,animations:'disabled'});
 });
});
