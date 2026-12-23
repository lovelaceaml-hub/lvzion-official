// The leaders' Gospel parts inside Our Group (group merge, one app plan B1) on the real module route. The old
// Gospel Planning address redirects here. API calls run the actual SQL in a disposable in-process database
// (group-goals-route-fixture.ts with gospel:true). Fictional people only.
import {test,expect,type Locator,type Page} from '@playwright/test';
import {member,mid,openGroupGoals} from './group-goals-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const notice=(page:Page)=>page.locator('.gg-app > [role=status]');
const pick=async(page:Page,scope:Locator,label:string,option:string)=>{
 await scope.getByRole('button',{name:new RegExp('^'+label+' ')}).click();
 await page.getByRole('listbox').getByRole('option',{name:option,exact:true}).click();
};

test('the old address opens Our Group at the Gospel plan, and the leader week stays private until published',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla,gospel:true,path:'/modules/gospel-planning'});
 try{
  await expect(page).toHaveURL(/\/modules\/group-goals\?section=plan$/);
  await expect(page.getByRole('heading',{level:1,name:'Gospel review and plan'})).toBeVisible();
  await expect(page.locator('.gg-section .ui-section-title')).toHaveText(['Gospel review','Gospel plan','Request for overseer']);
  await expect(page.getByLabel('Preaching this week')).toContainText('Sessions');

  await page.getByRole('button',{name:'Start draft'}).click();
  const draft=page.getByRole('dialog',{name:'Week draft'});
  await draft.getByLabel('Gospel review').fill('Fictional review of the week');
  await draft.getByLabel('Gospel plan').fill('Fictional plan for the week');
  await draft.getByLabel('Next action').fill('Fictional follow-up');
  await draft.getByRole('button',{name:'Save draft'}).click();
  await expect(page.getByText('Leader draft · Unpublished',{exact:true})).toBeVisible();

  await gg.as(member.gina);
  await expect(page.getByText('No plan published this week.')).toBeVisible();
  await expect(page.getByText('Fictional plan for the week')).toHaveCount(0);
  await expect(page.getByLabel('Preaching this week')).toHaveCount(0);

  await gg.as(member.isla);
  await page.getByRole('button',{name:'Publish to group'}).click();
  await expect(notice(page)).toContainText('Plan published');
  await page.getByRole('button',{name:'New request'}).click();
  const request=page.getByRole('dialog',{name:'New request for overseer'});
  await request.getByLabel('Request',{exact:true}).fill('Fictional request for guidance');
  await request.getByRole('button',{name:'Send request'}).click();
  await expect(page.getByText('Waiting for the overseer')).toBeVisible();
  await capture(page,'our-group-gospel-plan-leader');

  await gg.as(member.gina);
  await expect(page.getByText('Fictional plan for the week')).toBeVisible();
  await expect(page.getByText('Fictional review of the week')).toBeVisible();
  await expect(page.getByText('Fictional request for guidance')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'New request'})).toHaveCount(0);

  await gg.as(member.eira);
  await page.getByRole('button',{name:/From Isla Example/}).click();
  const answer=page.getByRole('dialog',{name:'Request for overseer'});
  await answer.getByLabel('Your response').fill('Fictional question back');
  await answer.getByRole('button',{name:'Ask a question'}).click();
  await expect(page.getByText('Overseer asked a question')).toBeVisible();

  await gg.as(member.isla);
  await page.getByRole('button',{name:/To Eira Example/}).click();
  const reply=page.getByRole('dialog',{name:'Request for overseer'});
  await expect(reply.getByText('Fictional question back')).toBeVisible();
  await reply.getByLabel('Your reply').fill('Fictional clarification');
  await reply.getByRole('button',{name:'Send reply'}).click();
  await gg.as(member.eira);
  await page.getByRole('button',{name:/From Isla Example/}).click();
  await answer.getByLabel('Your response').fill('Fictional answer');
  await answer.getByRole('button',{name:'Send answer'}).click();
  await gg.as(member.isla);
  await page.getByRole('button',{name:/To Eira Example/}).click();
  await expect(reply.locator('.gg-history li')).toHaveCount(4);
  await expect(reply.getByText('Fictional answer')).toBeVisible();
 }finally{await gg.close();}
});

