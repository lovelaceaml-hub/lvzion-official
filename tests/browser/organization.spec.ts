import {test,expect,type Locator,type Page} from '@playwright/test';
import {initialDemo,demoCommand,demoWorkspace,id,type DemoState} from '../../lib/demo';
import type {Command} from '../../lib/contracts';
import {enrollmentLeaderPreview,applyEnrollmentPreview} from '../../lib/enrollment-demo';

const actor=id(4,105),categoryA=id(1,1),categoryB=id(1,2),groupA=id(2,1),groupB=id(2,2),unitA2=id(3,2),unitB=id(3,3);
async function organizationPage(page:Page,{retryCreate=false,retryRename=false,crowded=false,withQueue=false,actorId=actor}:{retryCreate?:boolean;retryRename?:boolean;crowded?:boolean;withQueue?:boolean;actorId?:string}={}){
 let state:DemoState=initialDemo();state.categories=[{id:categoryA,name:'Category A'},{id:categoryB,name:'Category B'}];state.groups[0].name='Group 1';state.groups[1]={...state.groups[1],name:'Group 1',parentId:categoryB};state.units.forEach((u,i)=>u.name=i===1?'Unit 2':'Unit 1');
 if(crowded)for(let n=200;n<240;n++)state.people.push({
  id:id(4,n), name:'Fictional Member '+n+' With a Long Display Name', status:'active', groupId:groupA, unitId:unitA2,
 });
 const commands:Command[]=[],receipts=new Set<string>();let failed=false;
 await page.route('**/api/members',r=>r.fulfill({json:{...demoWorkspace(state,actorId),
  ...(withQueue?{unassignedMembers:enrollmentLeaderPreview().unassignedMembers}:{})}}));
 await page.route('**/api/members/command',async r=>{const c=r.request().postDataJSON() as Command;commands.push(c);try{if(retryRename&&!failed&&c.action==='member.rename'){failed=true;await r.fulfill({status:503,json:{error:'Temporary save failure. Try again.'}});return;}if(!receipts.has(c.requestId)){state=demoCommand(state,actorId,c);receipts.add(c.requestId);}if(retryCreate&&!failed&&c.action==='organization.create'){failed=true;await r.fulfill({status:503,json:{error:'Temporary connection failure. Retry the unchanged form.'}});return;}await r.fulfill({json:{ok:true}});}catch(error){await r.fulfill({status:400,json:{error:(error as Error).message}});}});
 await page.goto('/members/manage');await expect(page.locator('.member-tabs').getByRole('button',{name:'Manage',exact:true})).toHaveAttribute('aria-current','page');
 return {commands,getState:()=>state};
}
const setup=(page:Page)=>page.getByRole('region',{name:'Organization setup',exact:true});
// Manage opens on Members; age categories, groups, units and signups live in the Placement area.
const openPlacement=(page:Page)=>page.getByRole('button',{name:'Placement',exact:true}).click();
const category=(page:Page,name:string)=>setup(page).locator('details.organization-category').filter({has:page.locator('summary').filter({hasText:name})});

const picker=(scope:Locator,label:string)=>scope.locator('.member-form-picker').getByRole('button',{name:new RegExp('^'+label+' ')});
async function choose(scope:Locator,label:string,value:string){
 const control=picker(scope,label);
 await control.click();
 await scope.getByRole('option',{name:value,exact:true}).click();
 await expect(control).toBeFocused();
}

