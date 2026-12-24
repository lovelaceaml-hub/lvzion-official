// The optional contact on a Contact booking and Room use for managers, with fictional answers. The rules are proven in
// tests/study-rooms/study-rooms-contact-link-database.test.ts.
import {expect,test,type Page} from '@playwright/test';
import {openStudyRoute} from '../study-route-fixture';
import {vegasDay,type BookingCommand} from '../../../lib/study-rooms/domain';

const andrea={id:'50000000-0000-4000-8000-000000000001',name:'Fictional Andrea'},bruno={id:'50000000-0000-4000-8000-000000000002',name:'Fictional Bruno'};
const contacts=(page:Page,json:unknown,status=200)=>page.route('**/api/study-rooms/contacts',r=>r.fulfill({status,json}));
async function reserve(page:Page){
 await page.getByRole('button',{name:'Room 3, 10:00 AM, available'}).click();
 await page.getByRole('button',{name:'Reserve',exact:true}).click();
 return page.getByRole('dialog',{name:'Reserve a resource'});
}
const shot=async(page:Page,name:string)=>{if(process.env.LVZ_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/${name}.png`});};

test('a member links their own contact and nothing typed is sent',async({page})=>{
 const sent:BookingCommand[]=[];
 await contacts(page,[andrea,bruno]);
 await openStudyRoute(page,{answer:c=>{sent.push(c);return undefined;}});
 const dialog=await reserve(page);
 await dialog.getByLabel('Contact name').fill('Typed first');
 await dialog.getByRole('button',{name:/Your contact/}).click();
 await page.getByRole('option',{name:'Fictional Andrea'}).click();
 await expect(dialog.getByLabel('Contact name')).toHaveCount(0);
 await expect(dialog.getByText('Only you see who it is.')).toBeVisible();
 await shot(page,'rooms-contact');
 await dialog.getByRole('button',{name:'Review reservation'}).click();
 await expect(dialog.getByText('Fictional Andrea')).toBeVisible();
 await dialog.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByText('Reservation confirmed.')).toBeVisible();
 expect(sent.map(c=>[c.action,c.detail,c.contactId])).toEqual([['reserve','Private contact',andrea.id]]);
 expect(JSON.stringify(sent)).not.toContain('Andrea');
});

for(const [name,json,status] of [['no contacts',[],200],['contacts unavailable',{error:'no'},503]] as const)
 test(`with ${name} the form is the typed name only`,async({page})=>{
  await contacts(page,json,status);await openStudyRoute(page);
  let reads=0;page.on('request',r=>{if(r.url().endsWith('/contacts'))reads++;});
  await expect(page.getByRole('button',{name:'Room 3, 10:00 AM, available'})).toBeVisible();expect(reads).toBe(0);
  const answered=page.waitForResponse('**/api/study-rooms/contacts'),dialog=await reserve(page);await answered;
  await expect(dialog.getByLabel('Contact name')).toBeVisible();expect(reads).toBe(1);
  await expect(dialog.getByRole('button',{name:/Your contact/})).toHaveCount(0);
 });

test('your booking names the contact, opens it, and a typed name replaces it',async({page})=>{
 const sent:BookingCommand[]=[];
 await contacts(page,[andrea]);
 await openStudyRoute(page,{nowMinute:615,answer:c=>{sent.push(c);return undefined;},extra:[{id:'93000000-0000-4000-8000-000000000050',resourceId:'92000000-0000-4000-8000-000000000003',day:vegasDay(),start:1200,end:1260,state:'confirmed',mine:true,label:'You',purpose:'contact',detail:'Private contact',hold:false,contact:andrea}]});
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Bookings'}).click();
 const item=page.getByRole('article').filter({hasText:'Fictional Andrea'});
 await expect(item.getByRole('link',{name:'Fictional Andrea'})).toHaveAttribute('href','/modules/contacts');
 await expect(item.getByText('Private contact').filter({visible:true})).toHaveCount(0);
 await item.getByRole('button',{name:'Edit / reschedule'}).click();
 const dialog=page.getByRole('dialog',{name:'Change reservation'});
 await expect(dialog.getByLabel('Private detail')).toHaveCount(0);
 await dialog.getByRole('button',{name:/Your contact/}).click();await page.getByRole('option',{name:'Type a name instead'}).click();
 await expect(dialog.getByLabel('Private detail')).toHaveValue('');
 await dialog.getByLabel('Private detail').fill('Typed name');await dialog.getByLabel('Reason for change').fill('Fictional change');
 await dialog.getByRole('button',{name:'Review change'}).click();await dialog.getByRole('button',{name:'Confirm change'}).click();
 await expect.poll(()=>sent.at(-1)?.detail).toBe('Typed name');expect(sent.at(-1)?.contactId).toBeUndefined();
});

const use=(weeks:number)=>({weeks,from:'2026-11-26',to:'2026-12-23',bookings:21,minutes:1890,cancelled:3,released:1,bumped:2,days:[120,0,600,240,150,180,600],hours:[60,90,0,120,150,180,60,90,120,300,420,240,60],
 rooms:[{name:'Room 1',bookings:12,minutes:1080},{name:'Room 2',bookings:8,minutes:750},{name:'Room 3',bookings:1,minutes:60},{name:'Room 4 (Vertical)',bookings:0,minutes:0}]});
async function managed(page:Page){
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More'}).click();
 await page.getByRole('button',{name:'Manage bookings & resources'}).click();
 return page.locator('details.sr-use');
}
for(const [name,size,scheme] of [['phone',{width:390,height:844},'light'],['small',{width:320,height:640},'dark'],['duo',{width:890,height:640},'light']] as const)
 test(`room use shows hours and counts without names: ${name}`,async({page})=>{
  await page.setViewportSize(size);await page.emulateMedia({colorScheme:scheme});
  const asked:string[]=[];
  await page.route('**/api/study-rooms/use?**',r=>{const w=new URL(r.request().url()).searchParams.get('weeks')!;asked.push(w);return r.fulfill({json:use(Number(w))});});
  await openStudyRoute(page,{manager:true});
  const panel=await managed(page);expect(asked).toEqual([]);
  await panel.getByText('Room use',{exact:true}).click();
  await expect(panel.getByText('Tuesday, Saturday')).toBeVisible();
  await expect(panel.locator('dd').filter({hasText:/^8 PM$/})).toBeVisible();
  await expect(panel.getByText('12 bookings')).toBeVisible();await expect(panel.getByText('1 booking',{exact:true})).toBeVisible();
  expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  if(process.env.LVZ_SCREENSHOT_DIR)await panel.screenshot({path:`${process.env.LVZ_SCREENSHOT_DIR}/rooms-use-${name}.png`});
  await panel.getByRole('button',{name:'12 weeks'}).click();await expect.poll(()=>asked).toEqual(['4','12']);
 });

test('room use says when nothing was booked, and when it cannot load',async({page})=>{
 let ok=false;
 await page.route('**/api/study-rooms/use?**',r=>r.fulfill(ok?{json:{...use(4),bookings:0,minutes:0,cancelled:0,released:0,bumped:0,days:Array(7).fill(0),hours:Array(13).fill(0),rooms:[]}}:{status:503,json:{error:'no'}}));
 await openStudyRoute(page,{manager:true});
 const panel=await managed(page);await panel.getByText('Room use',{exact:true}).click();
 await expect(panel.getByRole('alert')).toContainText('Room use could not be loaded.');
 ok=true;await panel.getByRole('button',{name:'Try again'}).click();
 await expect(panel.getByText('No room bookings here in this period.')).toBeVisible();
});

test('members without the manager role have no room use',async({page})=>{
 await openStudyRoute(page);await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More'}).click();
 await expect(page.locator('details.sr-use')).toHaveCount(0);
});
