import {expect,test} from '@playwright/test';
import {member,openManage} from './mothers-love-fixture';

// The Mother's Love TV on lvz.app: the old 11-screen renderer fed by this app's records (fictional only).
test.use({viewport:{width:1280,height:720}});
test('the TV shows published recognitions, never senders or waiting ones, and goes calm in Quiet',async({page})=>{
 const ml=await openManage(page,{as:member.gina,path:'/mothers-love/tv'});
 try{
  await ml.send(1,{ids:[2]});await ml.send(2,{held:true});
  await ml.open();
  const tv=page.frameLocator('iframe[title="The Words of Mother\'s Love"]');
  await expect(page.locator('iframe[title="The Words of Mother\'s Love"]')).toHaveAttribute('sandbox','allow-scripts');
  await expect(tv.locator('#tv')).toBeVisible();
  await expect(tv.locator('.brand')).toContainText('MOTHER');
  await expect(tv.locator('body')).toContainText('Fictional Recipient 1',{timeout:15000});
  await expect(tv.locator('.qr-url')).toHaveText('lvz.app/mothers-love');
  await expect(tv.locator('#qr')).toHaveAttribute('src',/^data:image\/png;base64,/);
  const text=await tv.locator('body').innerText();
  expect(text).not.toContain('Fictional Sender');
  expect(text).not.toContain('Fictional Recipient 2');
  await expect(page.locator('audio')).toHaveCount(0); // no song file in this test server: the TV still runs, silently
  await expect(page.locator('.app-frame-header')).toHaveCount(0);
  await ml.db.exec("update app_private.ml_settings set mode='quiet'");
  await expect(page.locator('main.ml-tv')).toHaveAttribute('data-status','quiet',{timeout:12000});
  await expect(tv.locator('body')).not.toContainText('Fictional Recipient 1',{timeout:12000});
 }finally{await ml.close();}
});

test('only lvz.app may frame the TV; every other page refuses framing',async({request})=>{
 for(const path of ['/mothers-love/tv','/mothers-love/tv/renderer.html']){
  const tv=await request.get(path);
  expect(tv.headers()['content-security-policy']).toContain("frame-ancestors 'self'");
 }
 const other=await request.get('/mothers-love');
 expect(other.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('a slow TV renderer displays every page of a long message before changing slides',async({page})=>{
 await page.addInitScript(()=>{
  if(!location.pathname.endsWith('/mothers-love/tv/renderer.html'))return;
  const callbacks:FrameRequestCallback[]=[];
  let time=performance.now();
  Object.defineProperty(performance,'now',{value:()=>time});
  window.requestAnimationFrame=callback=>callbacks.push(callback);
  Object.assign(window,{advanceTvFrames:(count:number)=>{
   for(let i=0;i<count;i++){
    time+=250;
    for(const callback of callbacks.splice(0))callback(time);
   }
  }});
 });
 const ml=await openManage(page,{as:member.gina,path:'/mothers-love/tv'});
 try{
  const message=Array.from({length:45},(_,i)=>'W'+(i+1)).join('\n');
  await ml.send(3,{ids:[1,2,3,4,5,6,7,8,9],message});
  await ml.open();
  const frame=page.frame({url:/\/mothers-love\/tv\/renderer\.html/}) ??
   await page.waitForEvent('framenavigated',{predicate:f=>f.url().endsWith('/mothers-love/tv/renderer.html')});
  const first=frame.locator('#stage .scene[data-scene="1"]');
  await expect(first).toBeVisible();
  const advance=(count:number)=>frame.evaluate(count=>{
   (window as unknown as {advanceTvFrames:(count:number)=>void}).advanceTvFrames(count);
  },count);
  const readPages=await frame.evaluate(()=>{
   const fixture=window as unknown as {advanceTvFrames:(count:number)=>void; colorPolishRuntime:{setPlaying:(playing:boolean)=>void}};
   const indicator=()=>document.querySelector('#stage .orb-page-indicator:not([hidden])')?.textContent?.trim();
   const words=()=>document.querySelector('#stage .message')?.textContent;
   const first=indicator();
   fixture.colorPolishRuntime.setPlaying(false);
   fixture.advanceTvFrames(40);
   const held=indicator()===first;
   fixture.colorPolishRuntime.setPlaying(true);
   const pages=[{indicator:first,text:words(),frame:0}];
   for(let i=1;i<=160;i++){
    fixture.advanceTvFrames(1);
    const current=indicator();
    if(current!==pages.at(-1)?.indicator)pages.push({indicator:current,text:words(),frame:i});
    if(current?.endsWith('COMPLETE'))break;
   }
   return {held,pages};
  });
  expect(readPages.held).toBe(true);
  const pages=readPages.pages;
  expect(pages.length).toBeGreaterThanOrEqual(3);
  expect(pages.at(-1)?.indicator).toMatch(/COMPLETE$/);
  expect(pages.map(page=>page.text).join('')).toBe(message);
  for(let i=1;i<pages.length;i++)expect(pages[i].frame-pages[i-1].frame).toBeGreaterThanOrEqual(36);

  await page.emulateMedia({reducedMotion:'reduce'});
  const still=()=>frame.evaluate(()=>(window as unknown as {colorPolishRuntime:{getState:()=>{still:boolean;sceneDwellAge:number}}}).colorPolishRuntime.getState());
  await expect.poll(async()=>(await still()).still).toBe(true);
  const heldAge=(await still()).sceneDwellAge;
  await advance(40);
  expect((await still()).sceneDwellAge).toBe(heldAge);
  await expect(frame.locator('#stage .orb-page-indicator:not([hidden])').first()).toHaveText(/COMPLETE$/);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect.poll(async()=>(await still()).still).toBe(false);

  await advance(233-(pages.at(-1)?.frame??0));
  await expect(first).toBeVisible();
  await expect(frame.locator('#scene-countdown-number')).toHaveText(/^[1-3]$/);
  await advance(10);
  await expect(frame.locator('#stage .scene[data-scene="2"]')).toBeAttached();
 }finally{await ml.close();}
});
