// Worship Duty rebuilt in lvz.app, Slice 1: My Duties timeline, Can't make it (leader or swap), Schedule two panes,
// I can cover, Tasks and the personal color. /api/worship-duty/board is answered with fictional data (worship-fixture.ts).
import {test,expect,type Page} from '@playwright/test';
import {OTHER,sid} from './worship-fixture';
import {openWorship} from './worship-route-fixture';

const DAY=86400000;
const vegasMonth=(t:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).format(new Date(t));
/** Steps the month bar forward until the month that holds a service `days` from now. */
async function showMonthOf(page:Page,days:number){
 if(vegasMonth(Date.now()+days*DAY)!==vegasMonth(Date.now()))await page.getByRole('button',{name:'Next month'}).click();
}
/** Phones open on one service per page; the calendar button brings the month and the chosen day. */
const openCalendar=(page:Page)=>page.getByRole('button',{name:'Month calendar'}).click();
const dock=(page:Page)=>page.getByRole('navigation',{name:'Main navigation'});

test('My Duties: the timeline card opens to the team, and Can’t make it asks the leader with a reason',async({page})=>{
 const mock=await openWorship(page,'white');
 await showMonthOf(page,4);
 const card=page.locator('.wdb-card').filter({hasText:'Usher Door'});
 await expect(card).toBeVisible();
 // The next duty starts open and shows its team, with the member as "You".
 await expect(card.getByText('Usher Sisters team')).toBeVisible();
 await expect(card.locator('.wdb-team li[data-mine]')).toContainText('You');
 await expect(card.getByText('Fictional Member B')).toBeVisible();
 await card.getByRole('button',{name:"Can't make it"}).click();
 const sheet=page.getByRole('dialog',{name:"I can't make it"});
 await expect(sheet).toBeVisible();
 await sheet.getByRole('button',{name:'Travel'}).click();
 await sheet.getByRole('button',{name:'Send to my leader'}).click();
 await expect(page.getByText('Sent to your leader. You stay on this duty until they answer.')).toBeVisible();
 expect(mock.boardCommands.at(-1)).toEqual({group:'cover',command:{op:'ask',serviceId:sid(1),dutyId:'usher_door',expectedVersion:1,cover:true,reason:'travel'}});
});

test('Can’t make it: a swap goes to a chosen teammate',async({page})=>{
 const mock=await openWorship(page,'white');
 await showMonthOf(page,4);
 await page.locator('.wdb-card').filter({hasText:'Usher Door'}).getByRole('button',{name:"Can't make it"}).click();
 const sheet=page.getByRole('dialog',{name:"I can't make it"});
 await sheet.getByRole('tab',{name:'Swap with a teammate'}).click();
 await expect(sheet.getByText('Fictional Member B')).toBeVisible();
 await sheet.getByRole('button',{name:'Takes it'}).click();
 await expect(page.getByText('Swap asked. Your teammate answers, then a leader approves.')).toBeVisible();
 expect(mock.boardCommands.at(-1)).toEqual({group:'board',command:{op:'swap_ask',serviceId:sid(1),dutyId:'usher_door',expectedVersion:1,memberId:OTHER,returnServiceId:null,returnDutyId:null,returnVersion:null}});
});

test('with swaps switched off, the sheet only asks the leader',async({page})=>{
 await openWorship(page,'white',{swaps:false});
 await showMonthOf(page,4);
 await page.locator('.wdb-card').filter({hasText:'Usher Door'}).getByRole('button',{name:"Can't make it"}).click();
 const sheet=page.getByRole('dialog',{name:"I can't make it"});
 await expect(sheet.getByRole('button',{name:'Send to my leader'})).toBeVisible();
 await expect(sheet.getByRole('tab',{name:'Swap with a teammate'})).toHaveCount(0);
});

test('Schedule: a day shows its departments, open duties say Open, and I can cover sends an offer',async({page})=>{
 const mock=await openWorship(page,'white');
 await dock(page).getByRole('button',{name:'Schedule',exact:true}).click();
 await openCalendar(page);
 await expect(page.getByRole('heading',{name:'Schedule',level:1})).toBeVisible();
 await showMonthOf(page,11);
 const day=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',day:'numeric'}).format(new Date(Date.now()+11*DAY));
 await page.locator('.wdb-cell:not([disabled])').filter({hasText:new RegExp(`^${day}$`)}).click();
 const pane=page.locator('.wdb-dayp');
 await expect(pane.getByText('Usher Sisters')).toBeVisible();
 await expect(pane.locator('li[data-open]')).toContainText('Open');
 await pane.getByRole('button',{name:'I can cover'}).click();
 await expect(page.getByText('Offer sent. The leader decides.')).toBeVisible();
 expect(mock.boardCommands.at(-1)).toEqual({group:'cover',command:{op:'offer',serviceId:sid(2),dutyId:'usher_back'}});
});

