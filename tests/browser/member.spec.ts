import {test,expect} from '@playwright/test';
import {mockLocalBotChallenge} from './local-bot-challenge';
const member=(n:number)=>`44444444-4444-4444-8444-${String(n).padStart(12,'0')}`;
test('phone member preview fits viewport and ordinary directory is names only',async({page})=>{await page.goto('/member-preview');await page.getByLabel('Fictional account',{exact:true}).selectOption(member(107));await page.locator('.member-tabs').getByRole('button',{name:'My Group',exact:true}).click();await expect(page.locator('.name-list')).toContainText('Gina Example');await expect(page.locator('.name-list')).not.toContainText('Cara Example');await expect(page.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();});
test('authorized name edit creates visible audit entry',async({page})=>{await page.goto('/member-preview');await page.getByRole('button',{name:'Manage',exact:true}).click();await page.getByRole('button',{name:/Gina Example/}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('Official display name').fill('Gina Corrected');await dialog.getByLabel('Reason for this change').first().fill('Verified fictional spelling correction');await dialog.getByRole('button',{name:'Save name'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:/Gina Corrected/})).toBeVisible();await expect(page.locator('.audit-row')).toContainText('Verified fictional spelling correction');});
test('inactive fictional account cannot access workspace',async({page})=>{await page.goto('/member-preview');await page.getByLabel('Fictional account',{exact:true}).selectOption(member(106));await expect(page.getByRole('status')).toContainText('inactive');await expect(page.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);});
test('real sign-in fails closed without isolated configuration',async({page,baseURL})=>{
 await mockLocalBotChallenge(page,baseURL);
 await page.goto('/sign-in');
 await page.getByLabel('Username or email').fill('demo_101');
 await page.getByLabel('Password',{exact:true}).fill('fictional-password-not-real');
 const denied=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/auth/sign-in'&&response.request().method()==='POST');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 const response=await denied;
 expect(response.status()).toBe(503);
 expect(response.headers()['cache-control']).toContain('no-store');
 await expect(page.getByRole('status')).toContainText('not activated');
 await expect(page).toHaveURL(/\/sign-in$/);
});
test('anonymous APIs return no member information',async({request})=>{const response=await request.get('/api/members');expect(response.status()).toBe(401);expect(response.headers()['cache-control']).toContain('no-store');expect(await response.text()).not.toContain('Gina');const write=await request.post('/api/members/command',{data:{action:'member.rename'}});expect(write.ok()).toBeFalsy();});
test('request approval requires choosing the existing member before simulating an invitation',async({page})=>{
 await page.goto('/member-preview');
 await page.getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Access',exact:true}).click();
 const requests=page.locator('section').filter({has:page.getByRole('heading',{name:'Account access requests',exact:true})});
 const target=requests.getByLabel('Existing unlinked member');
 await expect(target).toHaveValue('');
 await requests.getByLabel('Identity verified').selectOption('yes');
 await requests.getByLabel('Reason for this change').fill('Independently verified fictional member');
 await requests.getByRole('button',{name:'Record review'}).click();
 await expect(target).toBeFocused();
 await expect(requests.getByRole('button',{name:'Record review'})).toBeVisible();
 await target.selectOption(member(109));
 await requests.getByRole('button',{name:'Record review'}).click();
 await expect(requests).toContainText('approved');

 const invites=page.locator('section').filter({has:page.getByRole('heading',{name:'Member invitations',exact:true})});
 await invites.getByLabel('Verified personal email').fill('test-109@example.invalid');
 await invites.getByLabel('Reason for this change').fill('Approved fictional account request');
 await invites.getByRole('button',{name:'Simulate invitation'}).click();
 await expect(invites).toContainText('simulated');
 await expect(page.getByRole('status')).toContainText('No email was sent');
});
test('technical controls list account usernames without ministry management',async({page})=>{await page.goto('/member-preview');await page.getByLabel('Fictional account',{exact:true}).selectOption(member(104));await page.getByRole('button',{name:'Manage',exact:true}).click();await expect(page.getByRole('heading',{name:'Sign-in account controls',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Members you manage',exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'Account access requests',exact:true})).toHaveCount(0);});
test('legacy confirmation GET does not verify an account',async({request})=>{const response=await request.get('/auth/confirm?token_hash=synthetic&type=recovery',{maxRedirects:0});expect(response.status()).toBe(307);expect(response.headers().location).toContain('use-current-confirmation');});

