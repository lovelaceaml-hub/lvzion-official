// Worship Duty redesign and Little Assistant on the local preview route. /api/worship-duty and
// /api/assistant are answered here with fictional data (worship-fixture.ts); nothing reaches a server.
import {test,expect,type Page} from '@playwright/test';
import type {Scenario} from './worship-fixture';
import {openWorship} from './worship-route-fixture';

const sheep=(page:Page)=>page.locator('.wd-sheep-button');
const assistant=(page:Page)=>page.getByRole('dialog',{name:'Little Assistant'});

test.describe('sheep notification button',()=>{
 const states:[Scenario,string,string][]=[
  ['white','white','Ask Little Assistant'],
  ['info','info','Ask Little Assistant: you have a new duty'],
  ['check','check','Ask Little Assistant: your request was approved'],
  ['warning','warning','Ask Little Assistant: 2 change requests waiting'],
  ['x','x','Ask Little Assistant: a duty needs a replacement'],
  ['bell','bell','Ask Little Assistant: you serve tomorrow'],
  ['sync','sync','Ask Little Assistant: one of your duties changed'],
 ];
 for(const [scenario,state,label] of states)test(`${state} sheep and its label`,async({page})=>{
  await openWorship(page,scenario);
  await expect(sheep(page)).toHaveAttribute('data-sheep',state);
  await expect(page.getByRole('button',{name:label,exact:true})).toBeVisible();
  await expect(sheep(page).locator('img')).toHaveAttribute('src',`/sheep/${state}.webp`);
  // Colored sheep pulse a ring in their color; the white sheep only floats.
  const ring=await sheep(page).locator('.wd-sheep-ring').evaluate(el=>getComputedStyle(el).animationName);
  expect(ring).toBe(state==='white'?'none':'wd-ping');
 });

 test('opening the assistant and closing it clears seen items but not leader items',async({page})=>{
  await openWorship(page,'info');
  await sheep(page).click();
  await expect(assistant(page).getByText('You have a new duty')).toBeVisible();
  await assistant(page).getByRole('button',{name:'Close Little Assistant'}).click();
  await expect(sheep(page)).toHaveAttribute('data-sheep','white');
 });

 test('a what’s new item goes straight to its place',async({page})=>{
  await openWorship(page,'warning');
  await sheep(page).click();
  await assistant(page).getByRole('button',{name:/2 change requests waiting/}).click();
  await expect(assistant(page)).toBeHidden();
  await expect(page.getByRole('heading',{name:'Manage',level:1})).toBeVisible();
  await expect(sheep(page)).toHaveAttribute('data-sheep','warning');
 });

 test('motion stops under Reduce Motion',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await openWorship(page,'warning');
  const names=await sheep(page).evaluate(el=>[...el.querySelectorAll('*')].map(n=>getComputedStyle(n).animationName));
  expect(names.every(n=>n==='none')).toBe(true);
  await sheep(page).click();
  const sheet=await assistant(page).evaluate(el=>[el,...el.querySelectorAll('*')].map(n=>getComputedStyle(n).animationName).filter(n=>n!=='none'));
  expect(sheet).toEqual([]);
 });
});

test('icon-only 4-tab bar with one sliding pill and accessible names',async({page})=>{
 await openWorship(page,'manager');
 const dock=page.getByRole('navigation',{name:'Main navigation'});
 for(const name of ['Schedule','My Duties','Manage','More'])await expect(dock.getByRole('button',{name,exact:true})).toBeVisible();
 await expect(dock.getByRole('button')).toHaveCount(4);
 await expect(page.getByRole('banner').getByRole('button',{name:'Open apps'})).toBeVisible();
 // Names are visually hidden, not removed.
 const labelWidth=await dock.getByRole('button',{name:'Schedule',exact:true}).locator('span').evaluate(el=>el.getBoundingClientRect().width);
 expect(labelWidth).toBeLessThanOrEqual(1);
 await expect(dock.getByRole('button',{name:'My Duties',exact:true})).toHaveAttribute('aria-current','page');
 const pill=dock.locator('.app-frame-pill');
 const before=await pill.evaluate(el=>getComputedStyle(el).transform);
 await dock.getByRole('button',{name:'Schedule',exact:true}).click();
 await expect(dock.getByRole('button',{name:'Schedule',exact:true})).toHaveAttribute('aria-current','page');
 await expect(page.getByRole('heading',{name:'Schedule',level:1})).toBeVisible();
 await expect.poll(()=>pill.evaluate(el=>getComputedStyle(el).transform)).not.toBe(before);
 // The phone hides the in-page section pills; the dock carries them.
 await expect(page.getByRole('navigation',{name:'Worship workspace sections'})).toBeHidden();
 // Presider sits under More and lights it.
 await dock.getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Presider'}).click();
 await expect(page.getByRole('heading',{name:'Presider',level:1})).toBeVisible();
 await expect(dock.getByRole('button',{name:'More',exact:true})).toHaveAttribute('aria-current','page');
});

