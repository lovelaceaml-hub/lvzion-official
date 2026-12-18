import {test,expect} from '@playwright/test';
// Settings > Open, pause or retire apps (hm-p03), owner only, with fictional modules from the route.
const ids={rooms:'5f000000-0000-4000-8000-000000000001',duty:'5f000000-0000-4000-8000-000000000002',old:'5f000000-0000-4000-8000-000000000003'};
const list=(roomsStatus='approved',log:unknown[]=[])=>({modules:[
 {id:ids.rooms,key:'study-rooms',name:'Study Rooms',status:roomsStatus,route:'/modules/study-rooms',updatedAt:'2026-12-18T10:00:00Z'},
 {id:ids.duty,key:'worship-duty',name:'Worship Duty',status:'draft',route:'/modules/worship-duty',updatedAt:'2026-12-18T10:00:00Z'},
 {id:ids.old,key:'old-thing',name:'Old Thing',status:'retired',route:'/modules/old-thing',updatedAt:'2026-12-18T10:00:00Z'}],log});

test.beforeEach(async({page})=>{await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'FE'}}));});

test('the owner pauses an app with a reason, and the change shows in the log',async({page})=>{
 const posts:Record<string,unknown>[]=[];let current=list();
 await page.route('**/api/module-switches',async r=>{
  if(r.request().method()==='POST'){
   const c=r.request().postDataJSON();posts.push(c);
   current=list('paused',[{id:1,at:'2026-12-18T11:00:00Z',module:'Study Rooms',from:'approved',to:'paused',reason:c.reason}]);
   return r.fulfill({json:{ok:true,moduleId:c.moduleId,status:c.status}});
  }
  return r.fulfill({json:current});
 });
 await page.goto('/settings/apps');
 await expect(page.getByRole('heading',{name:'Open, pause or retire apps',level:1})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Open',level:2,exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Not opened yet',level:2,exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Retired',level:2,exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Change Study Rooms'}).click();
 await page.getByRole('button',{name:/Change to/}).click();
 await page.getByRole('option',{name:'Pause'}).click();
 await page.getByRole('button',{name:'Pause Study Rooms'}).click();
 await expect(page.getByRole('status').filter({hasText:'Give a reason'})).toBeVisible();
 expect(posts).toHaveLength(0);
 await page.getByLabel('Reason').fill('  Fixing   a booking problem ');
 await page.screenshot({path:'test-results/module-switches-edit.png'});
 await page.getByRole('button',{name:'Pause Study Rooms'}).click();
 await expect(page.getByRole('status').filter({hasText:'Study Rooms is now paused.'})).toBeVisible();
 expect(posts).toHaveLength(1);
 expect(posts[0]).toMatchObject({moduleId:ids.rooms,status:'paused',expectedStatus:'approved',reason:'Fixing a booking problem'});
 expect(String(posts[0].requestId)).toMatch(/^[0-9a-f-]{36}$/);
 await expect(page.getByRole('heading',{name:'Paused',level:2,exact:true})).toBeVisible();
 await expect(page.getByRole('list',{name:'Recent changes'})).toContainText('Study Rooms: Open to Paused');
 await expect(page.getByRole('list',{name:'Recent changes'})).toContainText('Fixing a booking problem');
 await page.screenshot({path:'test-results/module-switches.png',fullPage:true});
});

test('a draft can only be opened, and a stale change reloads the list',async({page})=>{
 let gets=0;
 await page.route('**/api/module-switches',async r=>{
  if(r.request().method()==='POST')return r.fulfill({status:409,json:{error:'This module changed since you opened the page. Reload and check it again'}});
  gets++;return r.fulfill({json:list()});
 });
 await page.goto('/settings/apps');
 await page.getByRole('button',{name:'Change Worship Duty'}).click();
 await page.getByRole('button',{name:/Change to/}).click();
 await expect(page.getByRole('option')).toHaveCount(1);
 await page.getByRole('option',{name:'Open'}).click();
 await page.getByLabel('Reason').fill('Ready for members');
 await page.getByRole('button',{name:'Open Worship Duty'}).click();
 await expect(page.getByRole('status').filter({hasText:'This module changed since you opened the page.'})).toBeVisible();
 await expect.poll(()=>gets).toBe(2);
});

test('Settings shows the owner row only to the owner',async({page})=>{
 let owner=false;
 await page.route('**/api/module-switches',r=>owner?r.fulfill({json:list()}):r.fulfill({status:403,json:{error:'Only the owner opens, pauses or retires apps.'}}));
 await page.goto('/appearance');
 await expect(page.getByRole('link',{name:/^Calendar link/})).toBeVisible();
 await expect(page.getByRole('link',{name:/^Open, pause or retire apps/})).toHaveCount(0);
 owner=true;await page.reload();
 await expect(page.getByRole('link',{name:/^Open, pause or retire apps/})).toHaveAttribute('href','/settings/apps');
});

test('a member who is not the owner gets a plain message',async({page})=>{
 await page.route('**/api/module-switches',r=>r.fulfill({status:403,json:{error:'Only the owner opens, pauses or retires apps.'}}));
 await page.goto('/settings/apps');
 await expect(page.locator('main').getByRole('alert')).toContainText('Only the owner opens, pauses or retires apps.');
 await expect(page.getByRole('button',{name:/^Change/})).toHaveCount(0);
});
