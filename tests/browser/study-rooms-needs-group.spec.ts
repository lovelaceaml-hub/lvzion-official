import {test,expect} from '@playwright/test';
import {openStudyRoute} from './study-route-fixture';
import {vegasDay,type Booking} from '../../lib/study-rooms/domain';

// Fictional bookings only. The database rule is proved in tests/study-rooms/study-rooms-group-to-reserve-database.test.ts.
const line='You can reserve once a leader adds you to a group.';
const taken:Booking={id:'93000000-0000-4000-8000-000000000011',resourceId:'92000000-0000-4000-8000-000000000003',day:vegasDay(),start:780,end:840,state:'confirmed',mine:false,label:'Reserved',hold:false,version:1};

for(const size of [{width:320,height:740},{width:669,height:951},{width:951,height:669}])
 test(`a member with no group sees free times but no way to reserve at ${size.width} by ${size.height}`,async({page})=>{
  await page.setViewportSize(size);
  await openStudyRoute(page,{ready:true,takeover:true,canReserve:false,extra:[taken]});
  await expect(page.getByText(line)).toBeInViewport();
  const free=page.locator('.sr-scroll button[data-available="true"]');
  expect(await free.count()).toBeGreaterThan(0);
  await expect(free.first()).toHaveText('Free');
  await expect(free.first()).toBeDisabled();
  await expect(page.getByRole('button',{name:'Reserve',exact:true})).toHaveCount(0);
  await expect(page.getByText('Available',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Room 3, 1:00 PM, Reserved'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('needs-group.png')});
  // What they already booked stays theirs to cancel, not to move.
  await page.getByRole('button',{name:'Bookings',exact:true}).click();
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByRole('button',{name:'Cancel reservation',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Edit / reschedule'})).toHaveCount(0);
 });

// Undefined is the database without the held rule: nothing changes for anyone.
for(const canReserve of [true,undefined])test(`no such line, and Reserve works, when canReserve is ${canReserve}`,async({page})=>{
 await openStudyRoute(page,{ready:true,canReserve});
 await expect(page.getByRole('button',{name:'Reserve',exact:true})).toBeEnabled();
 await expect(page.getByText(line)).toHaveCount(0);
});
