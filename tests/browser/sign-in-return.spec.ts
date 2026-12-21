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

test('the old teacher bookmark opens the Worship Duty section and keeps its sign-in return',async({request})=>{
 const old=await request.get('/modules/guidance-teachers',{maxRedirects:0});
 expect(old.status()).toBe(307);
 expect(old.headers().location).toBe('/modules/worship-duty/guidance-teachers');
 const section=await request.get(old.headers().location,{maxRedirects:0});
 expect(section.status()).toBe(307);
 expect(section.headers().location).toBe('/sign-in?continue=guidance-teachers');
});