test('an Our Group manager assigns Gospel roles without opening any plan or request',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.hugo,gospel:true,path:'/modules/gospel-planning?tab=manage'});
 try{
  await expect(page).toHaveURL(/section=roles$/);
  await expect(page.getByText('Role management gives no access to plans, follow-ups or requests.',{exact:true})).toBeVisible();
  await expect(page.getByText('Isla Example · Publisher')).toBeVisible();
  await page.getByRole('button',{name:'Assign role'}).click();
  const sheet=page.getByRole('dialog',{name:'Assign a Gospel role'});
  await pick(page,sheet,'Member','Ava Example · Demo Group A');
  await pick(page,sheet,'Role','Overseer');
  await pick(page,sheet,'Group they oversee','Demo Age Category · Demo Group B');
  await sheet.getByRole('button',{name:'Assign role'}).click();
  await expect(notice(page)).toContainText('Role assigned');
  await expect(page.getByText('Ava Example · Overseer')).toBeVisible();
  await page.getByRole('button',{name:'End'}).last().click();
  const confirm=page.getByRole('dialog',{name:'End this role?'});
  await confirm.getByRole('button',{name:'End role'}).click();
  await expect(notice(page)).toContainText('Role ended');
  await capture(page,'our-group-gospel-roles');

  await gg.as(member.gina);
  await expect(page.getByRole('group',{name:'Section'}).getByRole('button',{name:'Overview',exact:true})).toBeVisible();
  await expect(page.getByRole('group',{name:'Section'}).getByRole('button',{name:'Gospel roles'})).toHaveCount(0);
 }finally{await gg.close();}
});

test('retrying an unchanged draft after an uncertain response reuses the command receipt',async({page})=>{
 const ids:string[]=[];
 const receipts:unknown[]=[];
 const gg=await openGroupGoals(page,{as:member.isla,gospel:true,path:'/modules/group-goals?section=plan',gospelReply:(receipt,id)=>{
  ids.push(id);receipts.push(receipt);
  if(ids.length===1)return {status:503,json:{error:'Could not confirm the save.'}};
  if(ids.length===2)return {json:{ok:true}};
  return undefined;
 }});
 try{
  await page.getByRole('button',{name:'Start draft'}).click();
  const draft=page.getByRole('dialog',{name:'Week draft'});
  await draft.getByLabel('Gospel plan').fill('Fictional retried plan');
  const save=draft.getByRole('button',{name:'Save draft'});
  await save.click();
  await expect(draft.getByRole('alert')).toContainText('Could not confirm the save.');
  await save.click();
  await expect(draft.getByRole('alert')).toContainText('The save could not be confirmed.');
  await save.click();
  await expect(draft).toHaveCount(0);
  await expect(notice(page)).toContainText('Draft saved');
  expect(ids).toEqual([ids[0],ids[0],ids[0]]);
  expect(receipts).toMatchObject([{replayed:false},{replayed:true},{replayed:true}]);
 }finally{await gg.close();}
});

test('phone, Duo and desktop widths fit without sideways scrolling',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla,gospel:true,path:'/modules/group-goals?section=plan'});
 try{
  const week=page.getByRole('group',{name:'Week',exact:true});
  await week.getByRole('button',{name:'Previous week'}).click();
  await expect(week.getByRole('button',{name:'This week'})).toBeVisible();
  for(const [width,textSize] of [[320,1],[320,2],[390,1],[669,1],[1280,1]] as const){
   await page.setViewportSize({width,height:width>900?900:800});
   await page.evaluate(scale=>{
    const root=document.documentElement;
    for(const size of ['xs','sm','md','lg','xl','2xl','3xl']){
     const token='--lvz-text-'+size;
     root.style.removeProperty(token);
     if(scale!==1)root.style.setProperty(token,`${parseFloat(getComputedStyle(root).getPropertyValue(token))*scale}px`);
    }
   },textSize);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
   const day=await week.locator('p').boundingBox();
   const previous=await week.getByRole('button',{name:'Previous week'}).boundingBox();
   const next=await week.getByRole('button',{name:'Next week'}).boundingBox();
   expect(day!.x).toBeGreaterThanOrEqual(previous!.x+previous!.width);
   expect(day!.x+day!.width).toBeLessThanOrEqual(next!.x);
  }
  expect(await page.locator(`[data-gg-viewer="${mid(member.isla)}"]`).count()).toBe(1);
 }finally{await gg.close();}
});

test('protected endpoints refuse anonymous requests',async({request})=>{
 const read=await request.get('/api/gospel-planning?week=2026-10-26');
 expect(read.status()).toBe(401);
 expect(read.headers()['cache-control']).toContain('no-store');
 const write=await request.post('/api/gospel-planning/command',{data:{action:'plan.save',requestId:'51000000-0000-4000-8000-000000000001',payload:{week:'2026-10-26',expected:0,review:'',plan:'x',nextAction:''}}});
 expect(write.status()).toBe(401);
});
