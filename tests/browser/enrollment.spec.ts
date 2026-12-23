import {test,expect} from '@playwright/test';
import {unassignedPreview} from '../../lib/enrollment-demo';
test('First time here asks for a name and an email, never a password',async({page,request})=>{
 await page.goto('/sign-up');await expect(page.getByRole('heading',{name:'First time here?'})).toBeVisible();
 await expect(page.getByText('Sign-in links will open once email delivery is ready', {exact:false})).toBeVisible();
 for(const [label,auto] of [['First name','given-name'],['Last name','family-name'],['Email','email']]){
  await expect(page.getByLabel(label,{exact:true})).toHaveAttribute('autocomplete',auto);
  await expect(page.getByLabel(label,{exact:true})).toHaveAttribute('required','');
 }
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await expect(page.getByText('If you RSVP’d for the concert, use that email.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Email me a link',exact:true})).toBeDisabled();
 const response=await request.post('/api/auth/sign-up',{data:{email:'test@example.invalid',firstName:'Test',lastName:'Example'}});expect(response.status()).toBe(503);
 expect(response.headers()['cache-control']).toContain('no-store');
});
test('old request access links and printed cards open First time here',async({page})=>{
 await page.goto('/request-access');await expect(page).toHaveURL(/\/sign-up$/);
});
test('Unassigned member shows own profile and no group navigation at phone size',async({page})=>{
 await page.setViewportSize({width:320,height:740});await page.goto('/enrollment-preview');
 await expect(page.getByRole('heading',{name:'My placement'})).toBeVisible();
 await expect(page.locator('.unassigned-placement').first().locator('dd')).toHaveText(['Unassigned','Unassigned','Unassigned']);
 await expect(page.getByText('First name',{exact:true})).toBeVisible();
 await expect(page.getByText('Last name',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open your group directory'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('leader must choose the hierarchy and explicitly verify before assigning',async({page})=>{
 await page.goto('/enrollment-preview');await page.getByRole('button',{name:/Fictional signup lifecycle/}).click();await page.getByRole('option',{name:'Authorized membership leader'}).click();
 await page.getByRole('button',{name:'Manage',exact:true}).click();
 await page.getByRole('button',{name:'Placement',exact:true}).click();
 const queue=page.locator('section').filter({has:page.getByRole('heading',{name:'Unassigned members',exact:true})});
 const pick=(label:RegExp,option:string)=>queue.getByRole('button',{name:label}).click()
  .then(()=>queue.getByRole('option',{name:option,exact:true}).click());
 await expect(queue.getByRole('button',{name:/^Group /})).toBeDisabled();
 await pick(/^Age category /,'Demo Age Category');
 await pick(/^Group /,'Demo Group A');
 const unit=queue.getByRole('button',{name:/^Unit /});
 const submit=queue.getByRole('button',{name:'Verify and assign member'});
 const form=queue.locator('form').filter({has:page.getByRole('button',{name:'Verify and assign member'})});
 expect(await form.evaluate((el:HTMLFormElement)=>new FormData(el).has('unitId'))).toBe(false);
 await queue.getByLabel('Verification and placement reason').fill('Independently verified fictional identity');
 await submit.click();
 await expect(queue.getByRole('alert')).toHaveText('Choose an option for unit.');
 await expect(unit).toBeFocused();
 await pick(/^Unit /,'Demo Unit A1');
 await expect(queue.locator('.placement-path')).toContainText('Demo Unit A1');
 await submit.click();
 await expect(queue.getByText('Verify membership and choose an authorized unit.')).toBeVisible();
 await pick(/^Membership and identity verified /,'I independently verified membership and identity');
 await queue.getByRole('button',{name:'Verify and assign member'}).click();
 await expect(queue.getByText('No members are waiting for initial placement.')).toBeVisible();
 await expect(page.getByText('enrollment / assign',{exact:true})).toBeVisible();
});
test('leader can decline an unverified signup with retained history',async({page})=>{
 await page.goto('/enrollment-preview');await page.getByRole('button',{name:/Fictional signup lifecycle/}).click();await page.getByRole('option',{name:'Authorized membership leader'}).click();await page.getByRole('button',{name:'Manage',exact:true}).click();await page.getByRole('button',{name:'Placement',exact:true}).click();
 await page.getByText('Decline this signup',{exact:true}).click();await page.getByLabel('Reason for declining').fill('Verified fictional duplicate profile');await page.getByRole('button',{name:'Decline signup',exact:true}).click();
 await expect(page.getByText('enrollment / reject',{exact:true})).toBeVisible();
});
test('real member routes render intake as an own-record screen even on manage URL',async({page})=>{
 await page.route('**/api/members',r=>r.fulfill({json:unassignedPreview()}));await page.route('**/api/members/experience',r=>r.fulfill({status:503,json:{error:'No member access'}}));
 await page.goto('/members/manage?tab=manage');await expect(page.getByRole('heading',{name:'My placement'})).toBeVisible();await expect(page.getByRole('button',{name:'Manage',exact:true})).toHaveCount(0);
 await page.goto('/members');await expect(page.getByRole('heading',{name:'My profile'})).toBeVisible();
});
test('the emailed link leads a first-time member to choose a password',async({page})=>{
 const sent:Record<string,string>[]=[];
 await page.route('**/api/auth/confirm',r=>{sent.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,next:'/reset-password?choose=first'}});});
 await page.route('**/api/auth/password',r=>r.fulfill({status:401,json:{error:'This link was already used or is too old. Ask for a new one.'}}));
 await page.goto('/auth/continue#token_hash=synthetic-long-confirmation-token-value&type=recovery&first=1');
 await expect(page.getByRole('heading',{name:'Welcome'})).toBeVisible();
 expect(sent).toHaveLength(0);
 await page.getByRole('button',{name:'Continue'}).click();
 await expect(page.getByRole('heading',{name:'Choose your password'})).toBeVisible();
 expect(sent).toHaveLength(1);
 await page.getByLabel('Password',{exact:true}).fill('fictional-password');
 await page.getByLabel('Same password again').fill('fictional-password');
 await page.getByRole('button',{name:'Save and open the app'}).click();
 await expect(page.locator('main.lvz-auth').getByRole('alert')).toContainText('already used or is too old');
 await expect(page.getByRole('link',{name:'Get a new link'})).toHaveAttribute('href','/sign-up');
});
test('a busy moment keeps the link for another try',async({page})=>{
 let calls=0;
 await page.route('**/api/auth/confirm',r=>r.fulfill(++calls===1?{status:429,json:{error:'Many people are signing in right now. Wait a minute, then tap the button again.'}}:{json:{ok:true,next:'/reset-password?choose=first'}}));
 await page.goto('/auth/continue#token_hash=synthetic-long-confirmation-token-value&type=recovery&first=1');
 await page.getByRole('button',{name:'Continue'}).click();
 await expect(page.locator('main.lvz-auth').getByRole('alert')).toContainText('Many people are signing in');
 await page.getByRole('button',{name:'Continue'}).click();
 await expect(page.getByRole('heading',{name:'Choose your password'})).toBeVisible();
});
test('a used link offers a new one',async({page})=>{
 await page.route('**/api/auth/confirm',r=>r.fulfill({status:401,json:{error:'This link was already used or is too old. Get a new one.'}}));
 await page.goto('/auth/continue#token_hash=synthetic-long-confirmation-token-value&type=signup&first=1');
 await page.getByRole('button',{name:'Continue'}).click();
 await expect(page.locator('main.lvz-auth').getByRole('alert')).toContainText('Get a new one');
 await expect(page.getByRole('link',{name:'Get a new link'})).toHaveAttribute('href','/sign-up');
});

