// Groups & Gospel Planning on the real module route. API calls run the actual SQL in a disposable
// in-process database (see gospel-route-fixture.ts). Fictional people and places only.
import {test,expect,type Page} from '@playwright/test';
import {member,openGospel} from './gospel-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const saved=(page:Page)=>page.locator('.gp-app > [role=status]');

test('leader week: private update, draft, publication and overseer request with history',async({page})=>{
 const gp=await openGospel(page,{as:member.isla});
 await page.getByRole('tab',{name:'My Group'}).click();
 await expect(page.locator('.gp-section-heading h2')).toHaveText(['1Member Updates','2Gospel Review','3Gospel Plan','4Request for Overseer']);

 await page.getByRole('button',{name:'Add update'}).click();
 const update=page.getByRole('dialog',{name:'Add member update'});
 await update.getByLabel('Unit').selectOption({label:'Demo Unit A1'});
 await update.getByLabel('About (optional)').selectOption({label:'Gina Example'});
 await update.getByLabel('Update',{exact:true}).fill('Fictional private update');
 await update.getByLabel('Next action (optional)').fill('Fictional call');
 await update.getByLabel('I will take the next action').check();
 await update.getByRole('button',{name:'Add update'}).click();
 await expect(saved(page)).toContainText('Member update added');
 await expect(page.getByText('Fictional private update')).toBeVisible();

 await page.getByRole('button',{name:'Start draft'}).click();
 const draft=page.getByRole('dialog',{name:'Week draft'});
 await draft.getByLabel('Gospel Review').fill('Fictional review of the week');
 await draft.getByLabel('Gospel Plan').fill('Fictional plan for the week');
 await draft.getByLabel('Next action').fill('Fictional follow-up');
 await draft.getByRole('button',{name:'Save draft'}).click();
 await expect(page.getByText('not yet published')).toBeVisible();

 await gp.as(member.gina);
 await expect(page.getByText('No plan has been published for this week.')).toBeVisible();
 await expect(page.getByText('Fictional plan for the week')).toHaveCount(0);
 await expect(page.getByText('Fictional private update')).toHaveCount(0);

 await gp.as(member.isla);
 await page.getByRole('button',{name:'Publish to group'}).click();
 await expect(saved(page)).toContainText('Plan published');
 await page.getByRole('button',{name:'New request'}).click();
 const request=page.getByRole('dialog',{name:'New request for overseer'});
 await request.getByLabel('Request',{exact:true}).fill('Fictional request for guidance');
 await request.getByRole('button',{name:'Send request'}).click();
 await expect(page.getByText('Waiting for the overseer')).toBeVisible();
 await capture(page,'gospel-leader-week-phone');

 await gp.as(member.gina);
 await expect(page.getByText('Fictional plan for the week')).toBeVisible();
 await expect(page.getByText('Fictional review of the week')).toBeVisible();
 await expect(page.getByText('Fictional private update')).toHaveCount(0);
 await expect(page.getByText('Fictional request for guidance')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Add update'})).toHaveCount(0);
 await capture(page,'gospel-member-group-phone');

 await gp.as(member.eira);
 await page.getByRole('button',{name:/From Isla Example/}).click();
 const answer=page.getByRole('dialog',{name:'Request for overseer'});
 await answer.getByLabel('Your response').fill('Fictional question back');
 await answer.getByRole('button',{name:'Ask a question'}).click();
 await expect(page.getByText('Overseer asked a question')).toBeVisible();
 await expect(page.getByText('Fictional private update')).toHaveCount(0);

 await gp.as(member.isla);
 await page.getByRole('button',{name:/To Eira Example/}).click();
 const reply=page.getByRole('dialog',{name:'Request for overseer'});
 await expect(reply.getByText('Fictional question back')).toBeVisible();
 await reply.getByLabel('Your reply').fill('Fictional clarification');
 await reply.getByRole('button',{name:'Send reply'}).click();
 await gp.as(member.eira);
 await page.getByRole('button',{name:/From Isla Example/}).click();
 await answer.getByLabel('Your response').fill('Fictional answer');
 await answer.getByRole('button',{name:'Send answer'}).click();
 await gp.as(member.isla);
 await page.getByRole('button',{name:/To Eira Example/}).click();
 await expect(reply.locator('.gp-history li')).toHaveCount(4);
 await expect(reply.getByText('Fictional answer')).toBeVisible();
 await gp.close();
});

// My Preaching moved to the Preaching module on 2026-12-18; its flows are in tests/browser/preaching.spec.ts.

test('manager sets up places and roles without seeing ministry records',async({page})=>{
 const gp=await openGospel(page,{as:member.hugo,places:false});
 await page.getByRole('tab',{name:'Manage'}).click();
 await expect(page.getByText('Managing this app does not open any group plan')).toBeVisible();
 await page.getByLabel('New place').fill('Fictional Community Room');
 await page.getByRole('button',{name:'Add place'}).click();
 await expect(saved(page)).toContainText('Place added');
 await page.getByRole('button',{name:'Roles'}).click();
 await page.getByRole('combobox',{name:/^Member/}).selectOption('44444444-4444-4444-8444-000000000101');
 await page.getByRole('combobox',{name:/^Role/}).selectOption('schedule');
 await page.getByRole('combobox',{name:/^Scope/}).selectOption({label:'Demo Unit A1 only'});
 await page.getByRole('button',{name:'Assign role'}).click();
 await expect(saved(page)).toContainText('Role assigned');
 await expect(page.getByText('Ava Example · Scheduler')).toBeVisible();
 await capture(page,'gospel-manage-phone');
 await page.getByRole('tab',{name:'My Group'}).click();
 await expect(page.getByText('Demo Group B',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Add update'})).toHaveCount(0);
 await gp.as(member.gina);
 await expect(page.getByRole('tab',{name:'Manage'})).toHaveCount(0);
 await gp.close();
});

test('revoked access clears the screen on the next refresh',async({page})=>{
 const gp=await openGospel(page,{as:member.gina});
 await expect(page.getByRole('heading',{name:'This week'})).toBeVisible();
 // Apps are open to every signed-in member (2026-10-24), so access ends by suspending the account.
 await gp.sql(`update app_private.account_links set technical_enabled=false where member_id='44444444-4444-4444-8444-000000000107'`);
 await gp.as(member.gina);
 await expect(page.getByText('is not available for this account or group')).toBeVisible();
 await expect(page.getByRole('heading',{name:'This week'})).toHaveCount(0);
 await gp.close();
});

test('tabs switch by swipe and the bottom navigation, with Apps in the header',async({page})=>{
 const gp=await openGospel(page,{as:member.hugo});
 await expect(page.locator('.app-frame-heading')).toContainText('Gospel Planning');
 const swipe=(dx:number)=>page.locator('#gp-panel').evaluate((el,dx)=>{
  const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+40;
  const touch=(cx:number)=>new Touch({identifier:1,target:el,clientX:cx,clientY:y});
  el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(x)],changedTouches:[touch(x)]}));
  el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[touch(x+dx)]}));
 },dx);
 await expect(page.getByRole('tab',{name:'My Group'})).toHaveAttribute('aria-selected','true');
 await swipe(-120);
 await expect(page.getByRole('tab',{name:'Manage'})).toHaveAttribute('aria-selected','true');
 await swipe(120);
 await expect(page.getByRole('tab',{name:'My Group'})).toHaveAttribute('aria-selected','true');
 await page.getByRole('tab',{name:'Manage'}).click();
 await page.locator('.app-frame-nav').getByRole('button',{name:'My Group'}).click();
 await expect(page.getByRole('tab',{name:'My Group'})).toHaveAttribute('aria-selected','true');
 // My Preaching lives in its own module now; the dock links there.
 await expect(page.locator('.app-frame-nav').getByRole('link',{name:'Preaching'})).toHaveAttribute('href','/modules/preaching');
 await expect(page.getByRole('banner').getByRole('button',{name:'Open apps'})).toBeVisible();
 await expect(page.locator('.app-frame')).toHaveAttribute('data-lvz-module','gospel-planning');
 await gp.close();
});

