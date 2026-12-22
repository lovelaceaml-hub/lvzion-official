// Preaching on the real module route. API calls run the actual SQL in a disposable in-process database
// (see preaching-route-fixture.ts). Fictional people and places only.
import {test,expect,type Page} from '@playwright/test';
import {member,mid,openPreaching} from './preaching-route-fixture';
import {mondayOf,vegasDay} from '../../lib/preaching/contract';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const status=(page:Page)=>page.locator('.pr-app > [role=status]');
const tomorrow=vegasDay(new Date(Date.now()+864e5));
const sessionSheet=(page:Page)=>page.getByRole('dialog',{name:'Session'});
async function pick(page:Page,scope:ReturnType<Page['getByRole']>,label:RegExp,option:string){
 await scope.getByRole('button',{name:label}).click();
 await page.getByRole('option',{name:option}).click();
}
async function showWeekOf(page:Page,day:string){
 const target=mondayOf(day),app=page.locator('[data-pr-week]');
 await expect(app).toBeVisible();
 const current=await app.getAttribute('data-pr-week');
 if(current!==target){
  const direction=current&&current>target?'Previous week':'Next week';
  await page.getByRole('button',{name:direction,exact:true}).click();
  await expect(app).toHaveAttribute('data-pr-week',target);
 }
}

test('a member plans with a partner from another group, the leader reviews after, a partner records the one result',async({page})=>{
 const pr=await openPreaching(page,{as:member.gina});
 await expect(page.getByRole('heading',{name:'My preaching'})).toBeVisible();
 await expect(page.getByText('No session planned yet')).toBeVisible();
 await expect(page.locator('.app-frame')).toHaveAttribute('data-lvz-module','preaching');

 await page.getByRole('button',{name:'Plan a session'}).click();
 const plan=page.getByRole('dialog',{name:'Plan a session'});
 await plan.getByLabel('Day').fill(tomorrow);
 await plan.getByLabel('From').fill('10:00');
 await plan.getByLabel('To').fill('12:00');
 await pick(page,plan,/^Place/,'Fictional Library Lobby · North');
 await pick(page,plan,/^Partner/,'Hugo Example');
 await plan.getByRole('button',{name:'Plan it'}).click();
 await expect(status(page)).toContainText('Partners are asked to confirm');
 await expect(page.locator('.pr-row').first()).toContainText('Awaiting partner');

 // Hugo is in another group and confirms. The sheep asks him, and its link opens the session.
 await pr.as(member.hugo);
 await expect(page.getByRole('button',{name:'Ask Little Assistant: answer a preaching plan',exact:true})).toBeVisible();
 await expect(page.locator('.pr-row').filter({hasText:'Fictional Library Lobby'})).toHaveCount(1);
 const id=await page.evaluate(async week=>(await (await fetch('/api/preaching?week='+week)).json()).mine[0].id as string,mondayOf(vegasDay()));
 await page.goto('/modules/preaching?session='+id);
 await expect(sessionSheet(page).getByRole('button',{name:'Confirm'})).toBeVisible();
 await expect(page).toHaveURL(/\/modules\/preaching$/);
 await sessionSheet(page).getByRole('button',{name:'Confirm'}).click();
 await expect(page.getByRole('button',{name:'Ask Little Assistant: answer a preaching plan',exact:true})).toHaveCount(0);
 // The open session updates in place; the list behind it follows.
 await expect(sessionSheet(page).getByRole('button',{name:'Confirm'})).toHaveCount(0);
 await expect(sessionSheet(page)).toContainText('Everyone confirmed this version');
 await sessionSheet(page).getByRole('button',{name:'Close session'}).click();
 await expect(page.locator('.pr-row').first()).toContainText('Confirmed');

 // Ava leads Gina's unit and reviews the plan after it is official.
 await pr.as(member.ava);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
 await expect(page.getByRole('heading',{name:'Schedule',exact:true})).toBeVisible();
 await page.getByRole('button',{name:/Fictional Library Lobby/}).first().click();
 await sessionSheet(page).getByRole('button',{name:'Looks good'}).click();
 await expect(sessionSheet(page).getByRole('button',{name:'Looks good'})).toHaveCount(0);
 await sessionSheet(page).getByRole('button',{name:'Close session'}).click();
 await expect(status(page)).toContainText('Marked as reviewed');
 // The reviewed session stays one tap away for the leader.
 await expect(page.locator('section[aria-labelledby="pr-members-you-lead"]')).toContainText('Fictional Library Lobby');
 await showWeekOf(page,tomorrow);
 await expect(page.locator('.pr-day')).toContainText('Gina Example');
 await capture(page,'preaching-schedule-phone');

 await pr.endSessions();
 await pr.as(member.hugo);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Preaching'}).click();
 await showWeekOf(page,vegasDay());
 await page.getByRole('button',{name:/Fictional Library Lobby/}).first().click();
 await sessionSheet(page).getByRole('button',{name:'Record result'}).click();
 const result=page.getByRole('dialog',{name:'Record the result'});
 await result.getByLabel('Men, 30s',{exact:true}).fill('2');
 await result.getByLabel('Students, High school, girl',{exact:true}).fill('1');
 await expect(result).toContainText('3 in all');
 await capture(page,'preaching-result-phone');
 await result.getByLabel('Note (optional)').fill('Fictional shared note');
 await result.getByRole('button',{name:'Save result'}).click();
 await expect(status(page)).toContainText('Shared result saved');

 await pr.as(member.gina);
 await page.getByRole('button',{name:/Fictional Library Lobby/}).first().click();
 await expect(sessionSheet(page)).toContainText('Recorded by Hugo Example');
 await expect(sessionSheet(page)).toContainText('3 people preached to');
 await expect(sessionSheet(page).getByRole('button',{name:'Record result'})).toHaveCount(0);
 await expect(sessionSheet(page).getByRole('button',{name:'Correct result'})).toBeVisible();
 const groupResults=()=>pr.db.query<{member_id:string;people_preached:number}>(
  'select member_id,people_preached from app_private.gg_logs where preach_session_id=$1 and deleted_at is null order by member_id',[id],
 ).then(r=>r.rows);
 expect(await groupResults()).toEqual([
  {member_id:mid(member.gina),people_preached:3},
  {member_id:mid(member.hugo),people_preached:3},
 ]);

 await sessionSheet(page).getByRole('button',{name:'Correct result'}).click();
 await result.getByRole('button',{name:'Not held'}).click();
 await result.getByLabel('Why it changes').fill('Fictional correction');
 await result.getByRole('button',{name:'Save correction'}).click();
 await expect(status(page)).toContainText('Shared result saved');
 expect(await groupResults()).toEqual([]);
 const reports=await pr.db.query<{n:number}>('select count(*)::int n from app_private.preach_reports');
 expect(reports.rows[0].n).toBe(2);
 await pr.close();
});

