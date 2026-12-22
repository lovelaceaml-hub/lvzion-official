import {chooseStudyOption} from './study-picker';
import {test,expect} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {openManagement} from './study-navigation';
import {addDay,vegasDay} from '../../lib/study-rooms/domain';
import type {StudySettings} from '../../lib/study-rooms/settings';

// Fictional people and bookings only; the database rules have their own tests.
const today=vegasDay();
const longDay=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
const notice='Booking here starts';

test('earlier days read not open yet; the first day books as usual',async({page})=>{
 const first=addDay(today,2),route=await openStudyRoute(page,{nowMinute:700,firstDay:first,ready:true});
 await expect(page.getByRole('status').filter({hasText:notice})).toHaveText(`Booking here starts ${longDay(first)}.`);
 await expect(page.getByRole('button',{name:'Room 1, 10:00 AM, not open yet'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Room 1, 5:00 PM, not open yet'})).toBeDisabled();
 await expect(page.getByRole('button',{name:/, (past|available)$/})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open booking calendar'})).toHaveAttribute('href','https://lvrooms.web.app/');
 await expect(page.getByRole('button',{name:'Reserve',exact:true})).toHaveCount(0);
 // The notice leaves room for the timetable on a phone, and steps aside on a day that can be booked.
 expect(await page.locator('.sr-scroll').evaluate(e=>e.clientHeight)).toBeGreaterThan(90);
 await page.locator(`.sr-day[data-date="${first}"]`).click();
 await page.getByRole('button',{name:'Room 1, 10:00 AM, available'}).click();
 await expect(page.getByText(notice)).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open booking calendar'})).toHaveCount(0);
 await page.getByRole('button',{name:'Reserve',exact:true}).click();
 await page.getByLabel('Contact name').fill('Fictional contact');
 await page.getByRole('button',{name:'Review reservation'}).click();
 await page.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByText('Reservation confirmed.')).toBeVisible();
 await expect(page.getByRole('status').filter({hasText:notice})).toBeVisible();
 // The day arrives: the server stops sending it and the notice goes away.
 await route.setFirstDay(null);
 await expect(page.getByText(notice)).toHaveCount(0);
});
test('with no first day, or a database without the setting, nothing changes',async({page})=>{
 const route=await openStudyRoute(page);
 await expect(page.getByRole('button',{name:'Room 1, 10:00 AM, available'})).toBeEnabled();
 await expect(page.getByText(notice)).toHaveCount(0);
 await route.setFirstDay(null);
 await expect(page.getByRole('button',{name:'Room 1, 10:00 AM, available'})).toBeEnabled();
 await expect(page.getByText(notice)).toHaveCount(0);
});
test('a save the server refuses as too early says so and shows the day as not open',async({page})=>{
 const route=await openStudyRoute(page);
 await page.getByRole('button',{name:'Room 1, 10:00 AM, available'}).click();
 await page.getByRole('button',{name:'Reserve',exact:true}).click();
 await page.getByLabel('Contact name').fill('Fictional contact');
 await page.getByRole('button',{name:'Review reservation'}).click();
 await page.route('**/api/study-rooms/command',async r=>{await route.setFirstDay(addDay(today,1));await r.fulfill({status:409,json:{code:'NOT_OPEN_YET',error:'Booking here has not started for that day. Choose a later day, or keep using the current booking page for that day.'}});});
 await page.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('has not started for that day');
 await page.getByRole('button',{name:'Close reservation'}).click();
 await expect(page.getByRole('button',{name:'Room 1, 10:00 AM, not open yet'})).toBeDisabled();
});
test('an early booking can move to the first day or be cancelled, and cannot move to an earlier one',async({page})=>{
 const first=addDay(today,2);
 await openStudyRoute(page,{firstDay:first});
 await page.getByRole('button',{name:'Bookings',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cancel reservation',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Edit / reschedule'}).click();
 const date=page.getByLabel('New date');
 await expect(date).toHaveValue(first);
 await expect(date).toHaveAttribute('min',first);
 await expect(page.getByRole('dialog').getByText('An earlier day cannot be chosen.')).toBeVisible();
 await chooseStudyOption(page,'New start',600);
 await chooseStudyOption(page,'New end',660);
 await page.getByLabel('Reason for change').fill('Fictional change of plans');
 await page.getByRole('button',{name:'Review change'}).click();
 await page.getByRole('button',{name:'Confirm change'}).click();
 await expect(page.locator(`.sr-day[data-date="${first}"]`)).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Bookings',exact:true}).click();
 await expect(page.locator('.sr-booking')).toContainText('10:00 AM – 11:00 AM');
});
test('a first day past the booking window leaves nothing to move to, and cancel stays',async({page})=>{
 await openStudyRoute(page,{firstDay:addDay(today,10)});
 await page.getByRole('button',{name:'Bookings',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cancel reservation',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Edit / reschedule'})).toHaveCount(0);
});
test('a manager cannot place a hold on an early day',async({page})=>{
 const first=addDay(today,1);
 await openStudyRoute(page,{manager:true,firstDay:first});
 await openManagement(page);
 await expect(page.getByRole('button',{name:'Place a hold'})).toBeDisabled();
 await expect(page.getByText(`Holds can be placed from ${longDay(first)}.`)).toBeVisible();
 await page.locator(`.sr-day[data-date="${first}"]`).click();
 await openManagement(page);
 await expect(page.getByRole('button',{name:'Place a hold'})).toBeEnabled();
});
test('the owner sets the first day, is told about earlier bookings, and clears it',async({page})=>{
 const first=addDay(today,2);let early=2,reads=0;const sent:unknown[]=[];
 let settings:StudySettings={bookingsOpen:true,startGrace:20,managers:[],candidates:[],firstDay:null,earlyBookings:0};
 const route=await openStudyRoute(page,{manager:true});
 await page.route('**/api/study-rooms/settings',async r=>{
  if(r.request().method()==='POST'){const c=r.request().postDataJSON();sent.push(c);settings={...settings,firstDay:c.day};await route.setFirstDay(c.day);}else reads++;
  return r.fulfill({json:{...settings,earlyBookings:settings.firstDay?early:0}});
 });
 await openManagement(page);
 const field=page.getByLabel('First day to book here'),save=page.getByRole('button',{name:'Save first day'});
 await expect(page.getByText('No day is set, so every open day can be booked here.')).toBeVisible();
 await expect(save).toBeDisabled();
 await expect(page.getByRole('button',{name:'Clear first day'})).toHaveCount(0);
 await expect(field).toHaveAttribute('min',addDay(today,1));
 await field.fill(first);await save.click();
 await expect(page.locator('.sr-owner [data-tone="success"]')).toHaveText(`Booking here starts ${longDay(first)}.`);
 await expect(page.getByText('2 bookings here are for an earlier day.')).toBeVisible();
 await expect(page.getByText('Check each one with the member, then cancel it here.')).toBeVisible();
 // Cancelling one on the same screen updates the count.
 early=1;const before=reads;
 await page.getByRole('button',{name:'Cancel reservation',exact:true}).first().click();
 await page.getByRole('dialog').getByLabel('Reason').fill('Moved to the old page');
 await page.getByRole('button',{name:'Confirm cancellation'}).click();
 await expect(page.getByText('1 booking here is for an earlier day.')).toBeVisible();
 expect(reads).toBeGreaterThan(before);
 await page.getByRole('button',{name:'Clear first day'}).click();
 expect(sent).toHaveLength(1);
 await page.getByRole('button',{name:'Confirm: open every day'}).click();
 await expect(page.getByText('Every open day can be booked here again.')).toBeVisible();
 expect(sent).toEqual([{action:'firstDay.set',day:first},{action:'firstDay.set',day:null}]);
});
test('the owner sees no first-day setting until the database has it',async({page})=>{
 await page.route('**/api/study-rooms/settings',r=>r.fulfill({json:{bookingsOpen:true,startGrace:20,managers:[],candidates:[]}}));
 await openStudyRoute(page,{manager:true});
 await openManagement(page);
 await expect(page.getByRole('switch',{name:'Members can book'})).toBeVisible();
 await expect(page.getByLabel('First day to book here')).toHaveCount(0);
});
