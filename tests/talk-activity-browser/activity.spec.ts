import {expect,test} from '@playwright/test';

const prefix='10000000-0000-4000-8000-0000000000';
const noticeId=prefix+'07';
const space=prefix+'01';
const thread=prefix+'03';
const mode=process.env.LVZ_TALK_V2_ENABLED==='true';

test('flag off hides both Activity entry points and protects the read endpoint',async({page,request})=>{
 test.skip(mode);
 expect((await page.goto('/talk/activity'))?.status()).toBe(404);
 expect((await request.get('/api/talk/activity/view')).status()).toBe(404);
 await page.goto('/home-fixture');
 await expect(page.getByRole('heading',{name:'Home fixture'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Activity',exact:true})).toHaveCount(0);
});

test('approved filters, scope and keyboard links work at phone and Duo sizes',async({page,request})=>{
 test.skip(!mode);
 await page.goto('/talk/activity');
 const list=page.getByRole('list',{name:'Activity'});
 const filters=page.getByRole('group',{name:'Activity filter'});
 const all=filters.getByRole('button',{name:'All',exact:true});
 const personal=filters.getByRole('button',{name:'For you',exact:true});
 await expect(list.getByRole('listitem')).toHaveCount(4);
 await expect(all).toHaveAttribute('aria-pressed','true');
 await expect(list).not.toContainText('Manager preview only');
 await expect(list).not.toContainText('Fictional notice body');
 await expect(list.getByRole('link',{name:/Casey Lin/})).toHaveAttribute('href','/talk/'+space+'#thread-'+thread);

 await all.focus();
 await page.keyboard.press('Tab');
 await expect(personal).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(personal).toHaveAttribute('aria-pressed','true');
 await expect(list).not.toContainText('Riley Park');
 await expect(list.getByRole('listitem')).toHaveCount(3);
 await all.click();
 await expect(list).toContainText('Riley Park');

 for(const width of [320,390,720,899,1440]){
  await page.setViewportSize({width,height:850});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.setViewportSize({width:320,height:850});
 await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(personal).toBeVisible();
 await page.emulateMedia({colorScheme:'dark'});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.emulateMedia({colorScheme:'light'});
 await page.evaluate(()=>{document.documentElement.style.fontSize='';});
 if(process.env.LVZ_ACTIVITY_PROOF_DIR){
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:process.env.LVZ_ACTIVITY_PROOF_DIR+'/activity-phone.png',animations:'disabled'});
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:process.env.LVZ_ACTIVITY_PROOF_DIR+'/activity-desktop.png',animations:'disabled'});
 }

 const response=await request.get('/api/talk/activity/view');
 expect(response.headers()['cache-control']).toContain('no-store');
 expect((await request.get('/api/talk/activity/view?memberId=other')).status()).toBe(400);
 const notice=list.getByRole('link',{name:/Updated arrival time/});
 await expect(notice).toHaveAttribute('href','/modules/announcements#notice-'+noticeId);
 await notice.focus();
 await page.keyboard.press('Enter');
 await expect(page.locator('#notice-'+noticeId)).toBeFocused();

 await page.goto('/home-fixture');
 await expect(page.getByRole('link',{name:'Activity',exact:true})).toHaveAttribute('href','/talk/activity');
});

test('missing migrations, retries, revoked scope and sign-in have safe fallbacks',async({page,context,baseURL})=>{
 test.skip(!mode);
 const setMode=(value:string)=>context.addCookies([{name:'lvz-activity-fixture',value,url:baseURL!}]);
 const list=page.getByRole('list',{name:'Activity'});
 await setMode('missing-talk');
 await page.goto('/talk/activity');
 await expect(page.getByText('Talk activity is unavailable right now.')).toBeVisible();
 await expect(page.getByRole('group',{name:'Activity filter'})).toHaveCount(0);
 await expect(list.getByRole('listitem')).toHaveCount(1);
 await expect(list).toContainText('Updated arrival time');

 await setMode('missing-both');
 await page.goto('/home-fixture');
 await expect(page.getByRole('link',{name:'Activity',exact:true})).toHaveCount(0);
 await setMode('missing-notices');
 await page.goto('/talk/activity');
 await expect(list.getByRole('listitem')).toHaveCount(3);
 await expect(list).not.toContainText('Updated arrival time');
 await setMode('empty');
 await page.reload();
 await expect(page.getByText('No activity yet.')).toBeVisible();
 await setMode('offline');
 await page.reload();
 const retry=page.getByRole('button',{name:'Try again'});
 await expect(retry).toBeVisible();
 await setMode('normal');
 await retry.click();
 await expect(list.getByRole('listitem')).toHaveCount(4);

 await setMode('revoked');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(list.getByRole('listitem')).toHaveCount(1);
 await expect(list).toContainText('Riley Park');
 await expect(list).not.toContainText('North Valley');
 await setMode('denied');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('Activity is unavailable for this account.')).toBeVisible();
 await expect(list).toHaveCount(0);
 await setMode('signed-out');
 await page.reload();
 await expect(page).toHaveURL(/\/sign-in\?continue=talk-activity$/);
 expect((await context.request.get('/api/talk/activity/view')).status()).toBe(401);
});
