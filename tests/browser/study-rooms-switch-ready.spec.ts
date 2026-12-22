import {studyPicker} from './study-picker';
import {test,expect} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {addDay,vegasDay,type Booking,type BookingCommand} from '../../lib/study-rooms/domain';
import type {StudySettings} from '../../lib/study-rooms/settings';

// Fictional people and bookings only. The database rules are proved in tests/study-rooms/study-rooms-switch-ready-database.test.ts.
const room=(n:number)=>`92000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const other=(over:Partial<Booking>):Booking=>({id:'93000000-0000-4000-8000-000000000010',resourceId:room(3),day:vegasDay(),start:780,end:840,state:'confirmed',mine:false,label:'Reserved',hold:false,version:1,...over});

test('the schedule names the current calendar and keeps existing bookings accessible',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await openStudyRoute(page,{ready:false});
 const guidance=page.getByText('New reservations use the current Study Rooms calendar.');
 await expect(guidance).toBeInViewport();
 await expect(page.getByRole('button',{name:'Reserve',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Study Rooms settings'})).toHaveCount(0);
 await expect(page.locator('.sr-scroll button[data-available="true"]')).toHaveCount(0);

 await page.setViewportSize({width:669,height:951});
 await page.evaluate(()=>{
  document.documentElement.setAttribute('data-lvz-beside','');
  document.documentElement.style.fontSize='200%';
 });
 await page.emulateMedia({colorScheme:'dark'});
 await expect(guidance).toBeInViewport();
 const box=await guidance.boundingBox();
 expect(box&&box.x>=0&&box.x+box.width<=335).toBeTruthy();

 await page.getByRole('button',{name:'Bookings',exact:true}).click();
 await expect(page.getByRole('button',{name:'Cancel reservation',exact:true})).toBeEnabled();
});

test('a room manager cannot open the owner settings from the schedule',async({page})=>{
 await page.route('**/api/study-rooms/settings',route=>route.fulfill({status:403,json:{error:'Only the owner can change these settings.'}}));
 await openStudyRoute(page,{ready:false,manager:true});
 await expect(page.getByText('New reservations use the current Study Rooms calendar.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Study Rooms settings'})).toHaveCount(0);
});

for(const ready of [false,true]){
 test(`a booking pause suppresses booking actions when readiness is ${ready}`,async({page})=>{
  await openStudyRoute(page,{ready,bookingsOpen:false,firstDay:addDay(vegasDay(),1)});
  await expect(page.getByText('Bookings are paused.')).toBeVisible();
  await expect(page.getByText('New reservations use the current Study Rooms calendar.')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Reserve',exact:true})).toHaveCount(0);
  await expect(page.locator('.sr-scroll button[data-available="true"]')).toHaveCount(0);
 });
}

test('a placed member taps a booking to see the short name and purpose, and reads a notice with Reserve another time',async({page})=>{
 const today=vegasDay(),tomorrow=addDay(today,1);
 await openStudyRoute(page,{ready:true,extra:[other({label:'Ben',shared:true,purpose:'other',detail:'Fictional reading group'})],
  notices:[{id:'94000000-0000-4000-8000-000000000001',kind:'released',reason:'Nobody came for an hour',createdAt:new Date().toISOString(),day:tomorrow,start:900,end:960,resources:'Room 2'}]});
 await page.getByRole('button',{name:'See what happened'}).click();
 const notice=page.locator('.sr-notice');
 await expect(notice).toContainText('Your booking in Room 2 on');
 await expect(notice).toContainText('3:00 PM to 4:00 PM was released by a room manager.');
 await expect(notice).toContainText('Reason: Nobody came for an hour');
 await page.getByRole('button',{name:'Schedule',exact:true}).click();
 // The phone's reserve dock covers this row, so open it from the keyboard.
 await page.getByRole('button',{name:'Room 3, 1:00 PM, Ben, Other'}).press('Enter');
 const sheet=page.getByRole('dialog',{name:'Ben, Room 3'});
 await expect(sheet.getByText('Fictional reading group')).toBeVisible();
 await expect(sheet.getByText('Note for room managers')).toHaveCount(0);
 await expect(sheet.getByRole('button',{name:'Release this booking'})).toHaveCount(0);
 await sheet.getByRole('button',{name:'Close'}).click();
 await page.getByRole('button',{name:'See what happened'}).click();
 await page.getByRole('button',{name:'Reserve another time'}).click();
 await expect(page.locator(`.sr-day[data-date="${tomorrow}"]`)).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Bookings',exact:true}).click();
 await page.getByRole('button',{name:'Dismiss'}).click();
 await expect(page.locator('.sr-notice')).toHaveCount(0);
});

test('a room manager keeps a private note and releases a forgotten booking with a reason',async({page})=>{
 const sent:BookingCommand[]=[];
 await openStudyRoute(page,{manager:true,ready:true,extra:[other({label:'Ava Example',purpose:'contact',detail:'Fictional contact'})],answer:c=>{sent.push(c);return undefined;}});
 await page.getByRole('button',{name:'Room 3, 1:00 PM, Reserved'}).click();
 const sheet=page.getByRole('dialog',{name:'Ava Example, Room 3'});
 await expect(sheet.getByText('Fictional contact')).toBeVisible();
 await sheet.getByLabel('Note for room managers').fill('Fictional note: called twice');
 await sheet.getByRole('button',{name:'Save note'}).click();
 await expect(sheet.getByText('Note saved.')).toBeVisible();
 await expect(sheet.getByRole('button',{name:'Save note'})).toBeDisabled();
 await sheet.getByLabel('Note for room managers').fill('');
 await sheet.getByRole('button',{name:'Save note'}).click();
 await expect(sheet.getByText('Note removed.')).toBeVisible();
 await sheet.getByRole('button',{name:'Release this booking'}).click();
 await expect(sheet.getByLabel('Reason',{exact:true})).toBeFocused();
 await expect(sheet.getByText('It is cancelled. The member is told, with your reason.')).toBeVisible();
 await sheet.getByLabel('Reason').fill('Nobody came for an hour');
 await sheet.getByRole('button',{name:'Confirm release'}).click();
 await expect(sheet.getByText('Booking released. The member is told.')).toBeVisible();
 expect(sent.map(c=>c.action)).toEqual(['note','note','release']);
 expect(sent[1]).toMatchObject({action:'note',note:''});
 expect(sent[2]).toMatchObject({bookingId:'93000000-0000-4000-8000-000000000010',reason:'Nobody came for an hour',expectedVersion:1});
 await sheet.getByRole('button',{name:'Close'}).click();
 await expect(page.getByRole('button',{name:'Room 3, 1:00 PM, available'})).toBeEnabled();
});

test('priority booking shows exactly what happens to the other booking before the member confirms',async({page})=>{
 const sent:BookingCommand[]=[];const token='0123456789abcdef0123456789abcdef';
 await openStudyRoute(page,{ready:true,takeover:true,answer:c=>{
  sent.push(c);
  if(c.action==='takeover_preview')return {resourceIds:[room(1)],planToken:token,affected:[{outcome:'moved',resources:'Room 1',start:720,end:780,movesTo:'Room 3'}]};
  if(c.action==='takeover')return {ok:true,action:'takeover'};
  return undefined;
 }});
 await page.getByRole('button',{name:'Room 1, 12:00 PM, Reserved'}).click();
 await page.getByRole('button',{name:'Ask for this time'}).click();
 const form=page.getByRole('dialog',{name:'Reserve a resource'});
 await expect(form.getByRole('heading',{name:'Ask for a booked time'})).toBeVisible();
 await studyPicker(form,'Purpose').click();
 const choices=form.getByRole('listbox',{name:'Purpose',exact:true});
 await expect(choices.getByRole('option')).toHaveText(['Contact','New Member']);
 await choices.press('Escape');
 await form.getByLabel('Contact name').fill('Fictional contact');
 await form.getByRole('button',{name:'Review reservation'}).click();
 await expect(form.getByText('The booking in Room 1 from 12:00 PM to 1:00 PM moves to Room 3.')).toBeVisible();
 await form.getByRole('button',{name:'Confirm reservation'}).click();
 await expect(page.getByText('Priority booking confirmed. The other member is told.')).toBeVisible();
 expect(sent.map(c=>c.action)).toEqual(['takeover_preview','takeover']);
 expect(sent[1]).toMatchObject({resourceIds:[room(1)],start:720,end:750,purpose:'contact',detail:'Fictional contact',planToken:token});
});

test('the owner confirms the old page’s last day, sees booking here become ready, and turns on priority booking',async({page})=>{
 const today=vegasDay(),first=addDay(today,3);
 let settings:StudySettings={bookingsOpen:true,startGrace:20,managers:[],candidates:[],firstDay:first,firstDaySet:first,earlyBookings:0,oldLastDay:null,ready:false,takeover:false};
 const sent:unknown[]=[];
 await page.route('**/api/study-rooms/settings',async r=>{
  if(r.request().method()==='POST'){
   const c=r.request().postDataJSON();sent.push(c);
   if(c.action==='oldLastDay.set')settings={...settings,oldLastDay:c.day,ready:c.day<first};
   if(c.action==='takeover.set')settings={...settings,takeover:c.on};
  }
  await r.fulfill({json:settings});
 });
 await openStudyRoute(page,{manager:true,ready:false});
 await page.getByRole('button',{name:'Study Rooms settings'}).click();
 await expect(page.getByRole('heading',{name:'Study Rooms settings'})).toBeFocused();
 await expect(page.getByText('Booking here is shut.')).toBeVisible();
 await page.getByLabel('Old booking page\'s last day').fill(addDay(today,2));
 await page.getByRole('button',{name:'Confirm last day'}).click();
 await expect(page.getByText('Booking here is ready.')).toBeVisible();
 await page.getByRole('switch',{name:'Priority booking'}).click();
 await expect(page.getByRole('switch',{name:'Priority booking'})).toHaveAttribute('aria-checked','true');
 expect(sent).toEqual([{action:'oldLastDay.set',day:addDay(today,2)},{action:'takeover.set',on:true}]);
});

test('the lobby screen shows a card per room with its status, and never a name',async({page})=>{
 await page.setViewportSize({width:1920,height:1080});
 const instant=Date.parse('2026-11-14T12:00:00-08:00');
 await page.clock.install({time:new Date(instant)});
 await page.route('**/api/display/device',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
  paired:true,screen:'Lobby Display',version:4,serverTime:new Date(instant).toISOString(),leaseUntil:new Date(instant+30000).toISOString(),
  operatingHours:[],overrideSlideId:null,overrideUntil:null,motionMode:'standard',
  slides:[{id:'rooms-1',kind:'rooms',style:'editorial',title:'Study rooms today',duration:20}],
  rooms:{date:'2026-11-14',rooms:['Room 1','Room 2','Room 3','Room 4'],closed:[{room:'Room 4',start:'11:30',end:'13:00'},{start:'19:30',end:'20:30'}],bookings:[
   {room:'Room 1',start:'09:00',end:'10:00'},{room:'Room 2',start:'11:00',end:'14:00'},{room:'Room 1',start:'16:00',end:'17:30'}]}
 })}));
 await page.goto('/display');
 const cards=page.getByRole('region',{name:'Study rooms today'}).getByRole('listitem');
 await expect(cards).toHaveCount(4);
 await expect(cards.nth(0)).toContainText('Free until 4:00 PM');
 await expect(cards.nth(1)).toContainText('In use until 2:00 PM');
 await expect(cards.nth(2)).toContainText('Free until 7:30 PM');
 await expect(cards.nth(3)).toContainText('Closed until 1:00 PM');
 await expect(page.getByText('Scan to reserve a free room in lvz.app')).toBeVisible();
 await expect(page.locator('.cd-rooms-qr svg')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