test('assistant: welcome, question, Yes saves and No does not',async({page})=>{
 const mock=await openWorship(page,'white');
 await sheep(page).click();
 const sheet=assistant(page);
 await expect(sheet.getByRole('heading',{name:'What can I help with?'})).toBeVisible();
 await expect(sheet.getByText('30 questions left today')).toBeVisible();
 await sheet.getByRole('button',{name:'Request a change'}).click();
 await expect(sheet.getByLabel('Little is on it!')).toBeVisible();
 await expect(sheet.getByText('Little is on it!',{exact:true})).toBeVisible();
 await expect(sheet.getByRole('group',{name:/Confirm: Ask your leader/})).toBeVisible();
 await expect(sheet.getByText('29 questions left today')).toBeVisible();
 const loads=mock.workspaceLoads;
 await sheet.getByRole('button',{name:'Yes',exact:true}).click();
 await expect(sheet.getByText('Done. Your leader has your request.')).toBeVisible();
 await expect(sheet.getByText('Saved',{exact:true})).toBeVisible();
 expect(mock.confirms).toEqual([{proposalId:'p1',answer:'yes'}]);
 await expect.poll(()=>mock.workspaceLoads).toBeGreaterThan(loads);

 await sheet.getByRole('textbox',{name:'Ask Little'}).fill('Take me off Sunday too');
 await sheet.getByRole('button',{name:'Send message'}).click();
 await expect(sheet.getByRole('button',{name:'No',exact:true})).toBeVisible();
 await sheet.getByRole('button',{name:'No',exact:true}).click();
 await expect(sheet.getByText('Okay, I did not send it.')).toBeVisible();
 await expect(sheet.getByText('Not sent',{exact:true})).toBeVisible();
 expect(mock.confirms[1]).toEqual({proposalId:'p2',answer:'no'});
 expect(mock.asks).toEqual(['Request a change','Take me off Sunday too']);
});

test('assistant: friendly state when today’s questions are used',async({page})=>{
 await openWorship(page,'white',{remaining:1,limitOnAsk:true});
 await sheep(page).click();
 const sheet=assistant(page);
 await expect(sheet.getByText('1 question left today')).toBeVisible();
 await sheet.getByRole('button',{name:'When am I serving next?'}).click();
 await expect(sheet.getByText('That’s all 30 questions for today')).toBeVisible();
 await expect(sheet.getByRole('textbox',{name:'Ask Little'})).toHaveCount(0);
});

test('assistant: history shows the last 3 days and an archive that can be reopened',async({page})=>{
 await openWorship(page,'white');
 await sheep(page).click();
 const sheet=assistant(page);
 await sheet.getByRole('button',{name:'History and a little update',exact:true}).click();
 const history=sheet.getByRole('region',{name:'History and a little update'});
 await expect(history.getByRole('heading',{name:'Last 3 days'})).toBeVisible();
 await expect(history.getByRole('button',{name:/A little reminder.*You serve Saturday/})).toBeVisible();
 await expect(history.getByRole('button',{name:/A little update.*Your request is waiting/})).toBeVisible();
 await expect(history.getByRole('button',{name:/Usher on Saturday/})).toBeVisible();
 await expect(history.getByRole('button',{name:/Song ideas/})).toBeHidden();
 await history.getByText('Archive').click();
 await history.getByRole('button',{name:/Song ideas for the feast/}).click();
 await expect(sheet.getByText('Can you mark Dec 24 as a day I can’t serve?')).toBeVisible();
 await expect(sheet.getByRole('button',{name:'Yes',exact:true})).toBeVisible();
});

test('assistant: neutral state when it is not turned on',async({page})=>{
 await openWorship(page,'white',{disabled:true});
 await sheep(page).click();
 await expect(assistant(page).getByRole('heading',{name:'Little Assistant is not turned on yet'})).toBeVisible();
});
