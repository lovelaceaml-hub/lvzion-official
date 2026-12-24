import {readFileSync,readdirSync} from 'node:fs';
import {test,expect,type Page} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {openWorship} from './worship-route-fixture';
/*
 * iPhone Duo layouts (docs/design/iphone-duo/README.md). Sizes are the Duo's screens in points: outer 466 x 678,
 * inner 669 x 951 (third-party measurements; Apple publishes inches and pixels only). Chromium cannot fake the
 * Dynamic Island's side inset, so the outer display is checked at its own size, upright and sideways.
 */
async function open(page:Page){
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:[],activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 await openStudyRoute(page,{nowMinute:855});
 return {frame:page.locator('.app-frame'),nav:page.getByRole('navigation',{name:'Main navigation'}),header:page.getByRole('banner',{name:'Application header'})};
}
async function noSideScroll(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
for(const [name,width,height] of [['ordinary phone upright',390,844],['outer display in Safari, beside its own side buttons',382,640],['inner display upright',669,951]] as const)
 test(`${name} keeps the bottom bar`,async({page})=>{
  await page.setViewportSize({width,height});
  const {frame,nav}=await open(page);
  await expect(frame).not.toHaveAttribute('data-rail',/./);
  const box=(await nav.boundingBox())!;
  expect(box.width).toBe(width);expect(box.y+box.height).toBeLessThanOrEqual(height);expect(box.y).toBeGreaterThan(height/2);
  await noSideScroll(page);
 });
for(const [name,width,height] of [['outer display upright',466,678],['outer display sideways',678,466],['inner display sideways',951,669]] as const)
 test(`${name} floats the tabs in a bar on the side`,async({page})=>{
  await page.setViewportSize({width,height});
  const {frame,nav,header}=await open(page);
  await expect(frame).toHaveAttribute('data-rail','right');
  const bar=(await nav.boundingBox())!;
  expect(width-bar.x).toBeLessThanOrEqual(80);expect(bar.x+bar.width).toBeLessThan(width);expect(bar.y).toBeGreaterThan(64);
  const little=(await page.locator('.wd-sheep-button').boundingBox())!;expect(little.y).toBeGreaterThanOrEqual(bar.y+bar.height);expect(little.y+little.height).toBeLessThanOrEqual(height);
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
// Little beside the page (Anthony, 2026-12-18): on the inner screen Little is a half-width panel and the page stays usable.
for(const [name,width,height] of [['inner display upright',669,951]] as const)
 test(`${name} opens Little beside the page`,async({page})=>{
  await page.setViewportSize({width,height});
  await openWorship(page,'white');
  await page.locator('.wd-sheep-button').click();
  const panel=page.locator('dialog.wd-assist');
  await expect(panel).toHaveAttribute('data-beside','true');
  await expect.poll(async()=>Math.round((await panel.boundingBox())!.width)).toBe(Math.round(Math.min(400,width/2)));
  const box=(await panel.boundingBox())!;
  // The page is still usable: the header buttons sit left of the panel and answer clicks.
  const apps=(await page.getByRole('banner',{name:'Application header'}).getByRole('button',{name:'Open apps'}).boundingBox())!;
  expect(apps.x+apps.width).toBeLessThanOrEqual(box.x+1);
  expect(await page.evaluate(()=>document.querySelectorAll('dialog:modal').length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(panel).not.toHaveAttribute('open','');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.dataset.lvzBeside)).toBeUndefined();
 });
test('folding the phone while Little is open switches it to the sheet and back',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'white');
 await page.locator('.wd-sheep-button').click();
 const panel=page.locator('dialog.wd-assist');
 await expect(panel).toHaveAttribute('data-beside','true');
 // Beside Little the page keeps scrolling; as a phone sheet it is held still.
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).position)).toBe('static');
 // The bottom bar narrows beside Little; the pill still sits on the active tab.
 const nav=page.locator('.app-frame-nav');
 const pillOnActive=async()=>{
  const pill=(await nav.locator('.app-frame-pill').boundingBox())!,active=(await nav.locator('[aria-current="page"]').first().boundingBox())!;
  return Math.abs(pill.x-active.x)<2&&Math.abs(pill.width-active.width)<2;
 };
 await expect.poll(pillOnActive).toBe(true);
 await page.setViewportSize({width:466,height:678});
 await expect(panel).not.toHaveAttribute('data-beside',/./);
 await expect(panel).toHaveAttribute('open','');
 expect(await page.evaluate(()=>document.querySelectorAll('dialog:modal').length)).toBe(1);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.dataset.lvzBeside)).toBeUndefined();
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).position)).toBe('fixed');
 await page.setViewportSize({width:669,height:951});
 await expect(panel).toHaveAttribute('data-beside','true');
 await expect(panel).toHaveAttribute('open','');
 expect(await page.evaluate(()=>document.querySelectorAll('dialog:modal').length)).toBe(0);
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).position)).toBe('static');
});
test('rotating the inner display preserves Little’s draft and uncovers the page on return',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'white');
 await page.locator('.wd-sheep-button').click();
 const sheet=page.locator('dialog.wd-assist');
 const composer=sheet.getByRole('textbox',{name:'Ask Little'});
 await expect(sheet).toHaveAttribute('data-beside','true');
 await composer.fill('Fictional unsent question');
 await page.setViewportSize({width:951,height:669});
 await expect(sheet).toHaveAttribute('open','');
 await expect(sheet).not.toHaveAttribute('data-beside',/./);
 await expect.poll(async()=>Math.round((await sheet.boundingBox())!.width)).toBe(951);
 expect((await sheet.boundingBox())!.y).toBeGreaterThan(0);
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).position)).toBe('fixed');
 await expect(composer).toHaveValue('Fictional unsent question');
 await expect(composer).toBeFocused();
 await page.setViewportSize({width:669,height:951});
 await expect(sheet).toHaveAttribute('data-beside','true');
 await expect(composer).toHaveValue('Fictional unsent question');
 await expect(composer).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).position)).toBe('static');
 await page.keyboard.press('Escape');
 await expect(sheet).not.toHaveAttribute('open','');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.dataset.lvzBeside)).toBeUndefined();
});