test('hierarchy shows duplicate names inside the correct category at phone size',async({page})=>{
 await organizationPage(page);await openPlacement(page);await page.setViewportSize({width:320,height:740});const org=setup(page);
 await expect(org.locator('.organization-totals dd')).toHaveText(['2','2','3']);
 await category(page,'Category A').locator('summary').first().focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('article',{name:'Category A / Group 1',exact:true})).toContainText('Unit 2');
 await category(page,'Category B').locator('summary').first().click();await expect(page.getByRole('article',{name:'Category B / Group 1',exact:true})).toContainText('Unit 1');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('adding groups and units binds the parent from the open hierarchy branch',async({page})=>{
 const {commands}=await organizationPage(page);await openPlacement(page);await category(page,'Category B').locator('summary').first().click();
 await page.getByLabel('Add a group to Category B',{exact:true}).click();const form=page.getByRole('form',{name:'New group in Category B',exact:true});await form.getByLabel('Name',{exact:true}).fill('Group 2');await form.getByLabel('Reason for this change').fill('Verified fictional hierarchy setup');await form.getByRole('button',{name:'Create group'}).click();
 const branch=page.getByRole('article',{name:'Category B / Group 2',exact:true});await expect(branch).toBeVisible();expect(commands[0].payload.parentId).toBe(categoryB);
 await branch.getByLabel('Add a unit to Group 2',{exact:true}).click();const unitForm=branch.getByRole('form',{name:'New unit in Category B / Group 2',exact:true});await unitForm.getByLabel('Name',{exact:true}).fill('Unit 1');await unitForm.getByLabel('Reason for this change').fill('Verified fictional unit setup');await unitForm.getByRole('button',{name:'Create unit'}).click();await expect(branch.locator('.organization-units')).toContainText('Unit 1');
 expect(commands[1].payload.parentId).not.toBe(groupB);expect(commands[1].payload.kind).toBe('unit');await expect(setup(page).locator('.organization-totals dd')).toHaveText(['2','3','4']);
});
test('renaming updates the path and populated entries cannot be archived',async({page})=>{
 await organizationPage(page);await openPlacement(page);await category(page,'Category B').locator('summary').first().click();const branch=page.getByRole('article',{name:'Category B / Group 1',exact:true});await branch.getByLabel('Rename or archive Category B / Group 1',{exact:true}).click();
 const rename=branch.getByRole('form',{name:'Rename Category B / Group 1',exact:true});await rename.getByLabel('New name').fill('Renamed Group');await rename.getByLabel('Reason for this change').fill('Verified fictional group rename');await rename.getByRole('button',{name:'Save name'}).click();
 const renamed=page.getByRole('article',{name:'Category B / Renamed Group',exact:true});await expect(renamed).toBeVisible();await renamed.getByText('Archive this group',{exact:true}).click();const archive=renamed.getByRole('form',{name:'Archive Category B / Renamed Group',exact:true});await archive.getByLabel('Reason for this change').fill('Attempt archive while units remain');await archive.getByRole('button',{name:'Archive empty entry'}).click();await expect(setup(page).getByRole('status')).toContainText('Move active children');await expect(renamed).toBeVisible();
});
test('retrying an uncertain create reuses its receipt instead of duplicating the category',async({page})=>{
 const {commands}=await organizationPage(page,{retryCreate:true});await openPlacement(page);const org=setup(page);await org.getByText('Add an age category',{exact:true}).click();const form=org.getByRole('form',{name:'New age category',exact:true});await form.getByLabel('Name',{exact:true}).fill('Category C');await form.getByLabel('Reason for this change').fill('Verified fictional category setup');await form.getByRole('button',{name:'Create age category'}).click();await expect(org.getByRole('status')).toContainText('Temporary connection failure');await form.getByRole('button',{name:'Create age category'}).click();await expect(org.locator('.organization-totals dd')).toHaveText(['3','2','3']);expect(commands).toHaveLength(2);expect(commands[1].requestId).toBe(commands[0].requestId);
});
test('member creation clears stale choices and sends the intended unit',async({page})=>{
 const {commands}=await organizationPage(page);await page.getByText('Add a member record',{exact:true}).click();const form=page.locator('form').filter({has:page.getByRole('button',{name:'Create member record',exact:true})});await form.getByLabel('Name',{exact:true}).fill('Taylor Example');await picker(form,'Age category').focus();await page.keyboard.press('ArrowDown');await expect(form.getByRole('listbox')).toBeFocused();await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');await choose(form,'Group','Group 1');await choose(form,'Primary unit','Unit 1');await expect(form.locator('.placement-path')).toHaveText('Category B / Group 1 / Unit 1');
 await choose(form,'Age category','Category A');await expect(picker(form,'Group')).toContainText('Choose group');await expect(picker(form,'Primary unit')).toBeDisabled();await form.getByLabel('Reason for this change').fill('Verified fictional person and placement');await form.getByRole('button',{name:'Create member record'}).click();await expect(form.getByRole('alert')).toHaveText('Choose an option for group.');await expect(picker(form,'Group')).toBeFocused();expect(commands).toHaveLength(0);
 await choose(form,'Group','Group 1');await choose(form,'Primary unit','Unit 2');await form.getByRole('button',{name:'Create member record'}).click();await expect(page.getByRole('button',{name:/Taylor Example/})).toBeVisible();expect(commands[0].payload.unitId).toBe(unitA2);
});
test('member moves retain a visible full path and the previous placement history',async({page})=>{
 const {commands,getState}=await organizationPage(page);await page.getByRole('button',{name:/Ben Example/}).click();const dialog=page.getByRole('dialog',{name:'Manage member'});await dialog.getByText('Change primary placement',{exact:true}).click();await choose(dialog,'Age category','Category B');await choose(dialog,'Group','Group 1');await choose(dialog,'Destination unit','Unit 1');await expect(dialog.locator('.placement-path')).toHaveText('Category B / Group 1 / Unit 1');await dialog.getByLabel('Reason for this change').nth(1).fill('Verified fictional transfer destination');await dialog.getByRole('button',{name:'Submit placement change'}).click();await expect(dialog).toHaveCount(0);expect(commands[0].payload.unitId).toBe(unitB);expect(getState().history).toHaveLength(1);
});
test('a move can choose a group without a unit and sends only the group',async({page})=>{
 const {commands}=await organizationPage(page);await page.getByRole('button',{name:/Ben Example/}).click();const dialog=page.getByRole('dialog',{name:'Manage member'});await dialog.getByText('Change primary placement',{exact:true}).click();
 await choose(dialog,'Age category','Category B');await choose(dialog,'Group','Group 1');
 await expect(picker(dialog,'Destination unit')).toContainText('No unit (group only)');await expect(dialog.locator('.placement-path')).toHaveText('Category B / Group 1 / No unit');
 await dialog.getByLabel('Reason for this change').nth(1).fill('Verified fictional group-only destination');await dialog.getByRole('button',{name:'Submit placement change'}).click();
 await expect.poll(()=>commands.length).toBe(1);expect(commands[0].payload.groupId).toBe(groupB);expect(commands[0].payload.unitId).toBeUndefined();
});
test('a leader can be appointed to a group outside their own placement',async({page})=>{
 const {commands}=await organizationPage(page);await page.getByText('Appoint organizational leadership',{exact:true}).click();const form=page.locator('form').filter({has:page.getByRole('button',{name:'Record appointment',exact:true})});
 await choose(form,'Member','Ben Example');await choose(form,'Role','Group leader');await expect(picker(form,'Group scope')).toContainText('Category A / Group 1');
 await choose(form,'Group scope','Category B / Group 1');await form.getByLabel('Reason for this change').fill('Verified fictional outside-group leadership');await form.getByRole('button',{name:'Record appointment'}).click();
 await expect.poll(()=>commands.length).toBe(1);expect(commands[0].payload.groupId).toBe(groupB);
});
test('leadership scope follows the selected member and omits unrelated scope fields',async({page})=>{
 const {commands}=await organizationPage(page);await page.getByText('Appoint organizational leadership',{exact:true}).click();const form=page.locator('form').filter({has:page.getByRole('button',{name:'Record appointment',exact:true})});await choose(form,'Member','Ben Example');await expect(picker(form,'Unit scope')).toContainText('Category A / Group 1 / Unit 2');await choose(form,'Role','Group leader');await expect(picker(form,'Unit scope')).toHaveCount(0);await expect(picker(form,'Group scope')).toContainText('Category A / Group 1');await form.getByLabel('Reason for this change').fill('Verified fictional leadership appointment');await form.getByRole('button',{name:'Record appointment'}).click();await expect(page.getByRole('status')).toContainText('Change saved');expect(commands[0].payload.groupId).toBe(groupA);expect(commands[0].payload.unitId).toBeUndefined();
});
test('unassigned signup can be verified and placed through the actual member route',async({page})=>{
 let w=enrollmentLeaderPreview();const commands:Command[]=[];await page.route('**/api/members',r=>r.fulfill({json:w}));await page.route('**/api/members/command',async r=>{const c=r.request().postDataJSON() as Command;commands.push(c);w=applyEnrollmentPreview(w,c);await r.fulfill({json:{ok:true}});});await page.goto('/members/manage');await openPlacement(page);const queue=page.locator('section').filter({has:page.getByRole('heading',{name:'Unassigned members',exact:true})});await choose(queue,'Age category','Demo Age Category');await choose(queue,'Group','Demo Group A');await choose(queue,'Unit','Demo Unit A1');await choose(queue,'Membership and identity verified','I independently verified membership and identity');await queue.getByLabel('Verification and placement reason').fill('Independently verified fictional identity');await queue.getByRole('button',{name:'Verify and assign member'}).click();await expect(queue.getByText('No members are waiting for initial placement.')).toBeVisible();expect(commands[0].payload.unitId).toBe(id(3,1));expect(w.managedMembers.some(m=>m.name==='Jamie Example'&&m.status==='active')).toBe(true);
});
test('technical-only access has no organization editing controls',async({page})=>{
 await organizationPage(page,{actorId:id(4,104)});await expect(setup(page)).toHaveCount(0);await expect(page.getByText('Add an age category',{exact:true})).toHaveCount(0);await expect(page.getByText('Appoint organizational leadership',{exact:true})).toHaveCount(0);
});


test('an empty unit can be renamed and archived while its history remains',async({page})=>{
 const {getState}=await organizationPage(page);await openPlacement(page);await category(page,'Category B').locator('summary').first().click();const branch=page.getByRole('article',{name:'Category B / Group 1',exact:true});await branch.getByLabel('Add a unit to Group 1',{exact:true}).click();const create=branch.getByRole('form',{name:'New unit in Category B / Group 1',exact:true});await create.getByLabel('Name',{exact:true}).fill('Unit 2');await create.getByLabel('Reason for this change').fill('Verified fictional empty unit setup');await create.getByRole('button',{name:'Create unit'}).click();await expect(setup(page).locator('.organization-totals dd')).toHaveText(['2','2','4']);
 await branch.getByLabel('Rename or archive Category B / Group 1 / Unit 2',{exact:true}).click();const rename=branch.getByRole('form',{name:'Rename Category B / Group 1 / Unit 2',exact:true});await rename.getByLabel('New name').fill('Renamed Unit');await rename.getByLabel('Reason for this change').fill('Verified fictional unit rename');await rename.getByRole('button',{name:'Save name'}).click();await expect(branch.getByText('Renamed Unit',{exact:true})).toBeVisible();const editor=branch.locator('details.organization-editor').filter({has:page.getByLabel('Rename or archive Category B / Group 1 / Renamed Unit',{exact:true})});await editor.getByText('Archive this unit',{exact:true}).click();const archive=editor.getByRole('form',{name:'Archive Category B / Group 1 / Renamed Unit',exact:true});await archive.getByLabel('Reason for this change').fill('Verified fictional empty unit removal');await archive.getByRole('button',{name:'Archive empty entry'}).click();await expect(setup(page).locator('.organization-totals dd')).toHaveText(['2','2','3']);expect(getState().audit.map(a=>a.action)).toEqual(['organization.archive','organization.rename','organization.create']);
});

test('member editor keeps a failed save in view and returns keyboard focus after retry',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await page.emulateMedia({colorScheme:'dark'});
 await organizationPage(page,{retryRename:true});
 const row=page.getByRole('button',{name:/Ben Example/});
 await row.focus();await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Manage member'});
 await dialog.getByLabel('Official display name').fill('Ben Example Renamed');
 await dialog.getByLabel('Reason for this change').first().fill('Verified fictional spelling correction');
 const save=dialog.getByRole('button',{name:'Save name'});
 await save.click();
 await expect(dialog.getByRole('alert')).toHaveText('Temporary save failure. Try again.');
 await expect(dialog.getByLabel('Official display name')).toHaveValue('Ben Example Renamed');
 await save.click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('button',{name:/Ben Example Renamed/})).toBeFocused();
});