test('dark appearance keeps the module style',async({page})=>{
 await page.addInitScript(()=>{try{localStorage.setItem('lvz.appearance.v1','dark');}catch{}});
 const gp=await openGospel(page,{as:member.gina});
 await expect(page.getByRole('heading',{name:'This week'})).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('data-lvz-scheme','dark');
 await expect(page.locator('.app-frame')).toHaveAttribute('data-lvz-module','gospel-planning');
 await gp.close();
});

test('phone and desktop layouts fit without sideways scrolling',async({page})=>{
 const gp=await openGospel(page,{as:member.isla});
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:width>900?900:800});
  for(const tab of ['My Group']){
   await page.getByRole('tab',{name:tab}).click();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  if(width!==320)await capture(page,'gospel-group-'+(width>900?'desktop':'phone'));
 }
 await gp.close();
});

test('protected endpoints refuse anonymous requests',async({request})=>{
 const read=await request.get('/api/gospel-planning?week=2026-10-26');
 expect(read.status()).toBe(401);
 expect(read.headers()['cache-control']).toContain('no-store');
 const write=await request.post('/api/gospel-planning/command',{data:{action:'availability.save',requestId:'51000000-0000-4000-8000-000000000001',payload:{expected:0,ranges:[]}}});
 expect(write.status()).toBe(401);
});

