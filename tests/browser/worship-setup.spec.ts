import {test,expect} from '@playwright/test';

test('Worship Setup uses shared pickers for service period and a verified member',async({page},info)=>{
 await page.setViewportSize({width:320,height:812});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 await page.route('**/api/members/avatar',route=>route.fulfill({json:{initials:'FE'}}));
 const posts:Record<string,unknown>[]=[];
 const name='Alexandria Fictional-Example With a Long Name';
 await page.route('**/api/worship-duty/setup',route=>{
  if(route.request().method()==='POST'){
   posts.push(route.request().postDataJSON());
   return route.fulfill({json:{ok:true}});
  }
  return route.fulfill({json:{version:1,membersHasMore:false,songsHasMore:false,servicesHasMore:false,
   departments:[],services:[],songs:[],members:[{
    id:'44444444-4444-4444-8444-000000000001',name,departments:[],duties:[],hasAccess:false,
    managerDepartments:[],manualDepartments:[],songEditor:false,availabilityVersion:0,serviceAvailability:[],
   }],
  }});
 });
 await page.goto('/worship-duty-preview?view=setup');
 await expect(page.getByRole('heading',{name:'Setup'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'No services yet'})).toBeVisible();
 const period=page.getByRole('button',{name:'Period Morning'});
 await period.focus();
 await page.keyboard.press('ArrowDown');
 const list=page.getByRole('listbox',{name:'Period'});
 await expect(list).toBeFocused();
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 await expect(page.getByRole('button',{name:'Period Afternoon'})).toBeVisible();
 await page.getByLabel('Starts (Las Vegas)').fill('2030-01-12T15:00');
 await page.getByLabel('Ends (Las Vegas)').fill('2030-01-12T16:00');
 await page.getByRole('button',{name:'Create draft service'}).click();
 await expect.poll(()=>posts.at(-1)).toMatchObject({op:'create',period:'Afternoon'});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'People',exact:true}).click();
 await page.getByRole('button',{name:'Member Choose a verified member'}).click();
 await page.getByRole('option',{name,exact:true}).click();
 await expect(page.locator('.wd-person-name')).toHaveText(name);
 await expect(page.getByText('No upcoming services.')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await info.attach('worship-setup-320',{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
});
