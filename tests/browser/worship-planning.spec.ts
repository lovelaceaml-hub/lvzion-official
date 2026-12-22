// Worship Duty rebuilt in lvz.app, Slice 5: feedback from My Duties, the owner's feedback list in Manage, and a
// month drafted from pasted sheet rows. Answered with fictional data (worship-fixture.ts); nothing reaches a server.
import {test,expect,type Page} from '@playwright/test';
import {THIRD,planFixture,sid} from './worship-fixture';
import {openWorship} from './worship-route-fixture';
import {dayShort,vegasClock,vegasDay} from '../../lib/worship-duty/board-contract';
const dock=(page:Page)=>page.getByRole('navigation',{name:'Main navigation'});
const tools=(page:Page)=>page.getByRole('region',{name:'Fill, checks and people'});
const vegasMonth=(time:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'}).format(new Date(time));

for(const scenario of ['white','manager'] as const)test(`Little offers planning suggestions for ${scenario}`,async({page})=>{
 const mock=await openWorship(page,scenario);
 await expect.poll(()=>mock.workspaceLoads).toBeGreaterThan(0);
 await page.locator('.wd-sheep-button').click();
 const sheet=page.getByRole('dialog',{name:'Little Assistant'});
 await expect(sheet.getByRole('button',{name:'Fill the open duties this month'})).toHaveCount(scenario==='manager'?1:0);
 await expect(sheet.getByRole('button',{name:'Help me pick songs'})).toHaveCount(scenario==='manager'?1:0);
});

test('My Duties: send feedback to the app owner',async({page})=>{
 const mock=await openWorship(page,'white');
 await dock(page).getByRole('button',{name:'My Duties'}).click();
 await page.getByRole('button',{name:'Send feedback'}).click();
 const sheet=page.getByRole('dialog',{name:'Send feedback'});
 await expect(sheet.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
 await sheet.getByLabel('Your note').fill('The schedule is clear, thank you.');
 await sheet.getByRole('button',{name:'Send',exact:true}).click();
 await expect(page.getByText('Thank you. Your note went to the app owner.')).toBeVisible();
 const sent=mock.boardCommands.at(-1)!;
 expect(sent.group).toBe('feedback');
 expect(sent.command).toMatchObject({op:'send',text:'The schedule is clear, thank you.',topic:'app'});
 expect(String((sent.command as {requestId:string}).requestId)).toMatch(/^[0-9a-f-]{36}$/);
});

test('Manage › Feedback: a leader who is not the owner has no Feedback tab',async({page})=>{
 await openWorship(page,'manager');
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 await expect(tools(page).getByRole('tab',{name:'Cover'})).toBeVisible();
 await expect(tools(page).getByRole('tab',{name:'Feedback'})).toHaveCount(0);
});

test('Manage › Feedback for the owner',async({page})=>{
 const mock=await openWorship(page,'manager',{owner:true});
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 await tools(page).getByRole('tab',{name:'Feedback'}).click();
 await expect(tools(page).getByText('1 new')).toBeVisible();
 const note=tools(page).locator('li').filter({hasText:'The month grid is easy to read'});
 await expect(note).toContainText('Fictional Member B');
 await expect(tools(page).locator('li').filter({hasText:'Little found the song'})).toContainText('Through Little');
 await note.getByRole('button',{name:'Done'}).click();
 expect(mock.boardCommands.at(-1)).toEqual({group:'feedback',command:{op:'mark',id:'33333333-3333-4333-8333-000000000060',status:'done'}});
});

test('Manage › Fill: paste sheet rows, check what changes and save it as one batch',async({page})=>{
 const plan=planFixture('manager','Usher Sisters') as {services:{id:string;startsAt:string;version:number;period:string}[]};
 const s1=plan.services.find(s=>s.id===sid(1))!;
 const date=new Date(s1.startsAt).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'2-digit',timeZone:'America/Los_Angeles'});
 const mock=await openWorship(page,'manager');
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 await tools(page).getByRole('button',{name:'Paste from a sheet'}).click();
 const sheet=page.getByRole('dialog',{name:'Paste from a sheet'});
 await sheet.getByLabel('Rows').fill(['Date\tService\tWorship\tDuty\tMember',`${date}\t${s1.period}\t\tUsher Front\tfictional member c`,`${date}\t${s1.period}\t\tUsher Back\tSomeone Unknown`,`${date}\t${s1.period}\t\tUsher #1\tFictional Member A`].join('\n'));
 await sheet.getByRole('button',{name:'Check'}).click();
 const list=tools(page).getByRole('list',{name:'From the sheet'});
 await expect(list.locator('li li').filter({hasText:'Usher Front'})).toContainText('Fictional Member C');
 await expect(tools(page).getByRole('list',{name:'Rows not used'})).toContainText('No one in this department has this name.');
 await expect(tools(page).getByText(/1 to change .* 1 for other departments .* 1 to look at/)).toBeVisible();
 await tools(page).locator('.wdb-paste').getByRole('button',{name:'Save 1 duty'}).click();
 await expect(page.getByText('Saved 1 duty from the sheet.')).toBeVisible();
 expect(mock.boardCommands.at(-1)).toEqual({group:'batch',command:{op:'batch',changes:[{serviceId:sid(1),dutyId:'usher_front',memberId:THIRD,expectedVersion:s1.version}]}});
});