test('signup completion state survives refresh without retaining personal details',async({page})=>{
 await page.goto('/sign-up');
 await page.evaluate(()=>sessionStorage.setItem('lvz:signup:check-email',String(Date.now())));
 await page.reload();
 await expect(page.getByRole('heading',{name:'Check your email'})).toBeVisible();
 await expect(page.getByLabel('First name',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Use a different email'}).click();
 await expect(page.getByLabel('First name',{exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole('heading',{name:'First time here?'})).toBeVisible();
});

test('fragment-based email confirmation can be refreshed before pressing Continue',async({page})=>{
 const posts:string[]=[];
 page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/auth/confirm'))posts.push(r.url());});
 await page.goto('/auth/continue#token_hash=synthetic-long-confirmation-token-value&type=signup');
 await expect(page.getByRole('button',{name:'Continue'})).toBeEnabled();
 expect(page.url()).not.toContain('token_hash=');
 await page.reload();
 await expect(page.getByRole('button',{name:'Continue'})).toBeEnabled();
 expect(posts).toHaveLength(0);
});

for (const path of ['/members', '/members/manage']) {
 test('a late member workspace read cannot restore a revoked session on '+path, async ({page}) => {
  let phase: 'initial' | 'hold' | 'deny' = 'initial';
  let held = false;
  let release!: () => void;
  let completed = false;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/members', async route => {
   const phaseAtStart = phase;
   if (phaseAtStart === 'hold') { held = true; await hold; }
   try {
    await route.fulfill(phaseAtStart === 'deny'
     ? {status: 401, json: {error: 'Synthetic session ended.'}}
     : {json: unassignedPreview()});
   } finally { if (phaseAtStart === 'hold') completed = true; }
  });
  await page.goto(path);
  await expect(page.getByRole('heading', {name: 'My placement'})).toBeVisible();
  phase = 'hold';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => held).toBe(true);
  phase = 'deny';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('status')).toContainText('Synthetic session ended.');
  release();
  await expect.poll(() => completed).toBe(true);
  await expect(page.getByRole('heading', {name: 'My placement'})).toHaveCount(0);
 });
}

