// Worship Duty rebuilt in lvz.app, Slice 4: asking members to cover. The member asked answers in Tasks; a leader
// asks one member or up to five in order from Manage › Cover. Answered with fictional data (worship-fixture.ts).
import {test,expect} from '@playwright/test';
import {OTHER,THIRD,sid,rid} from './worship-fixture';
import {openWorship} from './worship-route-fixture';
const dock=(page:import('@playwright/test').Page)=>page.getByRole('navigation',{name:'Main navigation'});

test('Tasks: a member asked to cover answers yes',async({page})=>{
 const mock=await openWorship(page,'white');
 await dock(page).getByRole('button',{name:'Tasks'}).click();
 const group=page.locator('.wdb-task-group').filter({hasText:'Asked to cover'});
 await expect(group.getByText('Usher Back')).toBeVisible();
 await expect(group).toContainText('answer by');
 await group.getByRole('button',{name:"I'll cover"}).click();
 expect(mock.boardCommands.at(-1)).toEqual({group:'coverAsk',command:{op:'answer',askId:rid(40),decision:'accept'}});
});

test('Manage › Cover: ask the next best in order, see asks in progress, stop one',async({page})=>{
 const mock=await openWorship(page,'manager');
 await dock(page).getByRole('button',{name:'Manage',exact:true}).click();
 const tools=page.getByRole('region',{name:'Fill, checks and people'});
 await tools.getByRole('tab',{name:'Cover'}).click();
 const needs=tools.getByRole('list',{name:'Duties that need someone'});
 await expect(needs.getByText('Usher Front')).toBeVisible();
 await expect(tools.getByRole('list',{name:'Asks in progress'})).toContainText('Asked Fictional Member B, waiting · 2 more after');
 await expect(tools.getByRole('list',{name:'Recent asks'})).toContainText('Fictional Member C declined');
 await needs.getByRole('button',{name:'Ask to cover'}).click();
 const sheet=page.getByRole('dialog',{name:'Ask to cover Usher Front'});
 await sheet.getByRole('button',{name:/Fictional Member C/}).click();
 await sheet.getByRole('button',{name:/Fictional Member B/}).click();
 await expect(sheet.getByRole('button',{name:/Fictional Member C/})).toHaveAttribute('aria-pressed','true');
 await sheet.getByRole('button',{name:'Ask 2 in order'}).click();
 expect(mock.boardCommands.at(-1)).toEqual({group:'coverAsk',command:{op:'ask',serviceId:sid(1),dutyId:'usher_front',requestId:null,memberIds:[THIRD,OTHER],expectedVersion:0}});
 await tools.getByRole('button',{name:'Stop asking'}).click();
 expect(mock.boardCommands.at(-1)).toEqual({group:'coverAsk',command:{op:'stop',askId:rid(41)}});
});