test('a Paste save refreshes the plan and discards Fill proposals from before the save',async({page})=>{
 const plan=planFixture('manager','Usher Sisters') as {services:{id:string;startsAt:string;period:string;worship:string}[]};
 const service=plan.services.find(s=>s.id===sid(1))!;
 const date=new Date(service.startsAt).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'2-digit',timeZone:'America/Los_Angeles'});
 const mock=await openWorship(page,'manager');
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 if(vegasMonth(Date.parse(service.startsAt))!==vegasMonth(Date.now()))await tools(page).getByRole('button',{name:'Next month'}).click();
 const fill=tools(page).locator('.wdb-fill');
 const paste=tools(page).locator('.wdb-paste');
 await fill.getByRole('button',{name:'Fill empty duties'}).click();
 await expect(fill.getByRole('button',{name:/^Save [1-9]\d* dut/})).toBeEnabled();
 await paste.getByRole('button',{name:'Paste from a sheet'}).click();
 const sheet=page.getByRole('dialog',{name:'Paste from a sheet'});
 await sheet.getByLabel('Rows').fill(['Date\tService\tWorship\tDuty\tMember',`${date}\t${service.period}\t\tUsher Front\tFictional Member C`].join('\n'));
 await sheet.getByRole('button',{name:'Check'}).click();
 await paste.getByRole('button',{name:'Save 1 duty'}).click();
 await expect(fill.getByRole('button',{name:'Fill empty duties'})).toBeEnabled();
 await expect(fill.getByRole('button',{name:/^Save \d+ dut/})).toHaveCount(0);
 expect(mock.boardCommands.filter(command=>command.group==='batch')).toHaveLength(1);
});

test('held roster cell is protected in Fill and Paste and is separate in Checks',async({page})=>{
 const plan=planFixture('manager','Usher Sisters') as {services:{id:string;startsAt:string;period:string;worship:string}[]};
 const service=plan.services.find(s=>s.id===sid(1))!;
 const date=new Date(service.startsAt).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'2-digit',timeZone:'America/Los_Angeles'});
 const mock=await openWorship(page,'manager',{matchPending:true});
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 if(vegasMonth(Date.parse(service.startsAt))!==vegasMonth(Date.now()))await tools(page).getByRole('button',{name:'Next month'}).click();
 const fill=tools(page).locator('.wdb-fill');
 await fill.getByRole('button',{name:'Fill empty duties'}).click();
 const heldService=fill.getByRole('list',{name:'Proposals'}).locator(':scope > li').filter({
  hasText:`${dayShort(vegasDay(service.startsAt))} · ${vegasClock(service.startsAt)} · ${service.worship} ${service.period}`,
 });
 await expect(heldService.locator('li').filter({hasText:'Usher Front'})).toHaveCount(0);
 await tools(page).getByRole('button',{name:'Paste from a sheet'}).click();
 const sheet=page.getByRole('dialog',{name:'Paste from a sheet'});
 await sheet.getByLabel('Rows').fill(['Date\tService\tWorship\tDuty\tMember',`${date}\t${service.period}\t\tUsher Front\tFictional Member C`].join('\n'));
 await sheet.getByRole('button',{name:'Check'}).click();
 await expect(tools(page).getByRole('list',{name:'Rows not used'})).toContainText('Match pending. The existing assignment stays.');
 await expect(tools(page).locator('.wdb-paste').getByRole('button',{name:'Save 0 duties'})).toBeDisabled();
 await tools(page).getByRole('tab',{name:'Checks'}).click();
 await expect(tools(page).locator('.wdb-task-group').filter({hasText:'Match pending'})).toContainText('Usher Front');
 expect(mock.boardCommands).toHaveLength(0);
});