test('a leader can maintain a cross-group plan after its place retires',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 const pr=await openPreaching(page,{as:member.gina});
 try{
  await page.getByRole('button',{name:'Plan a session'}).click();
  const plan=page.getByRole('dialog',{name:'Plan a session'});
  await plan.getByLabel('Day').fill(tomorrow);
  await pick(page,plan,/^Place/,'Fictional Library Lobby · North');
  await pick(page,plan,/^Partner/,'Hugo Example');
  await plan.getByRole('button',{name:'Plan it'}).click();
  await expect(status(page)).toContainText('Planned');

  await pr.db.exec("update app_private.preach_places set active=false where label='Fictional Library Lobby'");
  await pr.as(member.ava);
  await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
  await page.getByRole('button',{name:/Fictional Library Lobby/}).first().click();
  await sessionSheet(page).getByRole('button',{name:'Change',exact:true}).click();

  const edit=page.getByRole('dialog',{name:'Change the session'});
  await expect(edit.getByRole('button',{name:'Second member Hugo Example'})).toBeVisible();
  await expect(edit.getByRole('button',{name:'Place Fictional Library Lobby (retired)'})).toBeVisible();
  const save=edit.getByRole('button',{name:'Save change'});
  await expect(save).toBeDisabled();
  await pick(page,edit,/^Place/,'Fictional Campus Walk · East');
  await edit.getByLabel('What changed (optional)').fill('Fictional place moved');
  await page.setViewportSize({width:669,height:951});
  await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
  await expect(edit.getByLabel('What changed (optional)')).toHaveValue('Fictional place moved');
  await expect(edit.getByRole('button',{name:'Second member Hugo Example'})).toBeVisible();
  await save.click();

  await expect(status(page)).toContainText('Change saved');
  await expect(page.getByRole('button',{name:/Fictional Campus Walk/}).first()).toContainText('Hugo Example');
 }finally{await pr.close();}
});

