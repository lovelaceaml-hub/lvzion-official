import {chooseStudyOption} from './study-picker';
import {test,expect} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {openManagement} from './study-navigation';
import type {StudySettings} from '../../lib/study-rooms/settings';

// Fictional people and bookings only; the database rules have their own tests.
test('a free room that just began can still be reserved during the grace, and others’ bookings read Reserved',async({page})=>{
 const route=await openStudyRoute(page,{nowMinute:614,startGrace:20});
 const ten=page.getByRole('button',{name:'Room 1, 10:00 AM, available'});
 await ten.click();
 await page.getByRole('button',{name:'Reserve',exact:true}).click();
 await page.getByLabel('Contact name').fill('Fictional contact');
 await page.getByRole('button',{name:'Review reservation'}).click();
 await page.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByText('Reservation confirmed.')).toBeVisible();
 await page.getByRole('button',{name:'Schedule',exact:true}).click();
 await expect(page.locator('.sr-reserved:not([data-mine="true"])').first()).toHaveText('Reserved');
 await route.setNowMinute(621);
 await expect(page.getByRole('button',{name:'Room 2, 10:00 AM, past'})).toBeDisabled();
});
test('a clash keeps the form open, says what happened and shows the taken time',async({page})=>{
 await openStudyRoute(page);
 await page.route('**/api/study-rooms/command',r=>r.fulfill({status:409,json:{code:'UNAVAILABLE',error:'That time was just taken or is no longer open. Go back and choose another time.'}}));
 await page.getByRole('button',{name:'Room 1, 10:00 AM, available'}).click();
 await page.getByRole('button',{name:'Reserve',exact:true}).click();
 await page.getByLabel('Contact name').fill('Fictional contact');
 await page.getByRole('button',{name:'Review reservation'}).click();
 await page.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('just taken');
 await expect(page.getByRole('button',{name:'Back to edit'})).toBeEnabled();
});
test('the owner pauses booking and names a manager; a manager without owner rights sees no owner settings',async({page})=>{
 let settings:StudySettings={bookingsOpen:true,startGrace:20,managers:[],candidates:[{id:'44444444-4444-4444-8444-000000000101',name:'Ava Example'}]};
 let owner=true;const sent:unknown[]=[];
 await page.route('**/api/study-rooms/settings',async r=>{
  if(!owner)return r.fulfill({status:403,json:{error:'Only the owner can change these settings.'}});
  if(r.request().method()==='POST'){
   const c=r.request().postDataJSON();sent.push(c);
   if(c.action==='booking.set')settings={...settings,bookingsOpen:c.on};
   if(c.action==='manager.add')settings={...settings,managers:settings.candidates,candidates:[]};
   if(c.action==='manager.remove')settings={...settings,managers:[],candidates:settings.managers};
  }
  return r.fulfill({json:settings});
 });
 await openStudyRoute(page,{manager:true});
 await openManagement(page);
 const pause=page.getByRole('switch',{name:'Members can book'});
 await pause.click();
 await expect(pause).toHaveAttribute('aria-checked','false');
 await expect(page.getByText('Cancel and End early still work.')).toBeVisible();
 await page.getByRole('button',{name:/^Add a manager/}).click();
 await page.getByRole('option',{name:'Ava Example'}).click();
 await page.getByRole('button',{name:'Make manager'}).click();
 await expect(page.getByText('Ava Example now manages Study Rooms.')).toBeVisible();
 await page.getByRole('button',{name:'Remove Ava Example'}).click();
 expect(sent).toHaveLength(2);
 await page.getByRole('button',{name:'Confirm removing Ava Example'}).click();
 await expect(page.getByText('Ava Example no longer manages Study Rooms.')).toBeVisible();
 expect(sent[2]).toEqual({action:'manager.remove',memberId:'44444444-4444-4444-8444-000000000101'});
 owner=false;await page.reload();await openManagement(page);
 await expect(page.getByRole('heading',{name:'Manage resources'})).toBeVisible();
 await expect(page.getByRole('switch')).toHaveCount(0);
});
test('a manager’s hold shows its reason to managers',async({page})=>{
 await openStudyRoute(page,{manager:true});
 await openManagement(page);
 await page.getByRole('button',{name:'Place a hold'}).click();
 await page.getByLabel('Hold reason').fill('Reserved for Example family');
 await chooseStudyOption(page,'Start',840);
 await chooseStudyOption(page,'End',900);
 await page.getByRole('button',{name:'Review reservation'}).click();
 await page.getByRole('button',{name:'Confirm reservation'}).click();
 await openManagement(page);
 await expect(page.getByText('Reason · Reserved for Example family')).toBeVisible();
});
