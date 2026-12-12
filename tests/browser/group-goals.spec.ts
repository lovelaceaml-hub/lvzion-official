// Group Goals on the real module route at phone size. API calls run the actual SQL in a disposable
// in-process database (group-goals-route-fixture.ts). Fictional people only.
import {test,expect,type Page} from '@playwright/test';
import {member,mid,openGroupGoals} from './group-goals-route-fixture';

const shots=process.env.LVZ_SCREENSHOT_DIR;
async function capture(page:Page,name:string){if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});}
const notice=(page:Page)=>page.locator('.gg-app > [role=status]');
const tab=(page:Page,name:string)=>page.getByRole('tab',{name,exact:true}).click();

test('leader goal, member logging, celebration, encouragement and unit privacy',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla});
 try{
  await expect(page.locator(`[data-gg-viewer="${mid(member.isla)}"]`)).toBeVisible();
  await expect(page.getByRole('heading',{name:'Our group',exact:true})).toBeVisible();

  // The group leader sets a weekly group goal.
  await tab(page,'Goals');
  await page.getByRole('button',{name:'New goal'}).click();
  const goalSheet=page.getByRole('dialog',{name:'New goal'});
  await goalSheet.getByLabel('Goal for').selectOption({label:'Whole group'});
  await goalSheet.getByLabel('What to count').selectOption({label:'Bible studies'});
  await goalSheet.getByLabel('Goal (studies)').fill('3');
  await goalSheet.getByLabel('Name (optional)').fill('Fictional study goal');
  await goalSheet.getByRole('button',{name:'Save goal'}).click();
  await expect(notice(page)).toContainText('Goal saved');
  await expect(page.getByText('Fictional study goal')).toBeVisible();

  // The leader pins an announcement on the group board.
  await tab(page,'Talk');
  await page.getByPlaceholder('Share an update').fill('Fictional announcement for the week');
  await page.getByLabel('Pin as an announcement').check();
  await page.getByRole('button',{name:'Post',exact:true}).click();
  await expect(page.locator('.gg-post[data-pinned]')).toContainText('Fictional announcement');
  await capture(page,'group-goals-talk-leader');

  // A member logs activity and reaches the goal; a celebration appears on the board.
  await gg.as(member.gina);
  await tab(page,'Progress');
  await page.getByRole('button',{name:'Log activity'}).click();
  const logSheet=page.getByRole('dialog',{name:'Log activity'});
  await logSheet.getByLabel('Hours preaching').fill('1.5');
  await logSheet.getByLabel('People preached to').fill('4');
  await logSheet.getByLabel('Bible studies').fill('3');
  await logSheet.getByLabel('Note for the group (optional)').fill('Fictional good day');
  await logSheet.getByRole('button',{name:'Save'}).click();
  await expect(notice(page)).toContainText('Thank you');
  await expect(page.getByRole('progressbar',{name:'Fictional study goal progress'})).toHaveAttribute('aria-valuenow','3');
  await expect(page.locator('.gg-entry').first()).toContainText('3 Bible studies');
  await capture(page,'group-goals-progress-member');
  await tab(page,'Talk');
  await expect(page.locator('.gg-post[data-kind="milestone"]')).toContainText('Our group reached its goal');

  // Unit chat: Gina (unit A1) sees her unit's chat, not A2's.
  await expect(page.getByRole('button',{name:'Demo Unit A1'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Demo Unit A2'})).toHaveCount(0);
  await page.getByRole('button',{name:'Demo Unit A1'}).click();
  await page.getByPlaceholder('Share an update').fill('Fictional A1 message');
  await page.getByRole('button',{name:'Post',exact:true}).click();
  await expect(page.locator('.gg-post')).toContainText('Fictional A1 message');
  await expect(page.getByLabel('Pin as an announcement')).toHaveCount(0);

  // Ben (unit A2) encourages Gina's entry but cannot see unit A1's chat or Gina’s unsent draft.
  await page.getByPlaceholder('Share an update').fill('Fictional private draft for A1');
  await gg.as(member.ben);
  await expect(page.getByPlaceholder('Share an update')).toHaveValue('');
  await tab(page,'Progress');
  const entry=page.locator('.gg-entry').first();
  await entry.getByRole('button',{name:/^Heart/}).click();
  await expect(entry.getByRole('button',{name:'Heart, 1'})).toHaveAttribute('aria-pressed','true');
  await tab(page,'Talk');
  await expect(page.getByRole('button',{name:'Demo Unit A1'})).toHaveCount(0);
  await expect(page.getByText('Fictional A1 message')).toHaveCount(0);

  // The group leader can read both units' chats.
  await gg.as(member.isla);
  await expect(page.getByRole('button',{name:'Demo Unit A1'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Demo Unit A2'})).toBeVisible();
  await tab(page,'Goals');
  await capture(page,'group-goals-goals-leader');
 }finally{await gg.close();}
});

test('changing groups clears the previous board and unsent draft while the new board loads',async({page})=>{
 const gg=await openGroupGoals(page,{as:member.isla});
 const otherGroup='22222222-2222-4222-8222-000000000002';
 try{
  await gg.db.query("insert into app_private.role_assignments(member_id,role_key,group_id,appointed_at) values($1,'group_leader',$2,now())",[mid(member.isla),otherGroup]);
  await page.reload();
  await tab(page,'Talk');
  const draft=page.getByPlaceholder('Share an update');
  await draft.fill('Fictional note for Group A');
  let resume!:()=>void;
  const wait=new Promise<void>(resolve=>{resume=resolve;});
  await page.route('**/api/group-goals?group='+otherGroup,async route=>{
   await wait;
   await route.fallback();
  });
  try{
   await page.getByRole('combobox',{name:'Group',exact:true}).selectOption(otherGroup);
   await expect(page.getByText('Opening your group',{exact:true})).toBeVisible();
   await expect(draft).toHaveCount(0);
  }finally{resume();}
  await expect(page.getByRole('combobox',{name:'Group',exact:true})).toHaveValue(otherGroup);
  await expect(draft).toHaveValue('');
 }finally{await gg.close();}
});


test('retrying a post with a lost receipt saves exactly one copy',async({page})=>{
 let attempts=0;
 const gg=await openGroupGoals(page,{as:member.gina,commandReply:receipt=>++attempts===1?{}:receipt});
 try{
  const requestIds:string[]=[];
  page.on('request',request=>{
   if(request.url().endsWith('/api/group-goals/command'))requestIds.push(request.postDataJSON().requestId);
  });
  await tab(page,'Talk');
  const draft=page.getByPlaceholder('Share an update');
  const text='Fictional receipt replay test';
  await draft.fill(text);
  const post=page.getByRole('button',{name:'Post',exact:true});
  await post.click();
  await expect(notice(page)).toContainText('The save could not be confirmed');
  await expect(draft).toHaveValue(text);
  await post.click();
  await expect(notice(page)).toContainText('Posted.');
  await expect(draft).toHaveValue('');
  await expect(page.locator('.gg-post').filter({hasText:text})).toHaveCount(1);
  expect(requestIds).toHaveLength(2);
  expect(requestIds[1]).toBe(requestIds[0]);
 }finally{await gg.close();}
});