test('availability is saved and only the member and their leaders see it',async({page})=>{
 const pr=await openPreaching(page,{as:member.gina});
 await page.getByRole('button',{name:'Add',exact:true}).first().click();
 const sheet=page.getByRole('dialog',{name:'My availability'});
 await sheet.getByRole('button',{name:'Add',exact:true}).click();
 await sheet.getByRole('button',{name:/^Save/}).click();
 await expect(status(page)).toContainText('Availability saved');
 await expect(page.locator('.pr-ranges li')).toHaveCount(1);
 // Ava leads Gina's unit and adds a time for her, saying how she heard and why.
 await pr.as(member.ava);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
 await page.getByRole('button',{name:'Enter availability for Gina Example'}).click();
 const entry=page.getByRole('dialog',{name:'Availability of Gina Example'});
 await expect(entry.locator('.pr-ranges li')).toHaveCount(1);
 await entry.getByRole('button',{name:'Add',exact:true}).click();
 await entry.getByLabel('Why you are entering it').fill('Told me after service');
 await entry.getByRole('button',{name:/^Save/}).click();
 await expect(status(page)).toContainText('Availability saved');
 await pr.as(member.gina);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Preaching'}).click();
 await expect(page.locator('.pr-ranges li')).toHaveCount(2);
 await expect(page.getByText('Last entered for you by Ava Example')).toBeVisible();
 await pr.close();
});

test('a manager adds a place and every member sees it by region',async({page})=>{
 const pr=await openPreaching(page,{as:member.devin,places:false});
 await page.locator('.app-frame-nav').getByRole('button',{name:'More'}).click();
 await page.getByRole('button',{name:'Manage places'}).click();
 await expect(page.getByRole('heading',{name:'Manage places'})).toBeVisible();
 await page.getByRole('button',{name:'Add a place'}).click();
 const form=page.getByRole('dialog',{name:'Add a place'});
 await form.getByLabel('Name').fill('Fictional Town Square');
 await form.getByLabel('Region').fill('South');
 await form.getByRole('button',{name:'Add place'}).click();
 await expect(status(page)).toContainText('Place added');
 await pr.as(member.gina);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Places'}).click();
 await expect(page.getByRole('heading',{name:'South'})).toBeVisible();
 await expect(page.getByText('Fictional Town Square')).toBeVisible();
 // A member stars a place and suggests a new one.
 await page.getByRole('button',{name:'Add Fictional Town Square to favorites'}).click();
 await expect(page.getByRole('heading',{name:'My favorites'})).toBeVisible();
 await page.getByRole('button',{name:'Suggest a place'}).click();
 const suggest=page.getByRole('dialog',{name:'Suggest a place'});
 await suggest.getByLabel('Name').fill('Fictional Corner');
 await suggest.getByLabel('Why it is a good place (optional)').fill('Busy on Saturdays');
 await suggest.getByRole('button',{name:'Send suggestion'}).click();
 await expect(status(page)).toContainText('Suggestion sent');
 await expect(page.getByText('Waiting for a manager')).toBeVisible();
 await page.locator('.app-frame-nav').getByRole('button',{name:'More'}).click();
 await expect(page.getByRole('button',{name:'Manage places'})).toHaveCount(0);
 await page.keyboard.press('Escape');
 // The manager adds it with a kind.
 await pr.as(member.devin);
 await page.locator('.app-frame-nav').getByRole('button',{name:'More'}).click();
 await page.getByRole('button',{name:'Manage places'}).click();
 await page.getByRole('button',{name:'Add',exact:true}).click();
 const decide=page.getByRole('dialog',{name:'Add the suggested place'});
 await expect(decide.getByLabel('Name')).toHaveValue('Fictional Corner');
 await pick(page,decide,/^Kind/,'Grocery');
 await decide.getByRole('button',{name:'Add place'}).click();
 await expect(status(page)).toContainText('The member is told');
 await expect(page.getByText('No suggestions waiting')).toBeVisible();
 await pr.as(member.gina);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Places'}).click();
 await expect(page.getByText('Added to the list')).toBeVisible();
 await capture(page,'preaching-places-phone');
 await page.setViewportSize({width:669,height:951});
 await expect(page.locator('.pr-place-layout')).toHaveCSS('display','grid');
 await expect(page.getByRole('heading',{name:'My suggestions'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'South'})).toBeVisible();
 await pr.close();
});