test('a long member list can reach and submit the last option with the keyboard',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 const {commands}=await organizationPage(page,{crowded:true});
 await page.getByText('Appoint organizational leadership',{exact:true}).click();
 const form=page.locator('form').filter({has:page.getByRole('button',{name:'Record appointment',exact:true})});
 const member=picker(form,'Member');
 await member.focus();
 await page.keyboard.press('ArrowDown');
 const list=form.getByRole('listbox');
 await expect(list).toBeFocused();
 await page.keyboard.press('ArrowUp');
 const last=list.getByRole('option',{name:'Fictional Member 239 With a Long Display Name'});
 await expect(last).toHaveAttribute('data-active','true');
 await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
 await page.keyboard.press('Enter');
 await expect(member).toBeFocused();
 await expect(member).toContainText('Fictional Member 239');
 await form.getByLabel('Reason for this change').fill('Verified fictional assignment');
 await form.getByRole('button',{name:'Record appointment',exact:true}).click();
 await expect.poll(()=>commands.length).toBe(1);
 expect(commands[0].payload).toMatchObject({memberId:id(4,239),role:'unit_leader',unitId:unitA2});
});

test('member rows use the compact list at 320px',async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await organizationPage(page);
 const row=page.locator('.member-directory .member-row').filter({hasText:'Ben Example'});
 await expect(row).toBeVisible();
 const box=await row.boundingBox();
 expect(box?.height).toBeGreaterThanOrEqual(44);
 expect(box?.height).toBeLessThan(60);
 await expect(row).toHaveCSS('border-bottom-width','0px');
 await expect(row.locator('.ui-icon-box')).toHaveCount(0);
});

