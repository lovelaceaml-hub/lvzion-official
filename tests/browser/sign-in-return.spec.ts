import {test,expect,type Page} from '@playwright/test';
import {mockLocalBotChallenge} from './local-bot-challenge';

/** Fictional sign-in: the server's yes is made up here, so this checks only where the page goes next. */
async function signIn(page:Page,path:string,baseURL?:string){
 await mockLocalBotChallenge(page,baseURL);
 await page.route('**/api/auth/sign-in',r=>r.fulfill({json:{ok:true,next:'/members'}}));
 await page.goto(path);
 await page.getByLabel('Username or email').fill('demo_101');
 await page.getByLabel('Password',{exact:true}).fill('fictional-password-not-real');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
}
test('a signed-out member returns to Study Rooms after signing in',async({page,baseURL})=>{
 await page.goto('/modules/study-rooms');
 for(const place of ['banner','main'] as const)await expect(page.getByRole(place).getByRole('link',{name:'Sign in',exact:true})).toHaveAttribute('href','/sign-in?continue=study-rooms');
 await signIn(page,'/sign-in?continue=study-rooms',baseURL);
 await expect(page).toHaveURL(baseURL+'/modules/study-rooms');
});
test('a signed-out member returns to the Talk view they opened',async({page,baseURL})=>{
 await page.route('**/api/talk/**',route=>route.fulfill({status:401,json:{error:'Sign in to continue.'}}));
 await page.goto('/talk/saved');
 const link=page.locator('main').getByRole('link',{name:'Sign in',exact:true});
 await expect(link).toHaveAttribute('href','/sign-in?continue=talk-saved');
 await signIn(page,'/sign-in?continue=talk-saved',baseURL);
 await expect(page).toHaveURL(baseURL+'/talk/saved');
});

test('member management and the lobby help card keep their destinations after sign-in',async({page,request,baseURL})=>{
 const helpCard=await request.get('/members/help-card',{maxRedirects:0});
 expect(helpCard.status()).toBe(307);
 expect(helpCard.headers().location).toBe('/sign-in?continue=members-help-card');

 await page.route('**/api/members',route=>route.fulfill({status:401,json:{error:'Sign in to continue.'}}));
 await page.goto('/members/manage');
 const signInLink=page.getByRole('main').getByRole('link',{name:'Sign in',exact:true});
 await expect(signInLink).toHaveAttribute('href','/sign-in?continue=members-manage');
 await signIn(page,'/sign-in?continue=members-manage',baseURL);
 await expect(page).toHaveURL(baseURL+'/members/manage?tab=manage');
});

test('plain sign-in still lands on Home',async({page,baseURL})=>{
 await signIn(page,'/sign-in',baseURL);
 await expect(page).toHaveURL(baseURL+'/members');
});
for(const value of ['https://evil.example','//evil.example','/\\evil.example','javascript:alert(1)','/modules/study-rooms','study-rooms&continue=https://evil.example'])
 test(`sign-in refuses to continue to ${value}`,async({page,baseURL})=>{
  await signIn(page,'/sign-in?continue='+(value.includes('&')?value:encodeURIComponent(value)),baseURL);
  await expect(page).toHaveURL(baseURL+'/members');
 });
test('apps that check on the server send a signed-out visitor to sign in and back',async({request})=>{
 for(const app of ['announcements','contacts','continuous-display','work-mission-prayer','worship-duty']){
  const response=await request.get('/modules/'+app,{maxRedirects:0});
  expect(response.status(),app).toBe(307);
  expect(response.headers().location,app).toBe('/sign-in?continue='+app);
 }
});

for(const team of ['brothers','sisters']){
 test(`Work Mission ${team} returns through sign-in only when teams are enabled`,async({page,request,baseURL})=>{
  const enabled=process.env.LVZ_WORK_MISSION_TEAMS_ENABLED==='true';
  const original='/modules/work-mission-prayer?team='+team;
  const destination=enabled?original:'/members';
  const signInPath='/sign-in?continue=work-mission-'+team;
  const denied=await request.get(original,{maxRedirects:0});
  expect(denied.status()).toBe(307);
  expect(denied.headers().location).toBe(enabled?signInPath:'/sign-in?continue=work-mission-prayer');
  // Stop at the intended destination without opening a real signed-in workspace.
  await page.route('**'+destination,r=>r.fulfill({body:'Fictional member destination',contentType:'text/html'}));
  await signIn(page,signInPath,baseURL);
  await expect(page).toHaveURL(baseURL+destination);
  await expect(page.getByText('Fictional member destination')).toBeVisible();
 });
}

test('malformed team bookmarks keep the normal permission-safe sign-in return',async({request})=>{
 for(const team of ['Sisters','sisters%20','brothers&team=sisters','https%3A%2F%2Fexample.invalid']){
  const response=await request.get('/modules/work-mission-prayer?team='+team,{maxRedirects:0});
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe('/sign-in?continue=work-mission-prayer');
 }
});

