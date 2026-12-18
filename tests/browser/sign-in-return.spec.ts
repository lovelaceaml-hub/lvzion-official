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
 for(const app of ['announcements','contacts','continuous-display','guidance-teachers','work-mission-prayer','worship-duty']){
  const response=await request.get('/modules/'+app,{maxRedirects:0});
  expect(response.status(),app).toBe(307);
  expect(response.headers().location,app).toBe('/sign-in?continue='+app);
 }
});