test('Duo gives member and placement work two panes until Little takes half', async ({page}) => {
 await organizationPage(page,{withQueue:true});
 await page.emulateMedia({colorScheme:'dark'});
 const panes=page.locator('.member-duo-panes');
 await expect(panes.getByRole('heading',{name:'Members you manage'})).toBeVisible();
 for(const [width,height,wide] of [[320,740,false],[390,844,false],[466,678,false],[669,951,true],[951,669,true]] as const){
  await page.setViewportSize({width,height});
  expect(await panes.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(wide?2:1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.setViewportSize({width:669,height:951});
 const appointments=panes.getByText('Appoint organizational leadership',{exact:true});
 await appointments.focus();await page.keyboard.press('Enter');
 await expect(panes.getByRole('button',{name:'Record appointment',exact:true})).toBeVisible();
 await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
 expect(await panes.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
 await expect(panes.getByRole('button',{name:'Record appointment',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

 await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
 await openPlacement(page);
 await expect(panes.getByRole('region',{name:'Organization setup'})).toBeVisible();
 expect(await panes.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
});

test('placement review is actionable from the directory and distinguishes a group-only member',async({page})=>{
 const state=initialDemo();
 const workspace=demoWorkspace(state,actor);
 const member=workspace.managedMembers.find(p=>p.id===id(4,102))!;
 member.name='Fictional'+'VeryLongName'.repeat(8);
 delete member.unitId;
 workspace.unassignedMembers=enrollmentLeaderPreview().unassignedMembers;
 await page.route('**/api/members',r=>r.fulfill({json:workspace}));
 await page.setViewportSize({width:320,height:740});
 await page.goto('/members/manage');
 const row=page.getByRole('button',{name:new RegExp(member.name)});
 await expect(row).toContainText('Demo Age Category / Demo Group A / No unit');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('.member-tabs').getByRole('button',{name:'My Group',exact:true}).click();
 await page.getByRole('button',{name:'Unassigned',exact:true}).click();
 const review=page.getByRole('button',{name:/^Review placement/});
 await expect(review).toHaveText('Review placement (1)');
 await review.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'Unassigned members'})).toBeVisible();
});

test('ending an appointment requires an explicit scope selection',async({page})=>{
 const state=initialDemo();
 const memberId=id(4,102);
 const homeRole=id(8,30),outsideRole=id(8,31);
 state.roles.push({id:homeRole,memberId,role:'group_leader',groupId:groupA,effective:true},
  {id:outsideRole,memberId,role:'group_leader',groupId:groupB,effective:true});
 let workspace=demoWorkspace(state,actor);
 const commands:Command[]=[];
 await page.route('**/api/members',r=>r.fulfill({json:workspace}));
 await page.route('**/api/members/command',async r=>{
  const command=r.request().postDataJSON() as Command;
  commands.push(command);
  workspace={...workspace,appointments:workspace.appointments.filter(a=>a.id!==command.payload.id)};
  await r.fulfill({json:{ok:true}});
 });
 await page.goto('/members/manage');
 await page.getByText('End an appointment',{exact:true}).click();
 const form=page.locator('form').filter({has:page.getByRole('button',{name:'End appointment',exact:true})});
 await form.getByLabel('Reason for this change').fill('Fictional appointment review');
 await form.getByRole('button',{name:'End appointment'}).click();
 await expect(picker(form,'Appointment to end')).toBeFocused();
 await expect(form.getByRole('alert')).toBeVisible();
 expect(commands).toHaveLength(0);
 await choose(form,'Appointment to end','Ben Example · group leader · Demo Age Category / Demo Group B');
 await form.getByRole('button',{name:'End appointment'}).click();
 await expect.poll(()=>commands[0]?.payload.id).toBe(outsideRole);
 await expect(picker(form,'Appointment to end')).toContainText('Choose an appointment');
});

test('placement identifies a transfer awaiting another group without showing unusable controls',async({page})=>{
 const workspace=demoWorkspace(initialDemo(),id(4,103));
 workspace.transfers=[{id:id(9,1),memberId:id(4,104),name:'Devin Example',status:'pending',
  groupId:groupA,unitId:null,requestedBy:id(4,105),canDecide:false}];
 await page.route('**/api/members',r=>r.fulfill({json:workspace}));
 await page.goto('/members/manage');
 await openPlacement(page);
 const transfer=page.getByRole('article',{name:'Transfer for Devin Example'});
 await expect(transfer).toContainText('Demo Age Category / Demo Group A / No unit');
 await expect(transfer).toContainText('Waiting for the receiving group');
 await expect(transfer.getByRole('button')).toHaveCount(0);
});
