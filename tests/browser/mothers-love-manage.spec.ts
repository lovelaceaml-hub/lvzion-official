import {expect,test} from '@playwright/test';
import {member,openManage} from './mothers-love-fixture';

// Manage on the real migrations (PGlite) with fictional records: review, actions, list, insights, settings, panes.
test('a pastoral reviewer publishes a waiting recognition and sees the totals move',async({page})=>{
 const ml=await openManage(page,{as:member.eira});
 try{
  await ml.send(1);await ml.send(2,{ids:[3]});await ml.send(3,{held:true,ids:[4,5]});
  await ml.open();
  await expect(page.getByRole('heading',{name:'Manage'})).toBeVisible();
  const review=page.getByRole('region',{name:'Waiting for review'});
  await expect(review.getByRole('button',{name:/Fictional Recipient 3/})).toBeVisible();
  await review.getByRole('button',{name:/Fictional Recipient 3/}).click();
  const pane=page.getByRole('article',{name:/Recognition number/});
  await expect(pane.getByText('Fictional Sender 3')).toBeVisible();
  await expect(pane.getByRole('button',{name:'Hide'})).toBeDisabled();
  const requestIds:string[]=[];
  await page.route('**/api/mothers-love/command',async route=>{
   requestIds.push(route.request().postDataJSON().requestId);
   if(requestIds.length===1)return route.fulfill({status:503,json:{error:'Try again shortly.'}});
   return route.fallback();
  });
  await pane.getByRole('button',{name:'Publish'}).click();
  await expect(pane.getByRole('alert')).toHaveText('Try again shortly.');
  await pane.getByRole('button',{name:'Publish'}).click();
  await expect(pane.getByText('Published',{exact:true})).toBeVisible();
  expect(requestIds).toEqual([requestIds[0],requestIds[0]]);
  await expect(pane.locator('.mlm-history')).toContainText('publish');
  await pane.getByRole('button',{name:'Back to the list'}).click();
  await expect(page.getByText('Nothing waiting')).toBeVisible();

  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^All/}).click();
  const list=page.getByRole('region',{name:'All recognitions'});
  await expect(list.getByRole('button',{name:/Fictional Recipient/})).toHaveCount(3);
  await list.getByRole('searchbox').fill('Recipient 2');
  await expect(list.getByRole('button',{name:/Fictional Recipient/})).toHaveCount(1);

  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^Insights/}).click();
  const insights=page.getByRole('region',{name:'Insights'});
  await expect(insights.getByText('Recognitions').first()).toBeVisible();
  await expect(insights.locator('.mlm-bars li')).toHaveCount(9);

  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^Settings/}).click();
  await expect(page.getByText('A manager or the owner opens and closes sending.')).toBeVisible();
 }finally{await ml.close();}
});

test('reasons are required, a stale version is refused, and the owner alone may delete',async({page})=>{
 const ml=await openManage(page,{as:member.devin});
 try{
  await ml.send(1);
  await ml.open();
  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^All/}).click();
  await page.getByRole('button',{name:/Fictional Recipient 1/}).click();
  const pane=page.getByRole('article',{name:/Recognition number/});
  await expect(pane.getByRole('button',{name:'Delete for good'})).toBeDisabled();
  await pane.getByRole('button',{name:/^Reason/}).click();
  await page.getByRole('option',{name:'Test'}).click();
  await ml.db.exec("update app_private.ml_recognitions set version=version+1");
  await pane.getByRole('button',{name:'Hide'}).click();
  await expect(pane.getByRole('alert')).toBeVisible();
  await pane.getByRole('button',{name:/^Reason/}).click();
  await page.getByRole('option',{name:'Test'}).click();
  await pane.getByRole('button',{name:'Hide'}).click();
  await expect(pane.getByText('Hidden',{exact:true})).toBeVisible();
  page.once('dialog',d=>void d.accept());
  await pane.getByRole('button',{name:/^Reason/}).click();
  await page.getByRole('option',{name:'Test'}).click();
  await pane.getByRole('button',{name:'Delete for good'}).click();
  await expect(page.getByText('No recognitions match')).toBeVisible();
 }finally{await ml.close();}
});

