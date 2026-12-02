// Our Group areas on the real module route at phone size: students, care and calendar. API calls run the
// actual SQL in a disposable in-process database (group-goals-route-fixture.ts). Fictional people only.
import {test,expect,type Page} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const notice=(page:Page)=>page.locator('.gg-app > [role=status]');
const tab=(page:Page,name:string)=>page.getByRole('tab',{name,exact:true}).click();

test('students, prayer and care, calendar and attendance',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina});
 try{
  await expect(page.getByRole('heading',{name:'Our group',exact:true})).toBeVisible();

  // A member adds a Bible study student; the whole group sees the name.
  await tab(page,'Students');
  await page.getByRole('button',{name:/Add student/}).click();
  const add=page.getByRole('dialog',{name:'Add student'});
  await add.getByLabel('Name').fill('Fictional Student');
  await add.getByLabel('Lessons so far').fill('3');
  await add.getByLabel('Next step (optional)').fill('Lesson 4');
  await add.getByRole('button',{name:'Add student',exact:true}).click();
  await expect(notice(page)).toContainText('Student saved');
  await expect(page.locator('.ui-row',{hasText:'Fictional Student'})).toContainText('Studying');

  // A prayer request for the group, and a leaders-only care need.
  await tab(page,'Care');
  await page.getByRole('button',{name:/Prayer request/}).click();
  const prayer=page.getByRole('dialog',{name:'Prayer request'});
  await prayer.getByLabel('Title').fill('Fictional prayer request');
  await prayer.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('.gg-post')).toContainText('Fictional prayer request');
  await page.getByRole('button',{name:/Care need/}).click();
  const need=page.getByRole('dialog',{name:'Care need'});
  await need.getByLabel('Title').fill('Fictional visit needed');
  await need.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('.gg-post',{hasText:'Fictional visit needed'})).toContainText('Leaders only');

  // A group event.
  await tab(page,'Calendar');
  await page.getByRole('button',{name:/Add event/}).click();
  const ev=page.getByRole('dialog',{name:'Add event'});
  await ev.getByLabel('Title').fill('Fictional outing');
  await ev.getByLabel('Place (optional)').fill('Fictional Park');
  await ev.getByRole('button',{name:'Save event'}).click();
  await expect(page.locator('.gg-event')).toContainText('Fictional outing');

  // Ben (unit A2) sees the student and prayer request, not the leaders-only need, and answers the event.
  await gg.as(member.ben);
  await tab(page,'Students');
  await expect(page.locator('.ui-row',{hasText:'Fictional Student'})).toContainText('Gina Example');
  await tab(page,'Care');
  await expect(page.getByText('Fictional prayer request')).toBeVisible();
  await expect(page.getByText('Fictional visit needed')).toHaveCount(0);
  await page.getByRole('button',{name:/^Praying/}).click();
  await expect(page.getByRole('button',{name:'Praying, 1'})).toHaveAttribute('aria-pressed','true');
  await tab(page,'Calendar');
  await page.locator('.gg-event').getByRole('button',{name:'Going'}).click();
  await expect(page.locator('.gg-event')).toContainText('1 going: Ben Example');

  // The group leader sees the care need, adds a service and takes attendance.
  await gg.as(member.isla);
  await tab(page,'Care');
  await expect(page.locator('.gg-post',{hasText:'Fictional visit needed'})).toBeVisible();
  await capture(page,'our-group-care-leader');
  await tab(page,'Calendar');
  await page.getByRole('button',{name:'Add service'}).click();
  const service=page.getByRole('dialog',{name:'Add service'});
  await service.getByLabel('Service',{exact:true}).fill('Fictional service');
  await service.getByRole('button',{name:'Add service',exact:true}).click();
  await expect(notice(page)).toContainText('Service added');
  await page.getByRole('button',{name:'Take attendance'}).click();
  const roster=page.getByRole('dialog',{name:'Take attendance'});
  await roster.getByRole('group',{name:'Attendance for Gina Example'}).getByRole('button',{name:'Here'}).click();
  await expect(roster.getByRole('group',{name:'Attendance for Gina Example'}).getByRole('button',{name:'Here'})).toHaveAttribute('aria-pressed','true');
  await roster.getByRole('button',{name:'Close take attendance'}).click();
  await expect(page.locator('.gg-service')).toContainText('1 here');
  await capture(page,'our-group-calendar-leader');
  await tab(page,'Overview');
  await expect(page.getByRole('heading',{name:'Our group at a glance'})).toBeVisible();
  await capture(page,'our-group-overview-leader');
 }finally{await gg.close();}
});
