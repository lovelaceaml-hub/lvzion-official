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
 await expect.poll(()=>mock.confirms).toEqual([{proposalId:'p1',answer:'yes'}]);
 await expect(sheet.getByText('Done. Your leader has your request.')).toBeVisible();
 await expect(sheet.getByText('Saved',{exact:true})).toBeVisible();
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
 await sheet.getByRole('button',{name:'Chat history',exact:true}).click();
 const history=sheet.getByRole('region',{name:'Chat history'});
 await expect(history.getByRole('heading',{name:'Last 3 days'})).toBeVisible();
 await expect(history.getByRole('button',{name:/Reminder.*You serve Saturday/})).toBeVisible();
 await expect(history.getByRole('button',{name:/Update.*Your request is waiting/})).toBeVisible();
 await expect(history.getByRole('button',{name:/Usher on Saturday/})).toBeVisible();
 await expect(history.getByRole('button',{name:/Song ideas/})).toBeHidden();
 await history.getByText('Archive').click();
 await history.getByRole('button',{name:/Song ideas for the feast/}).click();
 await expect(sheet.getByText('Can you mark Dec 24 as a day I can’t serve?')).toBeVisible();
 await expect(sheet.getByRole('button',{name:'Yes',exact:true})).toBeVisible();
});

test('assistant: history owns focus and Escape closes the options before the sheet',async({page})=>{
 await openWorship(page,'white');
 await sheep(page).click();
 const sheet=assistant(page);
 const opener=sheet.getByRole('button',{name:'Chat history',exact:true});
 await opener.click();
 const close=sheet.getByRole('button',{name:'Close history'});
 await expect(close).toBeFocused();
 await expect(sheet.locator('.wd-assist-composer')).toHaveJSProperty('inert',true);
 await sheet.locator('#wd-assist-message').evaluate(el=>el.focus());
 await expect(close).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(opener).toBeFocused();
 const options=sheet.getByRole('button',{name:'Attachments and suggestions'});
 await options.click();
 await expect(sheet.getByRole('button',{name:'Attach image or file'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(options).toBeFocused();
 await expect(sheet.getByRole('button',{name:'Attach image or file'})).toHaveCount(0);
 await expect(sheet.getByRole('textbox',{name:'Ask Little'})).toBeVisible();
});

test('assistant: an invalid replacement keeps the selected attachment and its disclosure',async({page})=>{
 await openWorship(page,'white');
 await sheep(page).click();
 const sheet=assistant(page);
 const file=sheet.locator('input[type=file]');
 await file.setInputFiles({name:'Fictional schedule.txt',mimeType:'text/plain',buffer:Buffer.from('Demo schedule')});
 await file.setInputFiles({name:'unsupported.bin',mimeType:'application/octet-stream',buffer:Buffer.from('Example')});
 await expect(sheet.getByRole('alert')).toContainText('Choose a photo or a PDF');
 await expect(sheet.getByText('Fictional schedule.txt')).toBeVisible();
 const disclosure=sheet.getByText(/The file goes to OpenAI/);
 await expect(disclosure).toBeVisible();
 expect(await disclosure.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
 await expect(sheet.getByRole('button',{name:'Send message'})).toHaveAccessibleDescription(/The file goes to OpenAI/);
 await expect(sheet.getByRole('button',{name:'Send message'})).toBeEnabled();
 await sheet.getByRole('button',{name:'Remove attachment'}).click();
 await expect(sheet.getByRole('alert')).toHaveCount(0);
 await expect(sheet.getByRole('button',{name:'Send message'})).toBeDisabled();
});

test('assistant: neutral state when it is not turned on',async({page})=>{
 await openWorship(page,'white',{disabled:true});
 await sheep(page).click();
 await expect(assistant(page).getByRole('heading',{name:'Little Assistant is not turned on yet'})).toBeVisible();
});

test.describe('Manage board',()=>{
 const manage=async(page:Page)=>{await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();await expect(page.getByRole('heading',{name:'Usher Sisters',level:2}).last()).toBeVisible();};
 const steps=(page:Page)=>page.getByRole('list',{name:'Usher Sisters duties by service'});
 test('rows open and close to show their actions',async({page})=>{
  await openWorship(page,'manager');await manage(page);
  const row=steps(page).getByRole('button',{name:/^Usher Front, .*: Empty$/}).first();
  await expect(row).toHaveAttribute('aria-expanded','false');
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded','true');
  await expect(steps(page).getByRole('button',{name:'Assign'})).toBeVisible();
  await expect(steps(page).getByRole('button',{name:'Ask Little'})).toBeVisible();
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded','false');
  await expect(steps(page).getByRole('button',{name:'Assign'})).toHaveCount(0);
 });
 test('search and filter chips narrow the duties',async({page})=>{
  await openWorship(page,'manager');await manage(page);
  const lines=steps(page).locator('.wd-step-line');
  const all=await lines.count();
  await page.getByRole('button',{name:'+ Empty only'}).click();
  await expect(lines).not.toHaveCount(all);
  for(const label of await lines.allTextContents())expect(label).toContain('Empty');
  await page.getByRole('button',{name:/Empty only/}).click();
  await page.getByRole('button',{name:'+ Asked off'}).click();
  for(const label of await lines.allTextContents())expect(label).not.toContain('Empty');
  await page.getByRole('button',{name:'Clear'}).click();
  await page.getByLabel('Search duties or names').fill('front');
  await expect(lines.first()).toContainText('Usher Front');
  for(const label of await lines.allTextContents())expect(label).toContain('Usher Front');
  await page.getByLabel('Search duties or names').fill('nothing like this');
  await expect(page.getByText('No duties match these filters.')).toBeVisible();
 });
 test('actions run the checked commands: decline a request, remove after a confirm, assign, ask Little',async({page})=>{
  const mock=await openWorship(page,'manager');await manage(page);
  await steps(page).getByRole('button',{name:/^Usher Door, .*asked off$/}).first().click();
  await steps(page).getByRole('button',{name:'Decline'}).click();
  await expect.poll(()=>mock.commands.at(-1)).toMatchObject({op:'resolve',decision:'decline'});
  await steps(page).getByRole('button',{name:/^Usher Back, .*marked off$/}).first().click();
  await steps(page).getByRole('button',{name:'Remove'}).click();
  await expect(steps(page).getByRole('group',{name:/^Remove /})).toBeVisible();
  await steps(page).getByRole('button',{name:'Yes, remove'}).click();
  await expect.poll(()=>mock.commands.at(-1)).toMatchObject({op:'assign',dutyId:'usher_back',memberId:null});
  await steps(page).getByRole('button',{name:/^Usher Front, .*: Empty$/}).first().click();
  await steps(page).getByRole('button',{name:'Assign'}).click();
  await steps(page).getByRole('button',{name:/Member for Usher Front/}).click();
  await page.getByRole('option',{name:'Fictional Member C',exact:true}).click();
  await steps(page).getByRole('button',{name:'Save Usher Front'}).click();
  await expect.poll(()=>mock.commands.at(-1)).toMatchObject({op:'assign',dutyId:'usher_front',memberId:'11111111-1111-4111-8111-000000000003'});
  await steps(page).getByRole('button',{name:'Ask Little'}).first().click();
  await expect(page.getByRole('dialog',{name:'Little Assistant'})).toBeVisible();
  await expect.poll(()=>mock.asks.at(-1)).toMatch(/^Who can serve Usher Front on /);
 });
 test('members without a department never see Manage',async({page})=>{
  await openWorship(page,'white');
  await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);
  await expect(page.locator('.wd-board')).toHaveCount(0);
 });
 test('computer: inline totals, a quiet table with row actions and the week list',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await openWorship(page,'manager');
  await page.getByRole('navigation',{name:'Worship workspace sections'}).getByRole('button',{name:'Manage'}).click();
  await expect(page.getByLabel('This department at a glance')).toContainText('Change requests');
  const table=page.getByRole('table');
  await expect(table.getByRole('columnheader',{name:'Status'})).toBeVisible();
  await expect(steps(page)).toBeHidden();
  await table.getByRole('button',{name:/^Actions for Usher Front/}).first().click();
  await expect(table.getByRole('button',{name:'Assign'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'On this page'})).toBeVisible();
 });
});

test('What’s new bell shows an unread ping until opened, and Ask Little opens the sheet',async({page})=>{
 await openWorship(page,'white');
 await page.getByRole('button',{name:'Open menu'}).click();
 const drawer=page.getByRole('dialog',{name:'Menu'});
 await drawer.getByRole('button',{name:'What’s new, unread'}).click();
 const pop=drawer.getByRole('region',{name:'What’s new',exact:true});
 await expect(pop.getByText('Little Assistant',{exact:true})).toBeVisible();
 await expect(drawer.getByRole('button',{name:'What’s new',exact:true})).toBeVisible();
 await pop.getByRole('button',{name:'Ask Little',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Little Assistant'})).toBeVisible();
});
test('Appearance groups the other settings in one card',async({page})=>{
 await openWorship(page,'white');
 await page.goto('/appearance');
 await expect(page.getByRole('heading',{name:'Account and help'})).toBeVisible();
 await expect(page.getByRole('link',{name:/My profile/})).toHaveAttribute('href','/members/manage?tab=profile');
});

test('the last content scrolls clear of the bottom bar and the sheep button',async({page})=>{
 await openWorship(page,'manager');
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 for(const tab of ['Schedule','My Duties','Manage']){
  await nav.getByRole('button',{name:tab,exact:true}).click();
  await page.waitForTimeout(400);
  // The Schedule scrolls inside its own pages.
  await page.evaluate(()=>{window.scrollTo(0,document.documentElement.scrollHeight);const pages=document.querySelector('.wdb-pages');pages?.scrollTo({top:pages.scrollHeight,behavior:'instant'});});
  await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:3000});await page.waitForTimeout(450);
  const gap=await page.evaluate(()=>{
   // Only blockers in the lower half count (on computers the tabs sit in the header).
   const blockers=[document.querySelector('.app-frame-nav'),document.querySelector('.wd-sheep-button')].map(e=>e!.getBoundingClientRect()).filter(r=>r.height&&r.top>innerHeight/2).map(r=>r.top);
   const texts=[...document.querySelectorAll<HTMLElement>('.app-frame-content *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent!.trim()));
   const last=Math.max(...texts.map(e=>e.getBoundingClientRect().bottom));
   return Math.min(...blockers)-last;
  });
  expect(gap,`${tab}: last text ends above the sheep and the bar`).toBeGreaterThanOrEqual(0);
 }
});
test('the welcome screen shows one sheep, floating in the header',async({page})=>{
 await openWorship(page,'white');
 await page.locator('.wd-sheep-button').click();
 const sheet=page.getByRole('dialog',{name:'Little Assistant'});
 await expect(sheet.getByRole('heading',{name:'What can I help with?'})).toBeVisible();
 await expect(sheet.locator('.wd-assist-scroll .wd-sheep-figure')).toHaveCount(0);
 const firstSuggestion=sheet.getByRole('list',{name:'Suggested questions'}).getByRole('button').first();
 const row=await firstSuggestion.evaluate(el=>({height:el.getBoundingClientRect().height,background:getComputedStyle(el).backgroundColor}));
 expect(row.height).toBeGreaterThanOrEqual(44);
 expect(row.height).toBeLessThanOrEqual(48);
 expect(row.background).toBe('rgba(0, 0, 0, 0)');
 expect(await sheet.locator('.wd-assist-header-sheep').evaluate(el=>getComputedStyle(el).animationName)).toBe('wd-float');
});

test.describe('computer widths',()=>{
 test.use({viewport:{width:1440,height:900},isMobile:false,hasTouch:false});
 test('no bottom bar: Worship Duty uses its own header pill, other pages get the frame tabs as a header pill',async({page})=>{
  await openWorship(page,'manager');
  await expect(page.getByRole('navigation',{name:'Worship workspace sections'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeHidden();
  await page.goto('/appearance');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(nav).toBeVisible();
  const box=(await nav.boundingBox())!;
  expect(box.y,'tabs sit in the header').toBeLessThan(40);
  await expect(nav.getByText('More',{exact:true})).toBeVisible();
 });
});
test('phones keep the bottom bar',async({page})=>{
 await openWorship(page,'manager');
 const box=(await page.getByRole('navigation',{name:'Main navigation'}).boundingBox())!;
 expect(box.y+box.height).toBeGreaterThan(page.viewportSize()!.height-4);
});
test('the sheep stays while scrolling down, and Ask me opens on scroll up or at rest',async({page})=>{
 await openWorship(page,'manager');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.waitForTimeout(400);
 const down=()=>page.evaluate(async()=>{for(let i=0;i<6;i++){window.scrollBy(0,40);await new Promise(r=>setTimeout(r,30));}});
 await down();
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./,{timeout:300});
 await expect(sheep(page)).toBeInViewport();
 await page.evaluate(()=>window.scrollBy(0,-60));
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:300});
 await down();
 await expect(sheep(page)).not.toHaveAttribute('data-asking',/./,{timeout:300});
 // At rest it opens where it covers no control; the end of the page always has room.
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:2000});
});
test('under Reduce Motion Ask me appears without growing',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await openWorship(page,'manager');
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage',exact:true}).click();
 await page.evaluate(async()=>{for(let i=0;i<6;i++){window.scrollBy(0,40);await new Promise(r=>setTimeout(r,30));}});
 await expect(sheep(page)).toHaveAttribute('data-asking','true',{timeout:2000});
 expect(await page.locator('.wd-sheep-ask').evaluate(el=>getComputedStyle(el).animationName==='none'||parseFloat(getComputedStyle(el).animationDuration)===0)).toBe(true);
});
test('pink mail sheep: a reply that arrives after closing lights it until the sheet opens',async({page})=>{
 await openWorship(page,'white',{askDelay:1500});
 await sheep(page).click();
 await assistant(page).getByRole('button',{name:'Request a change'}).click();
 await expect(assistant(page).getByLabel('Little is on it!')).toBeVisible();
 await assistant(page).getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(sheep(page)).toHaveAttribute('data-sheep','mail',{timeout:4000});
 await expect(page.getByRole('button',{name:'Ask Little Assistant: little has a reply for you',exact:true})).toBeVisible();
 await expect(sheep(page).locator('img')).toHaveAttribute('src','/sheep/mail.webp');
 await sheep(page).click();
 await expect(assistant(page).getByText('Do you want to confirm this action?')).toBeVisible();
 await expect(sheep(page)).toHaveAttribute('data-sheep','white');
});
for(const width of [375,1440])test(`“Little is on it!” shows in full in the header at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:width>900?900:812});
 await openWorship(page,'white',{askDelay:1500});
 await sheep(page).click();
 await assistant(page).getByRole('button',{name:'Request a change'}).click();
 const status=assistant(page).locator('.wd-assist-status');
 await expect(status).toHaveText('Little is on it!');
 const fits=await status.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.closest('.wd-assist-pill')!.getBoundingClientRect();return el.scrollWidth<=el.clientWidth+1&&r.left>=p.left&&r.right<=p.right;});
 expect(fits).toBe(true);
});
test('Presider shows a skeleton, not loading text, until the songs arrive',async({page})=>{
 await openWorship(page,'manager',{songsDelay:1500});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Presider'}).click();
 await expect(page.locator('.wd-skeleton[aria-busy="true"]')).toBeVisible();
 await expect(page.getByText('Loading authorized songs…')).toHaveCount(0);
 await expect(page.locator('.wd-skeleton')).toHaveCount(0,{timeout:5000});
 await expect(page.getByText('Preparation',{exact:true})).toBeVisible();
});

test('assistant attaches and removes a file without moving the send action',async({page})=>{
 await openWorship(page,'white');
 await page.route('**/api/assistant/ask',async route=>{
  const {message,attachment}=route.request().postDataJSON();
  expect(message).toBe('Summarize this attachment.');
  expect(attachment).toEqual({name:'schedule.txt',data:Buffer.from('Fictional schedule').toString('base64')});
  await route.fulfill({json:{chatId:'fictional',reply:'I read the fictional schedule.',remaining:29}});
 });
 await sheep(page).click();
 const sheet=assistant(page);
 const attach=async()=>{
  await sheet.getByRole('button',{name:'Attachments and suggestions'}).click();
  const choosing=page.waitForEvent('filechooser');
  await sheet.getByRole('button',{name:'Attach image or file'}).click();
  await (await choosing).setFiles({name:'schedule.txt',mimeType:'text/plain',buffer:Buffer.from('Fictional schedule')});
 };
 await attach();
 await expect(sheet.getByText('schedule.txt',{exact:true})).toBeVisible();
 await expect(sheet.getByText('The file goes to OpenAI',{exact:false})).toBeVisible();
 await sheet.getByRole('button',{name:'Remove attachment'}).click();
 await expect(sheet.getByRole('button',{name:'Send message'})).toBeDisabled();
 await attach();
 await sheet.getByRole('button',{name:'Send message'}).click();
 await expect(sheet.getByText('I read the fictional schedule.')).toBeVisible();
});

test('assistant prepares a large phone photo before uploading it',async({page})=>{
 await openWorship(page,'white');
 const base64=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='#5274ad';ctx.fillRect(0,0,64,48);
  return canvas.toDataURL('image/jpeg').split(',')[1];
 });
 const photo=Buffer.concat([Buffer.from(base64,'base64'),Buffer.alloc(3*1024*1024)]);
 await page.route('**/api/assistant/ask',async route=>{
  const {attachment}=route.request().postDataJSON();
  expect(attachment.name).toBe('photo.jpg');
  const sent=Buffer.from(attachment.data,'base64');
  expect(sent.subarray(0,3)).toEqual(Buffer.from([255,216,255]));
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.length).toBeLessThan(3*1024*1024);
  await route.fulfill({json:{chatId:'fictional',reply:'I read the fictional photo.',remaining:29}});
 });
 await sheep(page).click();
 const sheet=assistant(page);
 await sheet.getByRole('button',{name:'Attachments and suggestions'}).click();
 const choosing=page.waitForEvent('filechooser');
 await sheet.getByRole('button',{name:'Attach image or file'}).click();
 await (await choosing).setFiles({name:'IMG_001.jpeg',mimeType:'image/jpeg',buffer:photo});
 await expect(sheet.getByText('IMG_001.jpeg',{exact:true})).toBeVisible();
 await sheet.getByRole('button',{name:'Send message'}).click();
 await expect(sheet.getByText('I read the fictional photo.')).toBeVisible();
});