for (const width of [320,390,768]) {
 test('account entry stays within the viewport at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:width===768?430:740});
  await page.emulateMedia({colorScheme:width===390?'light':'dark',reducedMotion:'reduce'});
  for(const path of ['/sign-in','/sign-up','/reset-password','/reset-password?choose=first','/activate','/auth/continue']){
   await page.goto(path);
   const surface=page.locator('main.lvz-auth');
   await expect(surface.getByRole('heading',{level:1})).toBeVisible();
   await page.evaluate(()=>{
    const root=document.documentElement;
    const style=getComputedStyle(root);
    for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
     const token='--lvz-text-'+size;
     root.style.setProperty(token,`${parseFloat(style.getPropertyValue(token))*2}px`);
    }
   });
   expect(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth+1),path).toBe(true);
  }
 });
}

test('activation exposes valid username rules and pending feedback',async({page})=>{
 let release!:()=>void;
 const hold=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/auth/activate',async route=>{
  await hold;
  await route.fulfill({status:400,json:{error:'Use the newest fictional invitation.'}});
 });
 await page.goto('/activate');
 const username=page.getByLabel('Choose a username');
 await username.fill('a?z');
 expect(await username.evaluate((field:HTMLInputElement)=>field.validity.patternMismatch)).toBe(true);
 await username.fill('a-z');
 expect(await username.evaluate((field:HTMLInputElement)=>field.validity.valid)).toBe(true);
 const password=page.getByLabel('New password');
 await username.press('Tab');
 await expect(password).toBeFocused();
 await password.fill('fictional-password');
 try {
  await password.press('Enter');
  await expect(page.getByRole('button',{name:'Activating…'})).toBeDisabled();
 }finally{release();}
 await expect(page.locator('.lvz-auth-card').getByRole('status')).toHaveText('Use the newest fictional invitation.');
});

test('forgot password asks for one thing and says when the network is busy',async({page})=>{
 let busy=true;
 await page.route('**/api/auth/recover',route=>route.fulfill(busy
  ?{status:429,json:{error:'Too many people are trying from this network right now. Wait 15 minutes, or switch from Wi-Fi to your phone’s own data.'}}
  :{json:{message:'Fictional recovery request received.'}}));
 await page.goto('/reset-password');
 await page.getByLabel('Email or username').fill('sample@example.invalid');
 await page.getByRole('button',{name:'Email me a link'}).click();
 await expect(page.locator('main.lvz-auth').getByRole('alert')).toContainText('Wait 15 minutes');
 await expect(page.getByLabel('Email or username')).toHaveValue('sample@example.invalid');
 busy=false;
 await page.getByRole('button',{name:'Email me a link'}).click();
 await expect(page.locator('main.lvz-auth').getByRole('status')).toHaveText('Fictional recovery request received.');
});

test('signup on the closed Duo clears Safari’s floating toolbar at normal text size',async({page})=>{
 // Safari reserves a side rail on the 466 by 678 outer screen. The test
 // deployment has an extra closure notice that the open signup form omits.
 await page.setViewportSize({width:380,height:678});
 await page.goto('/sign-up');
 await expect(page.locator('.lvz-auth-closed')).toBeVisible();
 await page.addStyleTag({content:'.lvz-auth-closed{display:none}'});
 const button=page.getByRole('button',{name:'Email me a link',exact:true});
 const box=await button.boundingBox();
 expect(box).not.toBeNull();
 expect(box!.height).toBeGreaterThanOrEqual(44);
 expect(box!.y+box!.height).toBeLessThanOrEqual(678-90);
});