test('Schedule on the iPhone Duo inner screen: the month and the day sit side by side in equal halves',async({page})=>{
 await page.setViewportSize({width:800,height:740});
 await openWorship(page,'white');
 await page.getByRole('navigation',{name:'Worship workspace sections'}).getByRole('button',{name:'Schedule'}).or(dock(page).getByRole('button',{name:'Schedule',exact:true})).first().click();
 const list=await page.locator('.wdb-list-pane').boundingBox(),item=await page.locator('.wdb-item-pane').boundingBox();
 expect(list&&item).toBeTruthy();
 expect(Math.abs(list!.y-item!.y)).toBeLessThan(4);
 expect(Math.abs(list!.width-item!.width)).toBeLessThan(4);
 expect(item!.x).toBeGreaterThan(list!.x+list!.width-1);
});

test('Tasks: a member without Manage finds Tasks in the fourth tab and can offer to cover',async({page})=>{
 const mock=await openWorship(page,'white');
 // Members without Manage or Presider have Tasks in the fourth tab.
 await dock(page).getByRole('button',{name:'Tasks',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tasks',level:1})).toBeVisible();
 await expect(page.getByRole('heading',{name:'You can cover'})).toBeVisible();
 await page.locator('.wdb-task-list').getByRole('button',{name:'I can cover'}).click();
 expect(mock.boardCommands.at(-1)).toEqual({group:'cover',command:{op:'offer',serviceId:sid(2),dutyId:'usher_back'}});
});

test('Tasks for a leader sits under More and lists the swap to answer',async({page})=>{
 const mock=await openWorship(page,'manager');
 await dock(page).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('dialog',{name:'More options'}).getByRole('button',{name:'Tasks'}).click();
 await expect(page.getByText('Fictional Member B asks you to swap')).toBeVisible();
 await page.getByRole('button',{name:'Yes',exact:true}).click();
 await expect(page.getByText('You said yes. A leader approves next.')).toBeVisible();
 expect(mock.boardCommands.at(-1)).toEqual({group:'board',command:{op:'swap_answer',swapId:'33333333-3333-4333-8333-000000000020',answer:'accept'}});
});

test('the personal color is kept on this device',async({page})=>{
 await openWorship(page,'white');
 await page.getByRole('radio',{name:'mint'}).click();
 await expect(page.locator('.wdb')).toHaveAttribute('data-pastel','mint');
 expect(await page.evaluate(()=>localStorage.getItem('lvz-wd-pastel'))).toBe('mint');
 await page.reload();
 await expect(page.locator('.wdb')).toHaveAttribute('data-pastel','mint');
});

test.describe('Manage: Fill, Checks and People',()=>{
 const tools=(page:Page)=>page.getByRole('region',{name:'Fill, checks and people'});
 const openTools=async(page:Page)=>{
  const mock=await openWorship(page,'manager');
  await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
  await expect(tools(page)).toBeVisible();
  if(vegasMonth(Date.now()+DAY)!==vegasMonth(Date.now()))await tools(page).getByRole('button',{name:'Next month'}).click();
  return mock;
 };
 test('Fill proposes with the duty app rules, a proposal can be left out, and Save sends one checked batch',async({page})=>{
  const mock=await openTools(page);
  await tools(page).getByRole('radio',{name:'Auto (fairest first)'}).click();
  await expect(tools(page).getByText('People with the fewest duties this month go first.')).toBeVisible();
  await tools(page).getByRole('button',{name:'Fill empty duties'}).click();
  // Member A and B already serve at that service, so the open Usher Front goes to Member C.
  const row=tools(page).locator('.wdb-fill-list li li').filter({hasText:'Usher Front'}).first();
  await expect(row).toContainText('Fictional Member C');
  await tools(page).getByRole('button',{name:/^Save \d+ dut/}).click();
  await expect(page.getByText(/^Saved \d+ dut/)).toBeVisible();
  const sent=mock.boardCommands.at(-1)!;
  expect(sent.group).toBe('batch');
  expect((sent.command as {changes:unknown[]}).changes).toContainEqual({serviceId:sid(1),dutyId:'usher_front',memberId:'11111111-1111-4111-8111-000000000003',expectedVersion:1});
 });
 test('Leave out keeps a proposal from the save',async({page})=>{
  const mock=await openTools(page);
  await tools(page).getByRole('button',{name:'Fill empty duties'}).click();
  const rows=tools(page).locator('.wdb-fill-list li li:not([data-open])');
  const count=await rows.count();
  await rows.first().getByRole('button',{name:'Leave out'}).click();
  if(count===1){await expect(tools(page).getByRole('button',{name:'Save 0 duties'})).toBeDisabled();return;}
  await tools(page).getByRole('button',{name:/^Save \d+ dut/}).click();
  expect(((mock.boardCommands.at(-1)!.command as {changes:unknown[]}).changes).length).toBe(count-1);
 });
 test('Checks lists the open duties ahead and each member’s load',async({page})=>{
  await openTools(page);
  await tools(page).getByRole('tab',{name:'Checks'}).click();
  await expect(tools(page).getByRole('heading',{name:/Empty duties/})).toBeVisible();
  await expect(tools(page).getByRole('heading',{name:'Load'})).toBeVisible();
  await expect(tools(page).getByRole('list',{name:'Load per member'})).toContainText('Fictional Member C');
 });
 test('People: a leader changes who takes a duty, with the list version',async({page})=>{
  const mock=await openTools(page);
  await tools(page).getByRole('tab',{name:'People'}).click();
  await tools(page).getByRole('list',{name:'Department members'}).locator('li').filter({hasText:'Fictional Member C'}).getByRole('button',{name:'Edit'}).click();
  const sheet=page.getByRole('dialog',{name:'Fictional Member C'});
  await sheet.getByRole('checkbox',{name:'Usher Door'}).click();
  await expect.poll(()=>mock.boardCommands.at(-1)).toEqual({group:'manage',command:{op:'qualify',memberId:'11111111-1111-4111-8111-000000000003',dutyId:'usher_door',enabled:false,expectedVersion:3}});
 });
});

test('Guidance Teacher is a regular duty on the service roster',async({page},info)=>{
 await page.setViewportSize({width:320,height:760});
 await openWorship(page,'guidance');
 await showMonthOf(page,4);
 const card=page.locator('.wdb-card').filter({hasText:/Guidance Teacher\s*Main Sanctuary #1/});
 await expect(card.getByText('Sit with the children during worship.')).toBeVisible();
 await expect(card.getByRole('button',{name:"Can't make it"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await info.attach('guidance-duty',{body:await page.screenshot(),contentType:'image/png'});
 await dock(page).getByRole('button',{name:'Schedule',exact:true}).click();
 await openCalendar(page);
 await showMonthOf(page,4);
 const group=page.locator('.wdb-dept').filter({hasText:'Guidance Teachers'});
 await expect(group.getByRole('listitem')).toHaveCount(4);
 await expect(group.getByText('Small Sanctuary #2')).toBeVisible();
 await expect(page.getByText('Usher Sisters',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Guidance Teachers'})).toHaveCount(0);
});

test('a held Schedule duty shows the roster label without a vacancy or cover action',async({page})=>{
 await openWorship(page,'manager',{matchPending:true});
 await dock(page).getByRole('button',{name:'Schedule',exact:true}).click();
 await openCalendar(page);
 await showMonthOf(page,1);
 const day=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',day:'numeric'}).format(new Date(Date.now()+DAY));
 await page.locator('.wdb-cell:not([disabled])').filter({hasText:new RegExp(`^${day}$`)}).click();
 const held=page.locator('.wdb-dayp li').filter({hasText:'Fictional Prior Roster'});
 await expect(held.locator('.ui-visually-hidden')).toHaveText('Match pending');
 await expect(held.locator('.wd-pending-match-icon')).toHaveCount(1);
 await expect(page.locator('.wdb-dayp .wd-pending-match-note')).toHaveCount(1);
 await expect.poll(()=>held.getAttribute('data-open')).toBeNull();
 await expect(held.getByRole('button',{name:'I can cover'})).toHaveCount(0);
});

test('regular members see the assigned label without match status',async({page})=>{
 await openWorship(page,'white',{matchPending:true});
 await dock(page).getByRole('button',{name:'Schedule',exact:true}).click();
 await openCalendar(page);
 await showMonthOf(page,4);
 const day=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',day:'numeric'}).format(new Date(Date.now()+4*DAY));
 await page.locator('.wdb-cell:not([disabled])').filter({hasText:new RegExp(`^${day}$`)}).click();
 const pane=page.locator('.wdb-dayp');
 const held=pane.locator('li').filter({hasText:'Fictional Prior Roster'});
 await expect(held).toBeVisible();
 await expect(held).not.toContainText('Match pending');
 await expect(pane.locator('.wd-pending-match-note, .wd-pending-match-icon')).toHaveCount(0);
 await expect.poll(()=>held.getAttribute('data-open')).toBeNull();
});