test('retrying an unchanged place after an uncertain response reuses the command receipt',async({page})=>{
 const ids:string[]=[];
 const receipts:unknown[]=[];
 const gp=await openGospel(page,{as:member.hugo,afterCommit:(id,receipt)=>{
  ids.push(id);
  receipts.push(receipt);
  if(ids.length===1)return {status:503,json:{error:'Could not confirm the save.'}};
  if(ids.length===2)return {json:{ok:true}};
  return {json:receipt};
 }});
 try{
  await page.getByRole('tab',{name:'Manage'}).click();
  await page.getByLabel('New place').fill('Fictional Town Square');
  const add=page.getByRole('button',{name:'Add place'});
  await add.click();
  await expect(saved(page)).toContainText('Could not confirm the save.');
  await add.click();
  await expect(saved(page)).toContainText('The save could not be confirmed.');
  await add.click();
  await expect(saved(page)).toContainText('Place added.');
  expect(ids).toEqual([ids[0],ids[0],ids[0]]);
  expect(receipts).toMatchObject([{replayed:false},{replayed:true},{replayed:true}]);
 }finally{await gp.close();}
});

test('a revoked group appointment closes its fields and offers the member’s own group',async({page})=>{
 const gp=await openGospel(page,{as:member.isla});
 const group='22222222-2222-4222-8222-000000000003';
 try{
  await gp.sql(`insert into public.church_groups(id,age_category_id,name) values('${group}','11111111-1111-4111-8111-000000000001','Fictional third group');
   insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values('44444444-4444-4444-8444-000000000109','group_leader','${group}',now()-interval '1 day')`);
  await gp.as(member.isla);
  await page.getByRole('combobox',{name:'Group',exact:true}).selectOption(group);
  await page.getByRole('tab',{name:'My Group'}).click();
  const draft=page.getByRole('dialog',{name:'Week draft'});
  await page.getByRole('button',{name:'Start draft'}).click();
  await draft.getByLabel('Gospel Plan').fill('Fictional removed group draft');
  await gp.sql(`update app_private.role_assignments set ended_at=now() where group_id='${group}'`);
  await gp.as(member.isla);
  await expect(draft).toHaveCount(0);
  await page.getByRole('button',{name:'Return to my group'}).click();
  await expect(page.getByRole('heading',{name:'Demo Group A'})).toBeVisible();
  await page.getByRole('button',{name:'Start draft'}).click();
  await expect(draft.getByLabel('Gospel Plan')).toHaveValue('');
 }finally{await gp.close();}
});