test('a leader suggests teams from availability, uses one and publishes the week',async({page})=>{
 const pr=await openPreaching(page,{as:member.cara});
 await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
 // Cara leads Devin and Hugo and enters Saturday mornings for both.
 for(const name of ['Devin Example','Hugo Example']){
  await page.getByRole('button',{name:'Enter availability for '+name}).click();
  const entry=page.getByRole('dialog',{name:'Availability of '+name});
  await entry.getByRole('button',{name:'Add',exact:true}).click();
  await entry.getByLabel('Why you are entering it').fill('Said so at the meeting');
  await entry.getByRole('button',{name:/^Save/}).click();
  await expect(status(page)).toContainText('Availability saved');
 }
 await page.getByRole('button',{name:/^Next week/}).click();
 await page.getByRole('button',{name:'Suggest teams'}).click();
 const team=page.getByRole('list',{name:'Suggested teams'}).getByRole('listitem').filter({hasText:'Devin Example'});
 await expect(team).toContainText('Hugo Example');
 await expect(team).toContainText('10:00 AM to 12:00 PM');
 await team.getByRole('button',{name:/^Use team/}).click();
 const plan=page.getByRole('dialog',{name:'Plan a session'});
 await pick(page,plan,/^Place/,'Fictional Library Lobby · North');
 await plan.getByRole('button',{name:'Propose it'}).click();
 await expect(status(page)).toContainText('Planned');
 await expect(page.getByRole('list',{name:'Suggested teams'})).toHaveCount(0);
 page.once('dialog',d=>void d.accept());
 await page.getByRole('button',{name:'Publish week (1)'}).click();
 await expect(status(page)).toContainText('Published');
 await expect(page.getByRole('button',{name:/^Publish week/})).toHaveCount(0);
 await page.getByRole('button',{name:'Cast lots'}).click();
 await expect(page.getByText('No two members you lead share an hour')).toBeVisible();
 await pr.close();
});

test('a member posts Partner needed and someone in the group joins from the schedule',async({page})=>{
 const pr=await openPreaching(page,{as:member.gina});
 await page.getByRole('button',{name:'Plan a session'}).click();
 const plan=page.getByRole('dialog',{name:'Plan a session'});
 await plan.getByLabel('Day').fill(tomorrow);
 await plan.getByLabel('From').fill('15:00');
 await plan.getByLabel('To').fill('16:00');
 await pick(page,plan,/^Place/,'Fictional Library Lobby · North');
 await plan.getByRole('checkbox',{name:/Partner needed/}).check();
 await plan.getByRole('button',{name:'Plan it'}).click();
 await expect(status(page)).toContainText('Planned');
 // Ava leads Gina and can open the session; she can still join it.
 await pr.as(member.ava);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
 await showWeekOf(page,tomorrow);
 await expect(page.getByRole('button',{name:'Join Gina Example at Fictional Library Lobby'})).toBeVisible();
 await pr.as(member.ben);
 await page.locator('.app-frame-nav').getByRole('button',{name:'Schedule'}).click();
 await showWeekOf(page,tomorrow);
 page.once('dialog',d=>void d.accept());
 await page.getByRole('button',{name:'Join Gina Example at Fictional Library Lobby'}).click();
 await expect(status(page)).toContainText('You joined');
 await page.locator('.app-frame-nav').getByRole('button',{name:'Preaching'}).click();
 await expect(page.locator('.pr-row').filter({hasText:'Gina Example'}).first()).toContainText('Fictional Library Lobby');
 await pr.close();
});