test('Little’s beside panel follows the keyboard without locking the page',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await openWorship(page,'white');
 await page.evaluate(()=>{
  const fake=Object.assign(new EventTarget(),{height:innerHeight,offsetTop:0,width:innerWidth,scale:1});
  Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>fake});
  (window as unknown as {kb:(h:number,t:number)=>void}).kb=(h,t)=>{fake.height=h;fake.offsetTop=t;fake.dispatchEvent(new Event('resize'));};
 });
 await page.locator('.wd-sheep-button').click();
 const sheet=page.locator('dialog.wd-assist');
 await expect(sheet).toHaveAttribute('data-beside','true');
 await sheet.getByRole('textbox',{name:'Ask Little'}).fill('Fictional question');
 await page.evaluate(()=>(window as unknown as {kb:(h:number,t:number)=>void}).kb(460,35));
 await expect(sheet).toHaveAttribute('data-keyboard','true');
 await expect.poll(async()=>Math.round((await sheet.boundingBox())!.height)).toBe(448);
 expect((await sheet.boundingBox())!.y).toBeCloseTo(41,0);
 const send=(await sheet.getByRole('button',{name:'Send message'}).boundingBox())!;
 expect(send.y+send.height).toBeLessThanOrEqual(495);
 expect(await page.evaluate(()=>document.documentElement.dataset.lvzBeside)).toBe('true');
 expect(await page.evaluate(()=>getComputedStyle(document.body).position)).toBe('static');
 await page.evaluate(()=>(window as unknown as {kb:(h:number,t:number)=>void}).kb(951,0));
 await expect(sheet).not.toHaveAttribute('data-keyboard',/./);
 await expect.poll(async()=>Math.round((await sheet.boundingBox())!.height)).toBe(951);
});

