import {expect,test} from '@playwright/test';
import {mkdir} from 'node:fs/promises';

const enabled=process.env.LVZ_TALK_MODERATION_ENABLED==='true';
const pending='10000000-0000-4000-8000-000000000041';
const history='10000000-0000-4000-8000-000000000042';
const proof=process.env.LVZ_TALK_REVIEW_PROOF_DIR;

test.beforeEach(async({page,context,baseURL},info)=>{
 await context.addCookies([{name:'review-fixture',value:info.testId,url:baseURL!}]);
 // All fixture calls stay on loopback. Unmounted frame endpoints get a local empty response.
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/talk/reports'))return route.fulfill({status:404,json:{}});
  return route.continue();
 });
});

test('default-off gate closes the review page and hides the Home entry',async({page,request})=>{
 test.skip(enabled);
 expect((await page.goto('/talk/reports'))?.status()).toBe(404);
 expect((await request.get('/api/talk/reports/count')).status()).toBe(404);
 await page.goto('/review-home');
 await expect(page.getByRole('heading',{name:'Needs you'})).toBeVisible();
 await expect(page.getByRole('link',{name:/Talk reports/})).toHaveCount(0);
});

test('signed-out review uses the fixed sign-in return',async({page})=>{
 test.skip(!enabled);
 await page.goto('/talk/reports?case='+pending);
 await expect(page).toHaveURL(/\/sign-in\?continue=talk-reports$/);
 await expect(page.getByRole('link',{name:'Continue after sign-in'})).toHaveAttribute('href','/talk/reports');
});