test('two panes from 640px, equal halves below 900px; one pane on a phone',async({page})=>{
 const ml=await openManage(page,{as:member.eira});
 try{
  await ml.send(1,{held:true});
  await page.setViewportSize({width:760,height:700});
  await ml.open();
  const list=page.locator('.mlm-list-pane'),detail=page.locator('.mlm-detail-pane');
  await expect(page.getByText('Choose a recognition')).toBeVisible();
  const [a,b]=[await list.boundingBox(),await detail.boundingBox()];
  expect(Math.abs(a!.width-b!.width)).toBeLessThan(2);
  await page.setViewportSize({width:390,height:800});
  await expect(detail).toBeHidden();
  const row=page.getByRole('button',{name:/Fictional Recipient 1/});
  await row.focus();
  await row.press('Enter');
  await expect(list).toBeHidden();
  await expect(page.getByRole('button',{name:'Back to the list'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(list).toBeVisible();
  await expect(row).toBeFocused();
 }finally{await ml.close();}
});

test('a member who is not a reviewer is told so',async({page})=>{
 const ml=await openManage(page,{as:101});
 try{
  await ml.open();
  await expect(page.locator('.ui-notice[role=alert]')).toContainText('not available');
 }finally{await ml.close();}
});

test('the QR poster points at Send on this app',async({page})=>{
 await page.goto('/mothers-love/poster');
 await expect(page.getByRole('heading',{name:/Share a word/})).toBeVisible();
 await expect(page.getByRole('img',{name:'QR code that opens the Send page'})).toBeVisible();
 await expect(page.locator('.ml-poster-url')).toHaveText('lvz.app/mothers-love/send');
});

test('a manager turns a TV screen off and changes its seconds; a reviewer only reads them',async({page})=>{
 const ml=await openManage(page,{as:member.gina});
 try{
  await ml.open();
  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^Settings/}).click();
  const tv=page.getByRole('region',{name:'TV'});
  await tv.getByRole('checkbox',{name:'Orbit'}).uncheck();
  await tv.getByLabel('Seconds for Garden').fill('120');
  await tv.getByRole('button',{name:'Move Live feed earlier'}).click();
  await tv.getByRole('button',{name:'Save screens'}).click();
  await expect(tv.getByRole('status')).toHaveText('TV settings saved.');
  const saved=(await ml.db.query<{d:{playlist:{id:string;enabled:boolean;durationSeconds:number}[]}}>('select display d from app_private.ml_settings')).rows[0].d.playlist;
  expect(saved.find(e=>e.id==='orbit')!.enabled).toBe(false);
  expect(saved.find(e=>e.id==='garden')!.durationSeconds).toBe(120);
  expect(saved.at(-2)!.id).toBe('live-feed');
  await tv.getByRole('button',{name:'Pause new arrivals'}).click();
  await expect(tv.getByRole('button',{name:'Show new arrivals again'})).toBeVisible();
  // Both settings sections share one version: a TV save does not make the next mode change stale, nor the reverse.
  await page.getByRole('group',{name:'Mode'}).getByRole('button',{name:'Quiet'}).click();
  await expect.poll(async()=>(await ml.db.query<{mode:string}>('select mode from app_private.ml_settings')).rows[0].mode).toBe('quiet');
  await tv.getByRole('button',{name:'Show new arrivals again'}).click();
  await expect(tv.getByRole('button',{name:'Pause new arrivals'})).toBeVisible();
  await expect(page.locator('.ui-notice[data-tone=danger]')).toHaveCount(0);
  // An unsaved screen change survives a mode change made before saving it.
  await tv.getByLabel('Seconds for Garden').fill('90');
  await page.getByRole('group',{name:'Mode'}).getByRole('button',{name:'Normal'}).click();
  await expect.poll(async()=>(await ml.db.query<{mode:string}>('select mode from app_private.ml_settings')).rows[0].mode).toBe('normal');
  await expect(tv.getByLabel('Seconds for Garden')).toHaveValue('90');
  await expect(tv.getByRole('button',{name:'Save screens'})).toBeEnabled();
  ml.as(member.eira);await page.reload();
  await page.getByRole('group',{name:'Manage views'}).getByRole('button',{name:/^Settings/}).click();
  await expect(page.getByText('A manager or the owner changes the TV.')).toBeVisible();
  await expect(page.getByRole('region',{name:'TV'}).getByRole('checkbox',{name:'Garden'})).toBeDisabled();
 }finally{await ml.close();}
});


test('Manage fits narrow phone settings with long labels and reachable tabs',async({page},testInfo)=>{
 await page.setViewportSize({width:320,height:740});
 await page.emulateMedia({colorScheme:'dark'});
 const ml=await openManage(page,{as:member.gina});
 try{
  await ml.open();
  const tabs=page.getByRole('group',{name:'Manage views'});
  expect(await tabs.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
  await tabs.getByRole('button',{name:'Settings'}).press('Enter');
  const screen=page.locator('.mlm-screens li').filter({has:page.getByRole('checkbox',{name:'Live feed'})});
  await expect(screen.getByRole('spinbutton')).toBeVisible();
  expect(await screen.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
  expect((await screen.getByRole('button',{name:'Move Live feed earlier'}).boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await testInfo.attach('Manage 320',{body:await page.locator('.mlm-page').screenshot({path:testInfo.outputPath('manage-320.png'),animations:'disabled'}),contentType:'image/png'});
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  expect(await screen.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
  await tabs.getByRole('button',{name:'Insights'}).press('Enter');
  const dates=page.locator('.mlm-range');
  await expect(dates).toBeVisible();
  expect(await dates.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 }finally{await ml.close();}
});
