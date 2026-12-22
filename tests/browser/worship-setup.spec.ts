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
 await expect(page.getByText('No services yet',{exact:true})).toBeVisible();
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

test('service year reviews recorded dates at 320px and beside Little',async({page},info)=>{
 await page.clock.setFixedTime(new Date('2028-02-10T20:00:00Z'));
 await page.setViewportSize({width:320,height:812});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 await page.route('**/api/worship-duty/setup',route=>{
  expect(route.request().method()).toBe('GET');
  return route.fulfill({json:{version:1,membersHasMore:false,songsHasMore:false,servicesHasMore:false,
   departments:[],services:[],songs:[],members:[]}});
 });
 await page.route('**/api/assistant/chats',route=>route.fulfill({json:{recent:[],archived:[],remaining:30,topics:[]}}));
 await page.route('**/api/worship-duty/board?read=services&*',route=>{
  expect(route.request().method()).toBe('GET');
  const q=new URL(route.request().url()).searchParams;
  const year=Number(q.get('to')?.slice(0,4))-1;
  expect(q.get('from')).toBe(`${year-1}-12-31`);
  expect(q.get('to')).toBe(`${year+1}-01-01`);
  const id=(i:number)=>'44444444-4444-4444-8444-'+String(i).padStart(12,'0');
  const services=year===2028?[0,1,2].map(i=>({
   id:id(i),date:'2028-02-05',kind:'Fictional Worship',label:'Morning',
   startsAt:`2028-02-05T${17+i}:00:00Z`,endsAt:`2028-02-05T${19+i}:00:00Z`,
   place:'Fictional Sanctuary',status:i===2?'cancelled':'scheduled',worshipServiceId:i===1?null:id(i+4),
  })):[];
  return route.fulfill({json:{canManage:true,services}});
 });
 await page.goto('/worship-duty-preview?view=setup');
 const open=page.getByText('Plan service year',{exact:true});
 await open.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByText('2 active · 11 months without active services · 1 unlinked · 2 overlapping')).toBeVisible();
 await expect(page.getByText('Overlaps at this location')).toHaveCount(2);
 await expect(page.getByText('No Worship Duty service')).toHaveCount(1);
 await expect(page.getByText('Cancelled',{exact:true})).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await info.attach('service-year-320',{body:await page.screenshot({animations:'disabled'}),contentType:'image/png'});
 const month=page.getByRole('button',{name:'Month February 2028'});
 await expect(month).toBeVisible();
 await page.setViewportSize({width:669,height:951});
 const controls=page.getByRole('region',{name:'Service year',exact:true}), dates=page.getByRole('region',{name:'Service dates'});
 const [left,right]=await Promise.all([controls.boundingBox(),dates.boundingBox()]);
 expect(right!.x).toBeGreaterThanOrEqual(left!.x+left!.width);
 await page.locator('.wd-sheep-button').click();
 const little=page.locator('dialog.wd-assist');
 await expect(little).toHaveAttribute('data-beside','true');
 const [calendar,assistant]=await Promise.all([dates.boundingBox(),little.boundingBox()]);
 expect(calendar!.x+calendar!.width).toBeLessThanOrEqual(assistant!.x+1);
 await expect(month).toBeVisible();
 await little.getByRole('button',{name:'Close Little Assistant'}).click();
 await expect(month).toBeVisible();
 await page.getByRole('button',{name:'Year 2028'}).click();
 await page.getByRole('option',{name:'2029'}).click();
 await expect(page.getByText('No services recorded this month.')).toBeVisible();
 await page.getByRole('link',{name:'Go to manual add'}).click();
 await expect(page.locator('#worship-create-service')).toBeFocused();
});