test('Duo uses both panes for an open session and one pane beside Little',async({page})=>{
 await page.setViewportSize({width:466,height:678});
 const pr=await openPreaching(page,{as:member.gina});
 try{
  await page.getByRole('button',{name:'Plan a session'}).click();
  const plan=page.getByRole('dialog',{name:'Plan a session'});
  await plan.getByLabel('Day').fill(tomorrow);
  await pick(page,plan,/^Place/,'Fictional Library Lobby · North');
  await plan.getByLabel('Partner needed').check();
  await plan.getByRole('button',{name:'Plan it'}).click();
  await expect(status(page)).toContainText('Partners are asked to confirm');

  const layout=page.locator('.pr-layout'),pane=page.locator('.pr-detail-pane');
  const row=page.getByRole('button',{name:/Fictional Library Lobby/}).first();
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(sessionSheet(page).getByRole('heading',{name:'Session',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();

  await page.setViewportSize({width:669,height:951});
  await expect(layout).toHaveCSS('display','block');
  await row.click();
  await expect(pane).toBeVisible();
  const listBox=await layout.locator('.pr-list-pane').boundingBox(),detailBox=await pane.boundingBox();
  expect(detailBox!.x).toBeGreaterThan(listBox!.x);
  expect(Math.abs(detailBox!.width-listBox!.width)).toBeLessThan(2);
  await capture(page,'preaching-duo-inner');

  await page.evaluate(()=>document.documentElement.setAttribute('data-lvz-beside',''));
  await expect(layout).toHaveCSS('display','block');
  await expect(pane).toBeHidden();
  await row.click();
  const modal=sessionSheet(page);
  await expect(modal).toBeVisible();
  const bounds=await modal.boundingBox();
  expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(335);
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await page.evaluate(()=>document.documentElement.removeAttribute('data-lvz-beside'));
  await expect(pane).toBeVisible();

  for(const [width,height] of [[951,669],[390,844],[320,568]]){
   await page.setViewportSize({width,height});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
 }finally{await pr.close();}
});

test('a narrow dark phone keeps the suggestion form and retry usable by keyboard',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
 const pr=await openPreaching(page,{as:member.gina});
 try{
  await page.locator('.app-frame-nav').getByRole('button',{name:'Places'}).click();
  const trigger=page.getByRole('button',{name:'Suggest a place'});
  await trigger.focus();
  await page.keyboard.press('Enter');
  const sheet=page.getByRole('dialog',{name:'Suggest a place'});
  await expect(sheet.getByRole('heading')).toBeFocused();
  const title='Fictional Community Center and Neighborhood Reading Room';
  await sheet.getByLabel('Name').fill(title);
  await page.route('**/api/preaching/command',route=>route.fulfill({status:503,json:{error:'Try again shortly.'}}),{times:1});
  await sheet.getByRole('button',{name:'Send suggestion'}).click();
  await expect(sheet.getByRole('alert')).toHaveText('Try again shortly.');
  await expect(sheet.getByLabel('Name')).toHaveValue(title);
  await page.evaluate(()=>{
   const root=document.documentElement;
   root.style.fontSize='200%';
   for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
    const token='--lvz-text-'+size;
    const value=parseFloat(getComputedStyle(root).getPropertyValue(token));
    if(Number.isFinite(value))root.style.setProperty(token,2*value+'px');
   }
  });
  expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
  await capture(page,'preaching-suggestion-320-dark-large');
  await page.keyboard.press('Escape');
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
 }finally{await pr.close();}
});

test('protected endpoints refuse anonymous requests',async({request})=>{
 const read=await request.get('/api/preaching?week=2026-12-14');
 expect(read.status()).toBe(401);
 expect(read.headers()['cache-control']).toContain('no-store');
 const write=await request.post('/api/preaching/command',{data:{action:'availability.save',requestId:'51000000-0000-4000-8000-000000000001',payload:{expected:0,ranges:[]}}});
 expect(write.status()).toBe(401);
});