test('the sideways keyboard leaves Send inside a short visual viewport',async({page})=>{
 await page.setViewportSize({width:951,height:669});
 await openWorship(page,'white');
 await page.evaluate(()=>{
  const fake=Object.assign(new EventTarget(),{height:innerHeight,offsetTop:0,width:innerWidth,scale:1});
  Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>fake});
  (window as unknown as {kb:(h:number,t:number)=>void}).kb=(h,t)=>{fake.height=h;fake.offsetTop=t;fake.dispatchEvent(new Event('resize'));};
 });
 await page.locator('.wd-sheep-button').click();
 const sheet=page.locator('dialog.wd-assist');
 await sheet.getByRole('textbox',{name:'Ask Little'}).fill('Fictional question');
 await page.evaluate(()=>(window as unknown as {kb:(h:number,t:number)=>void}).kb(220,35));
 await expect(sheet).toHaveAttribute('data-keyboard-compact','true');
 await expect.poll(async()=>Math.round((await sheet.boundingBox())!.height)).toBe(208);
 const send=(await sheet.getByRole('button',{name:'Send message'}).boundingBox())!;
 expect(send.y+send.height).toBeLessThanOrEqual(255);
});

test('a phone keeps Little as a modal sheet',async({page})=>{
 await openWorship(page,'white');
 await page.locator('.wd-sheep-button').click();
 await expect(page.locator('dialog.wd-assist')).not.toHaveAttribute('data-beside',/./);
 expect(await page.evaluate(()=>document.querySelectorAll('dialog:modal').length)).toBe(1);
});
// Anthony, 2026-12-19: "I can't leave this screen. Make it so it doesn't take over the entire screen".
test('on the outer display Little is a sheet that a tap, a drag or the close button puts away',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await openWorship(page,'white');
 const sheet=page.locator('dialog.wd-assist'),openIt=async()=>{await page.locator('.wd-sheep-button').click();await expect(sheet).toHaveAttribute('open','');await page.waitForTimeout(450);};
 await openIt();
 const box=(await sheet.boundingBox())!;
 expect(box.y).toBeGreaterThanOrEqual(50);
 expect(Math.round(box.y+box.height)).toBe(678);
 const close=(await sheet.getByRole('button',{name:'Close Little Assistant'}).boundingBox())!;
 expect(close.x).toBeLessThan(466/2);
 // A tap on the dimmed page above closes it.
 await page.mouse.click(233,20);
 await expect(sheet).not.toHaveAttribute('open','');
 // The close button closes it.
 await openIt();
 await sheet.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(sheet).not.toHaveAttribute('open','');
 // A short drag of the header springs back; a long one closes it.
 await openIt();
 const drag=async(distance:number,leaveSheet=false)=>{
  const pill=(await sheet.locator('.wd-assist-pill').boundingBox())!,x=pill.x+pill.width/2,y=pill.y+pill.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  for(let i=1;i<=10;i++){await page.mouse.move(x,y+distance*i/10);await page.waitForTimeout(30);}
  if(leaveSheet)await page.mouse.move(486,y+distance);
  await page.mouse.up();
 };
 await drag(40);
 await page.waitForTimeout(350);
 await expect(sheet).toHaveAttribute('open','');
 await drag(320,true);
 await expect(sheet).not.toHaveAttribute('open','');
});
test('Little keeps dragging when touch capture moves from the header to the sheet',async({page,browserName})=>{
 test.skip(browserName!=='chromium','Uses Chromium touch input dispatch.');
 await page.setViewportSize({width:466,height:678});
 await page.emulateMedia({reducedMotion:'reduce'});
 await openWorship(page,'white');
 await page.locator('.wd-sheep-button').click();
 const sheet=page.locator('dialog.wd-assist');
 await expect(sheet).toHaveAttribute('open','');
 await sheet.evaluate(node=>node.addEventListener('lostpointercapture',event=>{
  if(event.target!==node)node.setAttribute('data-test-touch-transferred','true');
 }));
 const header=(await sheet.locator('.wd-assist-pill').boundingBox())!;
 const x=Math.round(header.x+header.width/2),y=Math.round(header.y+header.height/2);
 const cdp=await page.context().newCDPSession(page);
 try{
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(const delta of [4,20,45,90,320])
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+delta}]});
  await expect(sheet).toHaveAttribute('data-test-touch-transferred','true');
  await expect.poll(()=>sheet.evaluate(node=>node.style.translate)).not.toBe('');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(sheet).not.toHaveAttribute('open','');
 }finally{await cdp.detach();}
});