test('a former Guidance Teachers bookmark opens Worship Duty',async({request})=>{
 const response=await request.get('/modules/guidance-teachers',{maxRedirects:0});
 expect(response.status()).toBe(307);
 expect(response.headers().location).toBe('/modules/worship-duty');
});

test('core sign-in fits enlarged text and keeps keyboard access to help',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 await page.goto('/sign-in');
 const surface=page.locator('main.lvz-auth--compact');
 await expect(surface.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
 await expect(page.getByText('LV Zion',{exact:true})).toHaveCount(1);
 await expect(page.locator('a[href="/sign-up"]')).toHaveCount(1);
 await expect(page.getByRole('banner').getByRole('link',{name:'Create account'})).toBeVisible();
 await expect(surface.locator('.lvz-auth-card')).not.toHaveClass(/ui-glass/);
 await page.evaluate(()=>{
  const root=document.documentElement;
  const style=getComputedStyle(root);
  for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
   const token='--lvz-text-'+size;
   root.style.setProperty(token,`${parseFloat(style.getPropertyValue(token))*2}px`);
  }
 });
 expect(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 const password=page.getByLabel('Password',{exact:true});
 await password.focus();
 await password.press('Tab');
 await expect(page.getByRole('link',{name:'Forgot your password?'})).toBeFocused();
});

test('event sign-in keeps its own shell and setup link',async({page})=>{
 await page.goto('/concert/sign-in');
 const surface=page.locator('[data-lvz-module="concert"] main.lvz-auth');
 await expect(surface.getByRole('heading',{name:'Sign in to manage the event'})).toBeVisible();
 await expect(surface).not.toHaveClass(/lvz-auth--compact/);
 await expect(surface.getByRole('link',{name:'Set up a concert registration account'})).toHaveAttribute('href','/concert/setup');
});

for(const [width,height] of [[320,740],[390,844],[466,678],[669,951],[951,669]]){
 test('account help follows the available panes at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height});
  for(const route of ['/sign-up','/request-access','/reset-password']){
   await page.goto(route);
   const shell=page.locator('main.lvz-auth--split');
   const form=shell.locator('.lvz-auth-main');
   const help=shell.getByRole('complementary',{name:'Account help'});
   await expect(form.getByRole('heading',{level:1})).toBeVisible();
   await expect(help).toBeVisible();
   const primary=(await form.boundingBox())!;
   const secondary=(await help.boundingBox())!;
   if(width>=640){
    expect(primary.x+primary.width).toBeLessThan(secondary.x);
    expect(secondary.x+secondary.width).toBeLessThanOrEqual(width);
   }else{
    expect(secondary.y).toBeGreaterThanOrEqual(primary.y+primary.height-1);
   }
   expect(await shell.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
 });
}

test('Little beside signup collapses the help and name rows without overflow',async({page})=>{
 await page.setViewportSize({width:669,height:951});
 await page.emulateMedia({colorScheme:'dark'});
 await page.goto('/sign-up');
 const shell=page.locator('main.lvz-auth--split');
 await page.evaluate(()=>{
  const root=document.documentElement, style=getComputedStyle(root);
  for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
   const name='--lvz-text-'+size;
   root.style.setProperty(name,parseFloat(style.getPropertyValue(name))*2+'px');
  }
  root.setAttribute('data-lvz-beside','');
 });
 await expect(shell).toHaveCSS('display','block');
 const first=(await page.getByLabel('First name',{exact:true}).boundingBox())!;
 const last=(await page.getByLabel('Last name',{exact:true}).boundingBox())!;
 expect(last.y).toBeGreaterThan(first.y);
 const bounds=(await shell.boundingBox())!;
 expect(bounds.x+bounds.width).toBeLessThanOrEqual(335);
 expect(await shell.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

test('Duo sign-in keeps both credential fields and a wrapped error in one form',async({page,baseURL})=>{
 await page.setViewportSize({width:669,height:951});
 await mockLocalBotChallenge(page,baseURL);
 const message='Sign-in is temporarily unavailable. '+('Fictional status detail '.repeat(6)).trim();
 await page.route('**/api/auth/sign-in',route=>route.fulfill({status:503,json:{error:message}}));
 await page.goto('/sign-in');
 const form=page.locator('main.lvz-auth form');
 const identifier=form.getByLabel('Username or email');
 const password=form.getByLabel('Password',{exact:true});
 await identifier.fill('demo_101');
 await identifier.press('Tab');
 await expect(password).toBeFocused();
 await password.fill('fictional-password-not-real');
 await password.press('Enter');
 await expect(page.locator('main.lvz-auth').getByRole('status')).toHaveText(message);
 const first=(await identifier.boundingBox())!;
 const second=(await password.boundingBox())!;
 expect(second.x).toBe(first.x);
 expect(second.y).toBeGreaterThan(first.y);
 expect(await page.locator('main.lvz-auth').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});
