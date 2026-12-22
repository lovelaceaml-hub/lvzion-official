import {readFile} from 'node:fs/promises';
import {expect,test,type Locator,type Page} from '@playwright/test';

const files=['styles/lvz-tokens.css','styles/lvz-ui.css','components/app-frame.css',
 'components/assistant/assistant.css','components/mothers-love/mothers-love.css'];
const campaign=`<div class="ml-warm">
 <header class="ml-hero"><h1>The Words of Mother’s Love</h1><nav><a href="#newest">Recognitions</a><a href="#send">Send</a></nav></header>
 <main class="ml-main"><div class="ml-list" id="newest">
  <article class="ml-card"><p class="ml-to">Fictional Neighbor With A Long Name</p><button class="ml-share">Share</button></article>
  <article class="ml-card"><p>A fictional note of thanks.</p><button class="ml-heart">Heart</button></article>
 </div></main>
</div>`;
const manage=`<div class="app-frame" data-signed-out="false"><div class="app-frame-content">
 <div class="ui-page ml-member mlm-page"><main class="ui-main">
  <div class="ui-segmented mlm-tabs"><button>Review (104)</button><button>All</button><button>Insights</button><button>Settings</button></div>
  <div class="mlm-layout" data-pane="open">
   <section class="mlm-list-pane"><button class="mlm-row">Fictional Recipient With A Long Name</button></section>
   <section class="mlm-detail-pane"><button class="ui-button mlm-back">Back to the list</button>
    <button class="ui-button">Publish</button></section>
  </div>
  <section><ol class="mlm-screens"><li>
   <label class="mlm-screen-on"><input type="checkbox"/>Fictional long screen label</label>
   <label class="mlm-screen-secs"><input class="ui-input" type="number" value="120" aria-label="Seconds"/>s</label>
   <span class="mlm-screen-move"><button class="ui-button" aria-label="Move earlier">↑</button><button class="ui-button" aria-label="Move later">↓</button></span>
  </li></ol></section>
 </main></div>
</div>`;
async function render(page:Page,markup:string){
 const css=(await Promise.all(files.map(file=>readFile(file,'utf8')))).join('\n');
 await page.setContent(`<!doctype html><html data-lvz-scheme="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>${markup}</html>`);
}
async function noOverflow(locator:Locator){
 expect(await locator.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
}
async function box(locator:Locator){
 const rect=await locator.boundingBox();
 expect(rect).not.toBeNull();
 return rect!;
}

test('campaign and Manage use the available width on both Duo screens and narrow phones',async({page})=>{
 for(const [width,height] of [[320,740],[390,800],[466,678],[669,951],[951,669]]){
  await page.setViewportSize({width,height});
  await render(page,campaign);
  await noOverflow(page.locator('.ml-main'));
  const first=await box(page.locator('.ml-card').first()),second=await box(page.locator('.ml-card').last());
  expect(first.x!==second.x,`campaign columns at ${width}px`).toBe(width>=640);

  await render(page,manage);
  if(width===951)await page.locator('.app-frame').evaluate(el=>el.setAttribute('data-rail','right'));
  const list=page.locator('.mlm-list-pane'),detail=page.locator('.mlm-detail-pane');
  if(width>=640){
   const left=await box(list),right=await box(detail);
   expect(Math.abs(left.width-right.width)).toBeLessThan(2);
   expect(left.x+left.width).toBeLessThan(right.x);
  }else await expect(list).toBeHidden();
  await noOverflow(page.locator('.ui-main'));
 }
});

test('Manage controls wrap to the page beside Little at large text and stay keyboard reachable',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await render(page,manage);
 await page.evaluate(()=>{
  document.documentElement.setAttribute('data-lvz-beside','true');
  document.documentElement.style.fontSize='200%';
 });
 await expect(page.locator('.mlm-list-pane')).toBeHidden();
 const back=page.getByRole('button',{name:'Back to the list'});
 await back.focus();
 await page.keyboard.press('Tab');
 await expect(page.getByRole('button',{name:'Publish'})).toBeFocused();
 await noOverflow(page.locator('.ui-main'));
 await noOverflow(page.locator('.mlm-screens li'));
 const label=await box(page.locator('.mlm-screen-on')),seconds=await box(page.getByRole('spinbutton'));
 expect(label.y+label.height).toBeLessThanOrEqual(seconds.y+1);
});

test('a reported Duo hinge falls between campaign cards and Manage panes',async({page,browserName})=>{
 test.skip(browserName!=='chromium','Hinge emulation uses Chromium DevTools.');
 await page.setViewportSize({width:669,height:951});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setDeviceMetricsOverride',{
  width:669,height:951,deviceScaleFactor:1,mobile:true,
  displayFeature:{orientation:'vertical',offset:326,maskLength:17},
 });
 await cdp.send('Emulation.setDevicePostureOverride',{posture:{type:'folded'}});
 await render(page,campaign);
 expect(await page.evaluate(()=>matchMedia('(horizontal-viewport-segments:2)').matches)).toBe(true);
 const [left,right]=await Promise.all([box(page.getByRole('button',{name:'Share'})),box(page.getByRole('button',{name:'Heart'}))]);
 expect(left.x+left.width).toBeLessThanOrEqual(326);
 expect(right.x).toBeGreaterThanOrEqual(343);
 for(const link of await page.locator('.ml-hero nav a').all()){
  const rect=await box(link);
  expect(rect.x+rect.width).toBeLessThanOrEqual(326);
 }

 for(const section of ['ml-send','ml-guide','ml-poster']){
  await render(page,`<div class="ml-warm"><main class="ml-main"><section class="${section}">
   <button class="ml-primary">Send a recognition</button></section></main></div>`);
  const pane=await box(page.locator('.'+section));
  expect(pane.x+pane.width).toBeLessThanOrEqual(326);
 }
 await render(page,`<div class="ml-member"><dialog class="ui-sheet ml-sheet" aria-label="Send a recognition">
  <div class="ui-sheet-body"><div class="ml-sheet-head"><h2>Send a recognition</h2>
   <button class="ml-close">Close</button></div>
   <label class="ml-field"><span>Message</span><textarea></textarea></label>
  </div></dialog></div>`);
 const sheet=page.getByRole('dialog',{name:'Send a recognition'});
 await page.locator('dialog').evaluate((el:HTMLDialogElement)=>el.showModal());
 await page.evaluate(()=>{
  document.documentElement.setAttribute('data-lvz-beside','true');
  document.documentElement.style.fontSize='200%';
 });
 await expect(sheet).toBeVisible();
 const sheetBounds=await box(sheet);
 expect(sheetBounds.x+sheetBounds.width).toBeLessThanOrEqual(326);
 await noOverflow(sheet);
 const message=sheet.getByLabel('Message');
 await message.fill('Fictional draft');
 await expect(message).toHaveValue('Fictional draft');
 await expect(message).toBeFocused();

 await render(page,manage);
 const [list,detail]=await Promise.all([box(page.locator('.mlm-list-pane')),box(page.locator('.mlm-detail-pane'))]);
 expect(list.x+list.width).toBeLessThanOrEqual(326);
 expect(detail.x).toBeGreaterThanOrEqual(343);
 await noOverflow(page.locator('.ui-main'));
});
