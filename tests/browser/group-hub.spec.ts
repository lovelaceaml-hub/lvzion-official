// Our Group areas on the real module route at phone size: students, care and calendar. API calls run the
// actual SQL in a disposable in-process database (group-goals-route-fixture.ts). Fictional people only.
import {test,expect,type Page} from '@playwright/test';
import {member,openGroupGoals} from './group-goals-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const notice=(page:Page)=>page.locator('.gg-app > [role=status]');
const tab=async(page:Page,name:string)=>{
 await page.locator('.gg-switchers').getByRole('button',{name:/^Section /}).click();
 await page.getByRole('listbox').getByRole('option',{name,exact:true}).click();
};

test('students, prayer and care, calendar and attendance',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.gina});
 try{
  // A fictional service on the shared church services list, two days from now in Las Vegas.
  await gg.db.exec(`insert into app_private.church_services(kind,label,starts_at,ends_at) values('Fictional Sabbath','Morning',
   ((now() at time zone 'America/Los_Angeles')::date+2+time '09:00') at time zone 'America/Los_Angeles',
   ((now() at time zone 'America/Los_Angeles')::date+2+time '11:00') at time zone 'America/Los_Angeles')`);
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

  // A prayer request for the group, and a leaders-only follow-up (Member Updates moved here in the group merge).
  await tab(page,'Care and follow-ups');
  await page.getByRole('button',{name:/Prayer request/}).click();
  const prayer=page.getByRole('dialog',{name:'Prayer request'});
  await prayer.getByLabel('Title').fill('Fictional prayer request');
  await prayer.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('.gg-post')).toContainText('Fictional prayer request');
  await page.getByRole('button',{name:/^Follow-up/}).click();
  const need=page.getByRole('dialog',{name:'Follow-up'});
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
  await tab(page,'Care and follow-ups');
  await expect(page.getByText('Fictional prayer request')).toBeVisible();
  await expect(page.getByText('Fictional visit needed')).toHaveCount(0);
  await page.getByRole('button',{name:/^Praying/}).click();
  await expect(page.getByRole('button',{name:'Praying, 1'})).toHaveAttribute('aria-pressed','true');
  await tab(page,'Calendar');
  await page.locator('.gg-event').getByRole('button',{name:'Going'}).click();
  await expect(page.locator('.gg-event')).toContainText('1 going: Ben Example');

  // The group leader sees the care need, adds a service and takes attendance.
  await gg.as(member.isla);
  await tab(page,'Care and follow-ups');
  const followUp=page.locator('.gg-post',{hasText:'Fictional visit needed'});
  await expect(followUp).toBeVisible();
  // Only a leader over the member may take a leaders-only follow-up: Ben is not offered.
  await followUp.getByRole('button',{name:/^Assign Fictional visit needed /}).click();
  await expect(page.getByRole('listbox').getByRole('option',{name:'Ben Example'})).toHaveCount(0);
  await page.getByRole('listbox').getByRole('option',{name:'Me',exact:true}).click();
  await expect(notice(page)).toContainText('Assigned');
  await expect(followUp).toContainText('Following up: you');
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
  await expect(page.locator('.gg-service',{hasText:'Fictional service'})).toContainText('1 here');
  // A church service comes from the shared list: pick it, no typing (og-d04).
  await page.getByRole('button',{name:'Add service'}).click();
  await service.getByRole('button',{name:/^From the church services list /}).click();
  await page.getByRole('listbox').getByRole('option',{name:/Fictional Sabbath Morning/}).click();
  await expect(service.getByLabel('Service',{exact:true})).toHaveCount(0);
  await service.getByRole('button',{name:'Add service',exact:true}).click();
  await expect(page.locator('.gg-service',{hasText:'Fictional Sabbath Morning'})).toContainText('Church service');
  await capture(page,'our-group-calendar-leader');
  await tab(page,'Overview');
  await expect(page.getByRole('heading',{name:'Group totals'})).toBeVisible();
  await capture(page,'our-group-overview-leader');
 }finally{await gg.close();}
});

test('Our Group uses equal Duo panes and collapses beside Little',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla,gospel:true});
 try{
  for(const section of ['Students','Goals','Calendar','Gospel review and plan']){
   await tab(page,section);
   const layout=page.locator('#gg-panel .gg-duo');
   await expect(layout).toBeVisible();
   for(const [width,height,beside,two] of [
    [320,720,false,false],[390,844,false,false],[466,678,false,false],
    [669,951,false,true],[951,669,false,true],[669,951,true,false],
   ] as const){
    await page.setViewportSize({width,height});
    await page.evaluate(value=>document.documentElement.toggleAttribute('data-lvz-beside',value),beside);
    const columns=await layout.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').map(parseFloat));
    expect(columns).toHaveLength(two?2:1);
    if(two)expect(Math.abs(columns[0]-columns[1])).toBeLessThan(1);
    expect(await layout.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
   }
   await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
  }
 }finally{await gg.close();}
});