// Anthony, 2026-12-19: "The screen gets all messed up when I try to message assistant". A fake visualViewport
// stands in for the iOS keyboard.
test('with the keyboard up Little fills what is visible and the page behind stays put',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 await openWorship(page,'white');
 await page.evaluate(()=>{
  const fake=Object.assign(new EventTarget(),{height:innerHeight,offsetTop:0,width:innerWidth,scale:1});
  Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>fake});
  (window as unknown as {kb:(h:number,t:number)=>void}).kb=(h,t)=>{fake.height=h;fake.offsetTop=t;fake.dispatchEvent(new Event('resize'));};
  document.documentElement.style.minHeight='3000px';window.scrollTo(0,300);
 });
 const before=await page.evaluate(()=>scrollY);
 const sheet=page.locator('dialog.wd-assist');
 await page.locator('.wd-sheep-button').click();
 await expect(sheet).toHaveAttribute('open','');
 expect(await page.evaluate(()=>getComputedStyle(document.body).position)).toBe('fixed');
 await page.evaluate(()=>(window as unknown as {kb:(h:number,t:number)=>void}).kb(340,60));
 await expect(sheet).toHaveAttribute('data-keyboard','true');
 await page.waitForTimeout(450);
 const box=(await sheet.boundingBox())!;
 expect(Math.round(box.y)).toBe(66);
 expect(Math.round(box.height)).toBe(328);
 const input=(await sheet.locator('.wd-assist-input').boundingBox())!;
 expect(input.y+input.height).toBeLessThanOrEqual(400);
 await page.evaluate(()=>(window as unknown as {kb:(h:number,t:number)=>void}).kb(678,0));
 await expect(sheet).not.toHaveAttribute('data-keyboard',/./);
 await sheet.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(sheet).not.toHaveAttribute('open','');
 expect(await page.evaluate(()=>getComputedStyle(document.body).position)).toBe('static');
 expect(await page.evaluate(()=>scrollY)).toBe(before);
});
// Two panes on the inner screen (decision duo-d01). The Contacts route needs a real session, so this checks the
// shipped Contacts stylesheet on the same markup: the open contact sits beside an equal-width list from 640px.
const contactsCss=()=>{const dir='.next/static/chunks';const file=readdirSync(dir).find(f=>f.endsWith('.css')&&readFileSync(`${dir}/${f}`,'utf8').includes('.ct-layout'));return readFileSync(`${dir}/${file}`,'utf8');};
for(const [name,width,two] of [['inner display upright',669,true],['phone',390,false]] as const)
 test(`contacts on the ${name} ${two?'show list and contact together':'show one at a time'}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>${contactsCss()}</style><div class="ct-layout" data-pane="open"><section class="ct-list-pane">List</section><section class="ct-record-pane"><button class="ct-back">Back to contacts</button>Record</section></div>`);
  const list=page.locator('.ct-list-pane'),record=page.locator('.ct-record-pane');
  await expect(record).toBeVisible();
  if(two){
   await expect(list).toBeVisible();
   const l=(await list.boundingBox())!,r=(await record.boundingBox())!;
   expect(Math.abs(l.width-r.width)).toBeLessThan(2);expect(r.x).toBeGreaterThanOrEqual(l.x+l.width);
   await expect(page.locator('.ct-back')).toBeHidden();
  }else await expect(list).toBeHidden();
 });
test('contacts go back to one pane while Little is open beside them',async({page})=>{
 await page.setViewportSize({width:951,height:669});
 await page.setContent(`<html data-lvz-beside="true"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${contactsCss()}</style><div class="ct-layout" data-pane="open"><section class="ct-list-pane">List</section><section class="ct-record-pane"><button class="ct-back">Back to contacts</button>Record</section></div></html>`);
 await expect(page.locator('.ct-record-pane')).toBeVisible();
 await expect(page.locator('.ct-list-pane')).toBeHidden();
 await expect(page.locator('.ct-back')).toBeVisible();
});