test('moderation queue is generic and an outside owner can confirm removal of the exact case',async({page,context,baseURL})=>{
 test.skip(!enabled);
 await context.addCookies([{name:'review-role',value:'owner',url:baseURL!}]);
 await page.goto('/review-home');
 const home=page.getByRole('link',{name:'Talk reports, 1 open case'});
 await expect(home).toBeVisible();
 await expect(page.getByText(/Fictional Casey Lin|Fictional reported post/)).toHaveCount(0);
 if(proof){await mkdir(proof,{recursive:true});await page.screenshot({path:proof+'/Needs you - Phone.png',fullPage:true});}
 await home.press('Enter');
 const row=page.getByRole('link',{name:/Talk report Reported/});
 await expect(row).toBeVisible();
 await expect(page.getByText(/Fictional Casey Lin|Fictional reported post|Fictional queue-only private text/)).toHaveCount(0);
 await row.press('Enter');
 const title=page.getByRole('heading',{name:'Open case'});
 await expect(title).toBeFocused();
 await expect(page.getByText('Fictional Casey Lin')).toBeVisible();
 await expect(page.getByText('Fictional reported post')).toBeVisible();
 await expect(page.getByText(/Fictional private room|Fictional attachment|Fictional surrounding/)).toHaveCount(0);
 await page.getByRole('link',{name:'All reports'}).press('Enter');
 await expect(row).toBeFocused();
 await row.press('Enter');
 await expect(title).toBeFocused();
 const remove=page.getByRole('button',{name:'Remove post',exact:true});
 const sheet=page.getByRole('dialog',{name:'Remove this post?'});
 await remove.press('Enter');
 await expect(sheet.getByRole('button',{name:'Cancel'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(sheet).toHaveCount(0);
 await expect(remove).toBeFocused();

 for(const [width,height] of [[320,740],[390,844],[466,678],[669,951],[951,669]]){
  await page.setViewportSize({width,height});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.setViewportSize({width:669,height:951});
 const queue=page.getByRole('region',{name:'Queue',exact:true});
 const allReports=page.getByRole('link',{name:'All reports'});
 await expect(queue).toBeVisible();
 await expect(allReports).toBeHidden();
 await page.evaluate(()=>{document.documentElement.dataset.lvzBeside='';});
 await expect(queue).toBeHidden();
 await expect(allReports).toBeVisible();
 await allReports.press('Enter');
 await expect(row).toBeFocused();
 await row.press('Enter');
 await expect(title).toBeFocused();
 await remove.press('Enter');
 await expect(sheet.getByRole('button',{name:'Cancel'})).toBeFocused();
 const besideBox=(await sheet.boundingBox())!;
 expect(besideBox.x+besideBox.width).toBeLessThanOrEqual(669/2);
 await page.keyboard.press('Escape');
 await expect(remove).toBeFocused();
 await page.evaluate(()=>{delete document.documentElement.dataset.lvzBeside;});
 await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 await page.emulateMedia({colorScheme:'dark'});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>{document.documentElement.style.fontSize='';});
 await page.emulateMedia({colorScheme:'light'});
 if(proof)await page.screenshot({path:proof+'/Case - Duo owner.png',fullPage:true});
 await remove.press('Enter');
 await expect(sheet.getByRole('button',{name:'Cancel'})).toBeFocused();
 if(proof)await page.screenshot({path:proof+'/Confirm removal - Duo.png',fullPage:true});
 const request=page.waitForRequest(request=>request.method()==='POST'&&request.url().endsWith('/api/talk/reports/'+pending));
 await sheet.getByRole('button',{name:'Confirm removal'}).press('Enter');
 expect((await request).postDataJSON()).toEqual({outcome:'removed',confirmed:true});
 await expect(page.getByRole('heading',{name:'Post removed'})).toBeVisible();
 await expect(page.getByText('Fictional Casey Lin')).toBeVisible();
 await expect(page.getByText(/Fictional reported post|Fictional personal information report/)).toHaveCount(0);
 await page.goto('/review-home');
 await expect(home).toHaveCount(0);
});

test('a malformed case link returns keyboard focus to the queue',async({page,context,baseURL})=>{
 test.skip(!enabled);
 await context.addCookies([{name:'review-role',value:'owner',url:baseURL!}]);
 await page.goto('/talk/reports?case=invalid');
 await expect(page.getByRole('heading',{name:'Case',exact:true})).toBeFocused();
 await expect(page.getByText('This report is unavailable for your account.')).toBeVisible();
 await page.getByRole('link',{name:'All reports'}).press('Enter');
 await expect(page.getByRole('heading',{name:'Queue',exact:true})).toBeFocused();
});

test('author roles, stale eligibility, and closed history remain case-scoped',async({page,context,baseURL})=>{
 test.skip(!enabled);
 const setRole=(value:string)=>context.addCookies([{name:'review-role',value,url:baseURL!}]);
 for(const role of ['author','owner-author','outsider']){
  await setRole(role);
  await page.goto('/talk/reports?case='+pending);
  await expect(page.getByText('This report is unavailable for your account.')).toBeVisible();
  await expect(page.getByText(/Fictional Casey Lin|Fictional reported post/)).toHaveCount(0);
 }
 await setRole('moderator');
 await page.goto('/talk/reports?case='+history);
 await expect(page.getByRole('heading',{name:'Report expired'})).toBeVisible();
 await expect(page.getByText('Fictional Casey Lin')).toBeVisible();
 await expect(page.getByText(/Fictional reported post|Fictional personal information report/)).toHaveCount(0);
 await page.goto('/talk/reports?case='+pending);
 await expect(page.getByText('Fictional reported post')).toBeVisible();
 await page.getByRole('button',{name:'Remove post',exact:true}).press('Enter');
 await expect(page.getByRole('dialog').getByRole('button',{name:'Cancel'})).toBeFocused();
 await setRole('revoked');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('This report is unavailable for your account.')).toBeVisible();
 await expect(page.getByText('Fictional reported post')).toHaveCount(0);
 await expect(page.getByRole('dialog',{name:'Remove this post?'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Case',exact:true})).toBeFocused();
 await setRole('moderator');
 await page.goto('/talk/reports?case='+pending);
 await page.getByRole('button',{name:'Remove post',exact:true}).click();
 const sheet=page.getByRole('dialog',{name:'Remove this post?'});
 await expect(sheet).toBeVisible();
 await setRole('revoked');
 await sheet.getByRole('button',{name:'Confirm removal'}).click();
 await expect(page.getByText('This report is unavailable for your account.')).toBeVisible();
 await expect(page.getByText(/Fictional Casey Lin|Fictional reported post/)).toHaveCount(0);
 await setRole('moderator');
 await page.goto('/talk/reports?case='+pending);
 await page.getByRole('button',{name:'Dismiss',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Report dismissed'})).toBeVisible();
 await expect(page.getByText('Fictional reported post')).toHaveCount(0);
 await setRole('missing');
 await page.goto('/talk/reports?case='+pending);
 await expect(page.getByText('This report could not be opened.')).toBeVisible();
 await expect(page.getByText(/Fictional Casey Lin|Fictional reported post/)).toHaveCount(0);
});
